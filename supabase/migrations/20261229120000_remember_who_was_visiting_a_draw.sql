begin;

-- A friend visiting for the one-night mix gets the draw in their Watch History
-- through settle_bowl_mix_draw, a second call the drawing phone makes after
-- the draw is saved. That call read who was visiting at the time it ran, so a
-- friend who tapped "Take them back" between the two, or whose half hour ran
-- out there, was missed -- even when the movie drawn was theirs. The draw now
-- writes down who was visiting, and settling reads that.
create table public.bowl_mix_draw_guests (
  draw_event_id uuid not null references public.bowl_draw_events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  source_bowl_ids uuid[] not null,
  primary key (draw_event_id, user_id)
);

create index bowl_mix_draw_guests_user_idx on public.bowl_mix_draw_guests (user_id);

comment on table public.bowl_mix_draw_guests is
  'One-night mix: the friends visiting when a draw was made, and the bowls they had brought.';

-- Sealed like the rest of the mix: only the functions below touch it.
alter table public.bowl_mix_draw_guests enable row level security;
revoke all on table public.bowl_mix_draw_guests from public, anon, authenticated, service_role;

create or replace function public._record_bowl_movie_draw(
  p_bowl_movie_id uuid,
  p_watched_timezone text,
  p_turn_bucket_key text
)
returns table (
  draw_event_id uuid,
  drawn_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_movie public.bowl_movies%rowtype;
  v_bowl_name text;
  v_bowl_kind text;
  v_draw_event_id uuid;
  v_drawn_at timestamptz := now();
  v_watched_timezone text := coalesce(nullif(btrim(p_watched_timezone), ''), 'UTC');
  v_watched_on date;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to draw from a bowl.'
      using errcode = '42501';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_timezone_names timezone_info
    where timezone_info.name = v_watched_timezone
  ) then
    raise exception 'The watched timezone is not recognized.'
      using errcode = '22023';
  end if;

  v_watched_on := (v_drawn_at at time zone v_watched_timezone)::date;

  select *
  into v_movie
  from public.bowl_movies
  where id = p_bowl_movie_id
  for update;

  if not found or v_movie.drawn_at is not null then
    raise exception 'This movie is no longer available to draw.'
      using errcode = 'P0001';
  end if;

  -- A friend's movie is in the bowl only while they are. Their copies are
  -- cleared by the next read of the bowl's mix, which a screen left open all
  -- night may never make, so the draw itself refuses one they took home.
  if v_movie.mix_guest_id is not null and not exists (
    select 1
    from public.bowl_mix_guests guest
    where guest.bowl_id = v_movie.bowl_id
      and guest.user_id = v_movie.mix_guest_id
      and guest.expires_at > now()
  ) then
    raise exception 'This movie is no longer available to draw.'
      using errcode = 'P0001';
  end if;

  if not public.can_draw_from_bowl(v_movie.bowl_id) then
    raise exception 'You do not have permission to draw in this bowl.'
      using errcode = '42501';
  end if;

  select name, kind
  into v_bowl_name, v_bowl_kind
  from public.bowls
  where id = v_movie.bowl_id;

  if v_bowl_name is null then
    raise exception 'This bowl is no longer available.'
      using errcode = 'P0001';
  end if;

  update public.bowl_movies
  set drawn_at = v_drawn_at,
      drawn_by = auth.uid(),
      is_pinned = false
  where id = v_movie.id;

  insert into public.bowl_draw_events (
    bowl_id,
    source_bowl_movie_id,
    bowl_name,
    added_by,
    added_by_name,
    starter_pack,
    turn_bucket_key,
    drawn_by,
    tmdb_id,
    title,
    poster_path,
    release_date,
    runtime,
    genres,
    overview,
    snapshot_at,
    drawn_at,
    note,
    cuisine,
    link
  )
  values (
    v_movie.bowl_id,
    v_movie.id,
    v_bowl_name,
    v_movie.added_by,
    v_movie.added_by_name,
    v_movie.starter_pack,
    p_turn_bucket_key,
    auth.uid(),
    v_movie.tmdb_id,
    v_movie.title,
    v_movie.poster_path,
    v_movie.release_date,
    v_movie.runtime,
    coalesce(v_movie.genres, '{}'),
    v_movie.overview,
    v_movie.snapshot_at,
    v_drawn_at,
    v_movie.note,
    v_movie.cuisine,
    v_movie.link
  )
  returning id into v_draw_event_id;

  -- Who is visiting is settled here, with the draw: a friend may take their
  -- movies home before the phone that drew gets to settle their part of it.
  insert into public.bowl_mix_draw_guests (draw_event_id, user_id, source_bowl_ids)
  select v_draw_event_id, guest.user_id, guest.source_bowl_ids
  from public.bowl_mix_guests guest
  where guest.bowl_id = v_movie.bowl_id
    and guest.expires_at > v_drawn_at;

  insert into public.user_watch_events (
    user_id,
    source_draw_event_id,
    source_kind,
    bowl_name,
    tmdb_id,
    title,
    poster_path,
    release_date,
    runtime,
    genres,
    overview,
    watched_on,
    note
  )
  select
    participant.user_id,
    v_draw_event_id,
    'bowl_draw',
    v_bowl_name,
    v_movie.tmdb_id,
    v_movie.title,
    v_movie.poster_path,
    v_movie.release_date,
    v_movie.runtime,
    coalesce(v_movie.genres, '{}'),
    v_movie.overview,
    v_watched_on,
    v_movie.note
  from (
    select b.owner_id as user_id
    from public.bowls b
    where b.id = v_movie.bowl_id
    union
    select member.user_id
    from public.bowl_members member
    where member.bowl_id = v_movie.bowl_id
  ) participant
  where participant.user_id is not null
    -- Personal history is a watch record. A slip drawn is not a movie
    -- watched, and Watch History has no way to show one.
    and v_bowl_kind = 'movies'
  on conflict (user_id, source_draw_event_id) do nothing;

  return query select v_draw_event_id, v_drawn_at;
