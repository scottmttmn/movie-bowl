begin;

-- Restaurant bowls become anything bowls, and Google Places leaves the app.
-- A restaurant bowl was an anything bowl with Google search, hours and place
-- details on top, and those did not earn their keep. Each restaurant bowl
-- keeps its slips, members and history: it wears the plate emoji, a slip's
-- cuisine is already its tag, and a Google place becomes a Maps link, which
-- an anything slip's drawn sheet turns into Directions. See
-- output/designs/anything-bowls.md.

-- Both helpers exist only to convert, so they live in this session alone.
-- Percent-encodes every byte outside the unreserved set, as Maps expects.
create function pg_temp.url_encode(p_value text)
returns text
language plpgsql
immutable
as $$
declare
  v_bytes bytea := convert_to(coalesce(p_value, ''), 'UTF8');
  v_out text := '';
  v_byte integer;
begin
  for i in 0 .. length(v_bytes) - 1 loop
    v_byte := get_byte(v_bytes, i);
    if (v_byte between 48 and 57) or (v_byte between 65 and 90) or (v_byte between 97 and 122)
      or v_byte in (45, 46, 95, 126) then
      v_out := v_out || chr(v_byte);
    else
      v_out := v_out || '%' || upper(lpad(to_hex(v_byte), 2, '0'));
    end if;
  end loop;
  return v_out;
end;
$$;

-- Maps' own search link: that exact place where Google gave one and it still
-- exists, a search by name otherwise, which is what Directions did for a
-- restaurant added by hand.
create function pg_temp.maps_link(p_name text, p_place_id text)
returns text
language sql
immutable
as $$
  select 'https://www.google.com/maps/search/?api=1&query='
    || pg_temp.url_encode(p_name)
    || coalesce('&query_place_id=' || nullif(pg_temp.url_encode(p_place_id), ''), '');
$$;

create temporary table restaurant_bowl on commit drop as
select id from public.bowls where kind = 'restaurants';

-- The one time a bowl's kind changes. The bowl goes first, so the slip
-- trigger reads the new kind and accepts a link on them.
alter table public.bowls disable trigger keep_bowl_kind;

update public.bowls
set kind = 'anything',
    emoji = U&'\+01F37D\FE0F'
where kind = 'restaurants';

alter table public.bowls enable trigger keep_bowl_kind;

-- Every restaurant keeps its Directions button, drawn ones included.
update public.bowl_movies slip
set link = pg_temp.maps_link(slip.title, slip.place_id),
    place_id = null
where slip.bowl_id in (select id from restaurant_bowl);

update public.bowl_draw_events draw
set link = pg_temp.maps_link(draw.title, draw.place_id),
    place_id = null
where draw.bowl_id in (select id from restaurant_bowl);

alter table public.bowls
  drop constraint bowls_kind_check,
  add constraint bowls_kind_check check (kind in ('movies', 'anything'));

comment on column public.bowls.kind is
  'What the bowl draws: movies or anything. Set at creation and never changed.';

comment on column public.bowl_movies.cuisine is
  'Anything bowls only: the slip''s tag.';

-- Google is gone: its budgets, the restaurant switch, the place columns, and
-- the planned-day return window the Open filter existed for.
drop function public.begin_place_details_fetch(uuid, uuid, text, text, integer);
drop function public.begin_place_hours_fetch(uuid, uuid, text[], integer);
drop table public.place_details_usage;
drop function public.set_bowl_draw_return_window(uuid, timestamptz);

-- The bowl context stops reporting the switch before the column goes.
create or replace function public.get_my_bowl_context()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := auth.uid();
  v_default uuid;
  v_bowls jsonb;
