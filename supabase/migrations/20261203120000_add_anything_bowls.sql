begin;

-- Anything bowls: a third kind of bowl that draws whatever was written on the
-- slip. Nothing about one is looked up anywhere, so it is a restaurant bowl
-- without Google: paper slips with a non-positive tmdb_id that every TMDB
-- pipeline already skips, one tag per slip in the column restaurant bowls
-- call cuisine, and an optional link. The bowl wears an emoji its owner picks.
-- See output/designs/anything-bowls.md.

alter table public.bowls
  drop constraint bowls_kind_check,
  add constraint bowls_kind_check check (kind in ('movies', 'restaurants', 'anything'));

comment on column public.bowls.kind is
  'What the bowl draws: movies, restaurants or anything. Set at creation and never changed.';

-- The emoji is the bowl's whole identity in lists and on its slips. The app
-- offers a short list; the table only bounds the length, so a newer list
-- never needs a migration. Only an anything bowl has one.
alter table public.bowls
  add column emoji text
    constraint bowls_emoji_length check (char_length(emoji) between 1 and 16),
  add constraint bowls_emoji_kind check (emoji is null or kind = 'anything');

comment on column public.bowls.emoji is
  'Anything bowls only: the emoji on the bowl''s badge and its slips.';

-- A slip's link opens on whoever draws it, so only web links are kept: a
-- javascript: or data: link typed into the box can never become a script on
-- someone else's screen.
alter table public.bowl_movies
  add column link text
    constraint bowl_movies_link_web check (
      char_length(link) <= 2048 and link ~* '^https?://[^[:space:]/?#]+\.[^[:space:]/?#]'
    );

alter table public.bowl_draw_events
  add column link text;

comment on column public.bowl_movies.cuisine is
  'Restaurant bowls: the cuisine the adder picked. Anything bowls: the slip''s tag.';
comment on column public.bowl_movies.link is
  'Anything bowls only: an optional web link, opened from the drawn slip.';

-- A slip has to match its bowl. Neither paper kind ever carries a TMDB id;
-- a movie bowl carries none of their fields; and only a restaurant bowl
-- holds a Google place.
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

  if v_kind = 'restaurants' and new.tmdb_id > 0 then
    raise exception 'Restaurant bowls hold restaurants, not movies.'
      using errcode = '22023';
  end if;

  if v_kind = 'anything' and new.tmdb_id > 0 then
    raise exception 'Anything bowls hold slips, not movies.'
      using errcode = '22023';
  end if;

  if v_kind = 'movies' and (new.cuisine is not null or new.place_id is not null or new.link is not null) then
    raise exception 'Movie bowls hold movies, not restaurants.'
      using errcode = '22023';
  end if;

  if v_kind = 'anything' and new.place_id is not null then
    raise exception 'Only restaurant bowls hold Google places.'
      using errcode = '22023';
  end if;

  if v_kind = 'restaurants' and new.link is not null then
    raise exception 'Restaurant slips take no link.'
      using errcode = '22023';
  end if;

  return new;
end;
$$;

drop trigger match_bowl_movie_to_bowl_kind on public.bowl_movies;
create trigger match_bowl_movie_to_bowl_kind
before insert or update of bowl_id, tmdb_id, cuisine, place_id, link on public.bowl_movies
for each row execute function public._match_bowl_movie_to_bowl_kind();

-- Creation takes the emoji. Anything bowls are offered to every account;
-- restaurant bowls stay behind their Settings switch, which only the app
-- reads. The shorter forms keep every existing caller working.
create function public.create_owned_bowl(p_bowl_id uuid, p_name text, p_kind text, p_emoji text)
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

  if v_kind not in ('movies', 'restaurants', 'anything') then
    raise exception 'Unknown bowl kind.'
      using errcode = '22023';
  end if;

  -- An anything bowl always has an emoji; no other kind has one.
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

revoke all on function public.create_owned_bowl(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.create_owned_bowl(uuid, text, text, text) to authenticated;

comment on function public.create_owned_bowl(uuid, text, text, text) is
  'Creates a bowl of the given kind, with an anything bowl''s emoji, and its Owner membership in one transaction. Repeating the same bowl id returns the existing bowl.';

create or replace function public.create_owned_bowl(p_bowl_id uuid, p_name text, p_kind text)
returns public.bowls
language sql
security definer
set search_path = public
as $$
  select * from public.create_owned_bowl(p_bowl_id, p_name, p_kind, null);
$$;

-- The account's bowl list carries each anything bowl's emoji beside its
-- kind, so every list and picker can draw the bowl without a second read.
drop function public._accessible_bowl_context(uuid);

create function public._accessible_bowl_context(p_user_id uuid)
returns table (id uuid, name text, owner_id uuid, remaining_count bigint,
               member_count bigint, last_activity_at timestamptz, kind text, emoji text)
language sql stable security definer set search_path = '' as $$
  select b.id, b.name, b.owner_id,
    (select count(*) from public.bowl_movies m
     where m.bowl_id = b.id and m.drawn_at is null),
    (select count(*) from (
      select b.owner_id as user_id where b.owner_id is not null
      union select bm.user_id from public.bowl_members bm where bm.bowl_id = b.id
    ) members),
    greatest(b.created_at, b.updated_at,
      (select max(greatest(m.added_at, m.drawn_at))
       from public.bowl_movies m where m.bowl_id = b.id)),
    b.kind,
    b.emoji
  from public.bowls b
  where b.owner_id = p_user_id or exists (
    select 1 from public.bowl_members bm
    where bm.bowl_id = b.id and bm.user_id = p_user_id
  );
$$;

revoke all on function public._accessible_bowl_context(uuid) from public, anon, authenticated;

-- A draw copies the slip's link onto its event, as it does the cuisine, and
-- still writes personal watch history for movie bowls alone.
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
    place_id,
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
    v_movie.place_id,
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
    -- Personal history is a watch record. A restaurant drawn is not a movie
    -- watched, and Watch History has no way to show one.
    and v_bowl_kind = 'movies'
  on conflict (user_id, source_draw_event_id) do nothing;

  return query select v_draw_event_id, v_drawn_at;
end;
$$;

-- Returning an anything slip puts its link back on the new slip.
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
  -- that actually holds, for an older client or a direct call. A restaurant
  -- drawn ahead for a day carries a later deadline in return_until.
  if v_returned_at > greatest(
    v_draw_event.drawn_at + interval '2 hours',
    coalesce(v_draw_event.return_until, v_draw_event.drawn_at)
  ) then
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
        place_id,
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
        v_draw_event.place_id,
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