end;
$$;

create or replace function public.settle_bowl_mix_draw(p_bowl_movie_id uuid, p_away_user_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.bowl_draw_events%rowtype;
  v_movie public.bowl_movies%rowtype;
  v_source public.bowl_movies%rowtype;
  v_away uuid[] := coalesce(p_away_user_ids, '{}');
  v_guests uuid[];
  v_present uuid[];
  v_watched_on date;
  v_source_name text;
  v_added integer;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to change a draw.'
      using errcode = '42501';
  end if;

  select e.* into v_event
  from public.bowl_draw_events e
  where e.source_bowl_movie_id = p_bowl_movie_id
    and e.drawn_by = auth.uid()
    and e.mix_parent_event_id is null
    and e.returned_at is null
    and e.removed_at is null
    and now() <= e.drawn_at + interval '10 minutes'
  for update of e;

  if not found then
    return 0;
  end if;

  select * into v_movie from public.bowl_movies where id = p_bowl_movie_id;

  -- The friends the draw found visiting, less any marked away. Read from the
  -- draw's own record, so one who has gone home since still gets the movie and
  -- one who came after does not.
  select coalesce(array_agg(guest.user_id), '{}') into v_guests
  from public.bowl_mix_draw_guests guest
  where guest.draw_event_id = v_event.id
    and not (guest.user_id = any (v_away));

  select w.watched_on into v_watched_on
  from public.user_watch_events w
  where w.source_draw_event_id = v_event.id
    and w.user_id = auth.uid();

  insert into public.user_watch_events (
    user_id, source_draw_event_id, source_kind, bowl_name, tmdb_id, title,
    poster_path, release_date, runtime, genres, overview, watched_on, note
  )
  select
    friend.id, v_event.id, 'bowl_draw', v_event.bowl_name, v_event.tmdb_id,
    v_event.title, v_event.poster_path, v_event.release_date, v_event.runtime,
    coalesce(v_event.genres, '{}'), v_event.overview,
    coalesce(v_watched_on, (v_event.drawn_at at time zone 'UTC')::date),
    v_event.note
  from unnest(v_guests) as friend(id)
  join public.bowls b on b.id = v_event.bowl_id and b.kind = 'movies'
  on conflict (user_id, source_draw_event_id) do nothing;
  get diagnostics v_added = row_count;

  update public.bowl_mix_guests guest
  set expires_at = greatest(guest.expires_at, now() + interval '30 minutes')
  where guest.bowl_id = v_event.bowl_id
    and guest.expires_at > v_event.drawn_at;

  if v_movie.mix_guest_id is null or v_movie.mix_source_movie_ids is null then
    return v_added;
  end if;

  -- Everyone in the room: the friends here, and the bowl's own people who
  -- were not marked away.
  select array_agg(distinct person.id) into v_present
  from (
    select unnest(v_guests) as id
    union all
    select auth.uid()
    union all
    select b.owner_id from public.bowls b where b.id = v_event.bowl_id
    union all
    select m.user_id from public.bowl_members m where m.bowl_id = v_event.bowl_id
  ) person
  where person.id is not null
    and (person.id = auth.uid() or not (person.id = any (v_away)));

  for v_source in
    select *
    from public.bowl_movies m
    where m.id = any (v_movie.mix_source_movie_ids)
      and m.drawn_at is null
      and m.added_by = v_movie.mix_guest_id
      -- Only from the bowls the friend chose to bring.
      and m.bowl_id = any (coalesce((
        select guest.source_bowl_ids
        from public.bowl_mix_draw_guests guest
        where guest.draw_event_id = v_event.id
          and guest.user_id = v_movie.mix_guest_id
      ), '{}'))
    for update
  loop
    -- Two or more of that bowl's people here: their movie night too.
    if (
      select count(*)
      from unnest(v_present) as person(id)
      where exists (
        select 1 from public.bowls b where b.id = v_source.bowl_id and b.owner_id = person.id
      ) or exists (
        select 1 from public.bowl_members m where m.bowl_id = v_source.bowl_id and m.user_id = person.id
      )
    ) < 2 then
      continue;
    end if;

    if exists (
      select 1 from public.bowl_draw_events child
      where child.mix_parent_event_id = v_event.id
        and child.bowl_id = v_source.bowl_id
    ) then
      continue;
    end if;

    select name into v_source_name from public.bowls where id = v_source.bowl_id;

    update public.bowl_movies
    set drawn_at = v_event.drawn_at,
        drawn_by = auth.uid(),
        is_pinned = false
    where id = v_source.id;

    -- History rows come from the draw here, never a second time from this.
    insert into public.bowl_draw_events (
      bowl_id, source_bowl_movie_id, bowl_name, added_by, added_by_name,
      starter_pack, turn_bucket_key, drawn_by, tmdb_id, title, poster_path,
      release_date, runtime, genres, overview, snapshot_at, drawn_at, note,
      cuisine, link, mix_parent_event_id
    )
    values (
      v_source.bowl_id, v_source.id, v_source_name, v_source.added_by,
      v_source.added_by_name, null, null, auth.uid(), v_source.tmdb_id,
      v_source.title, v_source.poster_path, v_source.release_date,
      v_source.runtime, coalesce(v_source.genres, '{}'), v_source.overview,
      v_source.snapshot_at, v_event.drawn_at, v_source.note, v_source.cuisine,
      v_source.link, v_event.id
    );
  end loop;

  return v_added;
end;
$$;

commit;
