-- Import watch history from a file: Letterboxd, IMDb, Movie Bowl's own
-- export, or any CSV with a title and a date. The browser reads the file and
-- matches it to TMDB; this saves what it settled on, in batches, as ordinary
-- manual entries that remember which import made them, so one tap can take
-- the whole import back out. See output/designs/import-watch-history.md.
begin;

alter table public.user_watch_events
  add column import_batch_id uuid;

create index user_watch_events_import_batch_idx
  on public.user_watch_events (user_id, import_batch_id)
  where import_batch_id is not null;

-- Saves up to 500 entries of one import. An entry already in the history --
-- the same movie on the same day, however it got there -- is skipped, which
-- is also what makes a batch safe to send twice after a timeout. A rating
-- comes in only where the movie has none: the file never overwrites a thumb
-- given here.
create function public.import_my_watch_events(p_batch_id uuid, p_entries jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_entry jsonb;
  v_title text;
  v_watched_on date;
  v_tmdb_id bigint;
  v_release_date date;
  v_runtime integer;
  v_rating smallint;
  v_genres text[];
  v_event_id uuid;
  v_imported integer := 0;
  v_skipped integer := 0;
begin
  if v_user is null then
    raise exception 'Sign in to import watch history'
      using errcode = '42501';
  end if;

  if p_batch_id is null then
    raise exception 'An import needs a batch id'
      using errcode = '22023';
  end if;

  if p_entries is null or jsonb_typeof(p_entries) <> 'array' then
    raise exception 'An import is a list of movies'
      using errcode = '22023';
  end if;

  if jsonb_array_length(p_entries) > 500 then
    raise exception 'Import at most 500 movies at a time'
      using errcode = '22023';
  end if;

  -- A batch id belongs to whoever used it first.
  if exists (
    select 1 from public.user_watch_events
    where import_batch_id = p_batch_id and user_id <> v_user
  ) then
    raise exception 'That import is not yours'
      using errcode = '42501';
  end if;

  for v_entry in select value from jsonb_array_elements(p_entries)
  loop
    v_title := nullif(btrim(coalesce(v_entry ->> 'title', '')), '');
    if v_title is null or char_length(v_title) > 300 then
      raise exception 'Every imported movie needs a title of 300 characters or fewer'
        using errcode = '22023';
    end if;

    begin
      v_watched_on := (v_entry ->> 'watched_on')::date;
      v_release_date := nullif(v_entry ->> 'release_date', '')::date;
      v_tmdb_id := nullif(v_entry ->> 'tmdb_id', '')::bigint;
      v_runtime := nullif(v_entry ->> 'runtime', '')::integer;
      v_rating := nullif(v_entry ->> 'rating', '')::smallint;
    exception when others then
      raise exception 'An imported movie has a value that is not a date or a number'
        using errcode = '22023';
    end;

    if v_watched_on is null or v_watched_on > current_date + 1 or v_watched_on < date '1900-01-01' then
      raise exception 'Every imported movie needs the date it was watched'
        using errcode = '22023';
    end if;

    if v_tmdb_id is not null and v_tmdb_id <= 0 then
      v_tmdb_id := null;
    end if;

    if v_runtime is not null and (v_runtime <= 0 or v_runtime > 1000) then
      v_runtime := null;
    end if;

    if v_rating is not null and v_rating not in (-2, -1, 1, 2) then
      raise exception 'A rating is two down, one down, one up or two up'
        using errcode = '22023';
    end if;

    v_genres := case
      when jsonb_typeof(v_entry -> 'genres') = 'array' then array(
        select left(genre, 60)
        from jsonb_array_elements_text(v_entry -> 'genres') genre
        limit 20
      )
      else '{}'::text[]
    end;

    if exists (
      select 1
      from public.user_watch_events event
      where event.user_id = v_user
        and event.watched_on = v_watched_on
        and (
          (v_tmdb_id is not null and event.tmdb_id = v_tmdb_id)
          or (v_tmdb_id is null and coalesce(event.tmdb_id, 0) <= 0
              and lower(event.title) = lower(v_title))
        )
    ) then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    insert into public.user_watch_events (
      user_id, source_kind, title, tmdb_id, poster_path, release_date,
      runtime, genres, overview, watched_on, import_batch_id
    )
    values (
      v_user, 'manual', v_title, v_tmdb_id,
      nullif(left(v_entry ->> 'poster_path', 200), ''),
      v_release_date, v_runtime, v_genres,
      nullif(left(v_entry ->> 'overview', 2000), ''),
      v_watched_on, p_batch_id
    )
    returning id into v_event_id;

    v_imported := v_imported + 1;

    if v_rating is not null then
      if v_tmdb_id is not null then
        insert into public.user_movie_ratings (user_id, tmdb_id, rating)
        values (v_user, v_tmdb_id, v_rating)
        on conflict (user_id, tmdb_id) do nothing;
      else
        insert into public.user_movie_ratings (user_id, watch_event_id, rating)
        values (v_user, v_event_id, v_rating);
      end if;
    end if;
  end loop;

  return jsonb_build_object('imported', v_imported, 'skipped', v_skipped);
end;
$$;

-- Takes one import back out. Only entries that import made, and only your
-- own; a rating goes with the last entry of its movie, as it always does.
create function public.undo_my_watch_import(p_batch_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_removed integer;
begin
  if auth.uid() is null then
    raise exception 'Sign in to undo an import'
      using errcode = '42501';
  end if;

  delete from public.user_watch_events
  where user_id = auth.uid()
    and import_batch_id = p_batch_id;

  get diagnostics v_removed = row_count;
  return v_removed;
end;
$$;

revoke all on function public.import_my_watch_events(uuid, jsonb) from public, anon;
revoke all on function public.undo_my_watch_import(uuid) from public, anon;
grant execute on function public.import_my_watch_events(uuid, jsonb) to authenticated;
grant execute on function public.undo_my_watch_import(uuid) to authenticated;

commit;
