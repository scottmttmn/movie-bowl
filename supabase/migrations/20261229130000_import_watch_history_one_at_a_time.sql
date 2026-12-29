begin;

-- Sending an import again after a lost response is meant to skip what is
-- already saved. That held only once the first try had finished: two tries
-- running together each found nothing saved and both saved everything. Imports
-- and their undo now take turns per person, and an undone import stays undone
-- when a late try of it arrives.
create table public.undone_watch_imports (
  user_id uuid not null references public.profiles(id) on delete cascade,
  batch_id uuid not null,
  primary key (user_id, batch_id)
);

comment on table public.undone_watch_imports is
  'Watch history imports a person took back out, so a late retry cannot save them again.';

-- Sealed: only the two functions below touch it.
alter table public.undone_watch_imports enable row level security;
revoke all on table public.undone_watch_imports from public, anon, authenticated, service_role;

create or replace function public.import_my_watch_events(p_batch_id uuid, p_entries jsonb)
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

  -- One import or undo at a time per person. The check for a movie already
  -- here cannot see what another request has not committed yet, so a batch sent
  -- again while its first try was still running used to save everything twice.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('watch_import:' || v_user::text, 0)
  );

  -- A batch id belongs to whoever used it first.
  if exists (
    select 1 from public.user_watch_events
    where import_batch_id = p_batch_id and user_id <> v_user
  ) then
    raise exception 'That import is not yours'
      using errcode = '42501';
  end if;

  -- A try that was slow to arrive must not bring back what was undone.
  if exists (
    select 1 from public.undone_watch_imports undone
    where undone.user_id = v_user and undone.batch_id = p_batch_id
  ) then
    raise exception 'That import was undone. Import the file again.'
      using errcode = 'P0001';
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

create or replace function public.undo_my_watch_import(p_batch_id uuid)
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

  -- Waits for a batch of this import still being saved, so that goes too.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('watch_import:' || auth.uid()::text, 0)
  );

  if p_batch_id is not null then
    insert into public.undone_watch_imports (user_id, batch_id)
    values (auth.uid(), p_batch_id)
    on conflict do nothing;
  end if;

  delete from public.user_watch_events
  where user_id = auth.uid()
    and import_batch_id = p_batch_id;

  get diagnostics v_removed = row_count;
  return v_removed;
end;
$$;

commit;