begin
  if v_user_id is null then
    raise exception 'You must be signed in to load your bowls.' using errcode = '42501';
  end if;
  for attempt in 1..2 loop
    v_default := public._ensure_user_bowl_default(v_user_id);
    select coalesce(jsonb_agg(to_jsonb(c) order by c.last_activity_at desc nulls last, c.name, c.id), '[]'::jsonb)
      into v_bowls from public._accessible_bowl_context(v_user_id) c;
    if (v_default is null and jsonb_array_length(v_bowls) = 0)
      or exists (select 1 from jsonb_array_elements(v_bowls) c where c->>'id' = v_default::text) then
      return jsonb_build_object('default_bowl_id', v_default, 'bowls', v_bowls);
    end if;
  end loop;
  raise exception 'Your bowls changed. Please try again.' using errcode = '40001';
end;
$$;

-- profiles.restaurant_bowls_enabled, bowl_movies.place_id and
-- bowl_draw_events.place_id and return_until stay for one release, unread and
-- unwritten. A release applies this before the new client ships, and the
-- client already open in people's tabs still selects them, so dropping them
-- here would break every bowl until that tab reloads. A later migration drops
-- them once that client is gone.
comment on column public.profiles.restaurant_bowls_enabled is
  'Retired with restaurant bowls; kept only for clients older than December 2026. To be dropped.';
comment on column public.bowl_movies.place_id is
  'Retired with Google Places; always null. Kept only for older clients. To be dropped.';
comment on column public.bowl_draw_events.place_id is
  'Retired with Google Places; always null. Kept only for older clients. To be dropped.';
comment on column public.bowl_draw_events.return_until is
  'Retired with restaurant bowls; no longer read. Kept only for older clients. To be dropped.';

-- The trigger named place_id; the new one watches only what still matters.
drop trigger match_bowl_movie_to_bowl_kind on public.bowl_movies;

create or replace function public._match_bowl_movie_to_bowl_kind()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text;
begin
  select kind into v_kind from public.bowls where id = new.bowl_id;

  if v_kind = 'anything' and new.tmdb_id > 0 then
    raise exception 'Anything bowls hold slips, not movies.'
      using errcode = '22023';
  end if;

  if v_kind = 'movies' and (new.cuisine is not null or new.link is not null) then
    raise exception 'Movie bowls hold movies, not slips.'
      using errcode = '22023';
  end if;

  return new;
end;
$$;

create trigger match_bowl_movie_to_bowl_kind
before insert or update of bowl_id, tmdb_id, cuisine, link on public.bowl_movies
for each row execute function public._match_bowl_movie_to_bowl_kind();

create or replace function public.create_owned_bowl(p_bowl_id uuid, p_name text, p_kind text, p_emoji text)
returns public.bowls
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_kind text := coalesce(p_kind, 'movies');
  v_emoji text := nullif(trim(coalesce(p_emoji, '')), '');
  v_bowl public.bowls%rowtype;
begin
  if v_user_id is null then
    raise exception 'You must be signed in to create a bowl.'
      using errcode = '42501';
  end if;

  if p_bowl_id is null then
    raise exception 'A bowl id is required.'
      using errcode = '22023';
  end if;

  if v_name is null then
    raise exception 'Bowl name is required.'
      using errcode = '22023';
  end if;

  if v_kind not in ('movies', 'anything') then
    raise exception 'Unknown bowl kind.'
      using errcode = '22023';
  end if;

  -- An anything bowl always has an emoji; a movie bowl never does.
  if v_kind = 'anything' then
    v_emoji := coalesce(v_emoji, U&'\2728');
    if char_length(v_emoji) > 16 then
      raise exception 'That emoji is too long.'
        using errcode = '22023';
    end if;
  else
    v_emoji := null;
  end if;

  -- The same lock the limit trigger takes, taken first: a duplicate submission
  -- racing this one waits here and then finds the committed bowl, instead of
  -- missing it and colliding on insert.
  perform pg_advisory_xact_lock(hashtextextended('owned_bowl_limit:' || v_user_id::text, 0));

  select *
  into v_bowl
  from public.bowls
  where id = p_bowl_id
    and owner_id = v_user_id;

  if v_bowl.id is null then
    insert into public.bowls (id, owner_id, name, kind, emoji)
    values (p_bowl_id, v_user_id, v_name, v_kind, v_emoji)
    on conflict (id) do nothing
    returning * into v_bowl;

    -- The id is taken by a bowl this caller does not own. A client-generated
    -- UUID only collides by replay, so say nothing about whose it is.
    if v_bowl.id is null then
      raise exception 'This bowl could not be created. Please try again.'
        using errcode = 'P0001';
    end if;
  end if;

  insert into public.bowl_members (bowl_id, user_id, role)
  values (v_bowl.id, v_user_id, 'Owner')
  on conflict (bowl_id, user_id) do nothing;

  return v_bowl;
end;
$$;

-- The draw no longer copies a place; the slip's link carries what it did.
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

-- Returning is the two-hour undo for every bowl again: the later deadline
-- existed only for a restaurant drawn ahead for a day.
create or replace function public.return_bowl_draw_to_bowl(p_draw_event_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_draw_event public.bowl_draw_events%rowtype;
  v_new_bowl_movie_id uuid;
  v_active_movie_count integer;
  v_returned_at timestamptz := now();
  v_restores_slip boolean;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to move a movie to a bowl.'
      using errcode = '42501';
  end if;

  select *
  into v_draw_event
  from public.bowl_draw_events
  where id = p_draw_event_id
  for update;

  if not found
    or v_draw_event.returned_at is not null
    or v_draw_event.removed_at is not null then
    raise exception 'This draw is no longer available to move to the bowl.'
      using errcode = 'P0001';
  end if;

  if v_draw_event.bowl_id is null or not public.can_draw_from_bowl(v_draw_event.bowl_id) then
    raise exception 'You do not have permission to move this movie to the bowl.'
      using errcode = '42501';
  end if;

  -- The client disables the action once the window closes; this is the check
  -- that actually holds, for an older client or a direct call.
  if v_returned_at > v_draw_event.drawn_at + interval '2 hours' then
    raise exception 'This draw is too old to move back to the bowl. Add the movie again instead.'
      using errcode = 'P0001';
  end if;

  -- Locks the bowl as install and removal do, so the pack cannot be removed
  -- between this check and the insert.
  select v_draw_event.starter_pack is null
    or bowl.starter_pack is not distinct from v_draw_event.starter_pack
  into v_restores_slip
  from public.bowls bowl
  where bowl.id = v_draw_event.bowl_id
  for update;

  if v_restores_slip then
    select count(*)::integer
    into v_active_movie_count
    from public.bowl_movies
    where bowl_id = v_draw_event.bowl_id
      and drawn_at is null;

    if v_active_movie_count >= 500 then
      raise exception 'Bowl is at the undrawn movie limit (500).'
        using errcode = 'P0001';
    end if;

    begin
      insert into public.bowl_movies (
        bowl_id,
        added_by,
        tmdb_id,
        title,
        poster_path,
        release_date,
        runtime,
        genres,
        overview,
        snapshot_at,
        added_by_name,
        starter_pack,
        note,
        cuisine,
        link
      )
      values (
        v_draw_event.bowl_id,
        v_draw_event.added_by,
        v_draw_event.tmdb_id,
        v_draw_event.title,
        v_draw_event.poster_path,
        v_draw_event.release_date,
        v_draw_event.runtime,
        v_draw_event.genres,
        v_draw_event.overview,
        coalesce(v_draw_event.snapshot_at, v_returned_at),
        v_draw_event.added_by_name,
        v_draw_event.starter_pack,
        v_draw_event.note,
        v_draw_event.cuisine,
        v_draw_event.link
      )
      returning id into v_new_bowl_movie_id;
    exception
      when unique_violation then
        raise exception 'This movie is already in the bowl.'
          using errcode = '23505', constraint = 'bowl_active_tmdb_movies_pkey';
    end;
  end if;

  update public.bowl_draw_events
  set returned_at = v_returned_at,
      returned_by = auth.uid()
  where id = v_draw_event.id;

  -- Every return that reaches here is inside the window, so it is an undo and
  -- the personal rows this draw generated go with it.
  delete from public.user_watch_events
  where source_draw_event_id = v_draw_event.id
    and source_kind = 'bowl_draw';

  return v_new_bowl_movie_id;
end;
$$;

commit;
