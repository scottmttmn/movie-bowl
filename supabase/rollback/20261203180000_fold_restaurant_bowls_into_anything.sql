-- Reverts 20261203180000_fold_restaurant_bowls_into_anything.sql. Move into
-- migrations/ with a fresh timestamp to run it, and deploy the client that
-- offers restaurant bowls and Google Places with it. It brings back the
-- schema, not the data: converted bowls stay anything bowls with Maps links,
-- which the restored kind still accepts, no draw gets a later return
-- deadline back, and every account's restaurant switch starts off.
begin;

alter table public.bowls
  drop constraint bowls_kind_check,
  add constraint bowls_kind_check check (kind in ('movies', 'restaurants', 'anything'));

comment on column public.bowls.kind is
  'What the bowl draws: movies, restaurants or anything. Set at creation and never changed.';

comment on column public.bowl_movies.cuisine is
  'Restaurant bowls: the cuisine the adder picked. Anything bowls: the slip''s tag.';

alter table public.bowl_movies
  add column place_id text
    constraint bowl_movies_place_id_length check (char_length(place_id) between 1 and 512);
alter table public.bowl_draw_events
  add column place_id text;

comment on column public.bowl_movies.place_id is
  'Restaurant bowls only: the Google place id, when the slip came from search.';

alter table public.profiles
  add column restaurant_bowls_enabled boolean not null default false;

comment on column public.profiles.restaurant_bowls_enabled is
  'Whether this account is offered restaurant bowls when creating a bowl.';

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

create trigger match_bowl_movie_to_bowl_kind
before insert or update of bowl_id, tmdb_id, cuisine, place_id, link on public.bowl_movies
for each row execute function public._match_bowl_movie_to_bowl_kind();

-- Creation takes the emoji. Anything bowls are offered to every account;
-- restaurant bowls stay behind their Settings switch, which only the app
-- reads. The shorter forms keep every existing caller working.

create or replace function public.get_my_bowl_context()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := auth.uid();
  v_default uuid;
  v_bowls jsonb;
  v_restaurants boolean;
begin
  if v_user_id is null then
    raise exception 'You must be signed in to load your bowls.' using errcode = '42501';
  end if;
  select coalesce(p.restaurant_bowls_enabled, false) into v_restaurants
    from public.profiles p where p.id = v_user_id;
  for attempt in 1..2 loop
    v_default := public._ensure_user_bowl_default(v_user_id);
    select coalesce(jsonb_agg(to_jsonb(c) order by c.last_activity_at desc nulls last, c.name, c.id), '[]'::jsonb)
      into v_bowls from public._accessible_bowl_context(v_user_id) c;
    if (v_default is null and jsonb_array_length(v_bowls) = 0)
      or exists (select 1 from jsonb_array_elements(v_bowls) c where c->>'id' = v_default::text) then
      return jsonb_build_object('default_bowl_id', v_default, 'bowls', v_bowls,
        'restaurant_bowls_enabled', coalesce(v_restaurants, false));
    end if;
  end loop;
  raise exception 'Your bowls changed. Please try again.' using errcode = '40001';
end;
$$;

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

-- The drawn restaurant's sheet asks Google for the place's hours, phone,
-- website, whether it takes reservations and one photo. Those fields bill at
-- Google's Enterprise + Atmosphere rate and the photo at its own, each free for
-- 1,000 a month, and Google's console caps per day rather than per month. This
-- holds the monthly line: a request is reserved here before the vendor call,
-- and refused once the month's budget is spent.
--
-- Nothing Google returns is kept; only the count is.
create table public.place_details_usage (
  usage_month date not null,
  sku text not null check (sku in ('details', 'photo')),
  request_count integer not null default 0 check (request_count >= 0),
  primary key (usage_month, sku)
);

alter table public.place_details_usage enable row level security;

-- Sealed: only begin_place_details_fetch writes it, and reading it is an owner
-- in the SQL editor.
revoke all on table public.place_details_usage from public, anon, authenticated, service_role;

-- Reserves one request of p_sku for p_user_id looking up p_place_id in
-- p_bowl_id. Answers 'ok' when the call may go ahead, 'denied' when the caller
-- cannot see that place in that bowl (so the route is never a free proxy to
-- Google), and 'over_budget' once the month is spent.
create function public.begin_place_details_fetch(
  p_user_id uuid,
  p_bowl_id uuid,
  p_place_id text,
  p_sku text,
  p_monthly_budget integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  reserved integer;
  this_month date := date_trunc('month', now() at time zone 'UTC')::date;
begin
  if p_sku is null or p_sku not in ('details', 'photo') then
    raise exception 'Unknown place details sku.' using errcode = '22023';
  end if;

  if p_user_id is null or p_bowl_id is null or coalesce(p_place_id, '') = '' or not exists (
    select 1
    from public.bowls b
    where b.id = p_bowl_id
      and b.kind = 'restaurants'
      and (b.owner_id = p_user_id or exists (
        select 1 from public.bowl_members m where m.bowl_id = b.id and m.user_id = p_user_id
      ))
      and (
        exists (select 1 from public.bowl_movies s where s.bowl_id = b.id and s.place_id = p_place_id)
        or exists (
          select 1 from public.bowl_draw_events e
          where e.bowl_id = b.id and e.place_id = p_place_id and e.removed_at is null
        )
      )
  ) then
    return 'denied';
  end if;

  if coalesce(p_monthly_budget, 0) <= 0 then
    return 'over_budget';
  end if;

  -- One upsert serializes simultaneous requests against the same month.
  insert into public.place_details_usage (usage_month, sku, request_count)
  values (this_month, p_sku, 1)
  on conflict (usage_month, sku) do update
    set request_count = public.place_details_usage.request_count + 1
    where public.place_details_usage.request_count < p_monthly_budget
  returning request_count into reserved;

  return case when reserved is null then 'over_budget' else 'ok' end;
end;
$$;

revoke all on function public.begin_place_details_fetch(uuid, uuid, text, text, integer)
from public, anon, authenticated;
grant execute on function public.begin_place_details_fetch(uuid, uuid, text, text, integer) to service_role;

comment on table public.place_details_usage is
  'Monthly count of Google Place Details and photo requests. Sealed; written only by begin_place_details_fetch.';
comment on function public.begin_place_details_fetch(uuid, uuid, text, text, integer) is
  'Checks the caller can see the place in a restaurant bowl, then reserves one Google request against the month.';

-- The restaurant bowl's Open filter asks Google for the opening hours of every
-- slip still in the bowl, so it can leave out the places closed at the time
-- the group means to eat. Hours alone bill at Google's Place Details Enterprise
-- rate, a different line from the drawn sheet's Enterprise + Atmosphere
-- request, each free for 1,000 a month. So hours get their own count: a busy
-- month of filtering cannot take the drawn sheet's links away, or the reverse.
alter table public.place_details_usage
  drop constraint place_details_usage_sku_check;
alter table public.place_details_usage
  add constraint place_details_usage_sku_check check (sku in ('details', 'photo', 'hours'));

-- Reserves hours lookups for p_user_id filtering p_bowl_id. Answers the place
-- ids that may be asked about: those of p_place_ids the bowl still holds
-- undrawn, at most forty, and no more than the month has left. Null means the
-- caller cannot see that bowl, so the route is never a free proxy to Google;
-- an empty array means the month is spent or none of the places is in the
-- bowl. Nothing Google returns is kept; only the count is.
create function public.begin_place_hours_fetch(
  p_user_id uuid,
  p_bowl_id uuid,
  p_place_ids text[],
  p_monthly_budget integer
)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  allowed text[];
  used integer;
  granted integer;
  this_month date := date_trunc('month', now() at time zone 'UTC')::date;
begin
  if p_user_id is null or p_bowl_id is null or not exists (
    select 1
    from public.bowls b
    where b.id = p_bowl_id
      and b.kind = 'restaurants'
      and (b.owner_id = p_user_id or exists (
        select 1 from public.bowl_members m where m.bowl_id = b.id and m.user_id = p_user_id
      ))
  ) then
    return null;
  end if;

  select coalesce(array_agg(place_id order by place_id), '{}')
  into allowed
  from (
    select distinct s.place_id
    from public.bowl_movies s
    where s.bowl_id = p_bowl_id
      and s.drawn_at is null
      and s.place_id = any (coalesce(p_place_ids, '{}'))
    order by s.place_id
    limit 40
  ) held;

  if cardinality(allowed) = 0 or coalesce(p_monthly_budget, 0) <= 0 then
    return '{}';
  end if;

  -- The row lock serializes simultaneous requests against the same month.
  insert into public.place_details_usage (usage_month, sku, request_count)
  values (this_month, 'hours', 0)
  on conflict (usage_month, sku) do nothing;

  select request_count into used
  from public.place_details_usage
  where usage_month = this_month and sku = 'hours'
  for update;

  granted := greatest(0, least(cardinality(allowed), p_monthly_budget - used));
  if granted = 0 then
    return '{}';
  end if;

  update public.place_details_usage
  set request_count = used + granted
  where usage_month = this_month and sku = 'hours';

  return allowed[1:granted];
end;
$$;

revoke all on function public.begin_place_hours_fetch(uuid, uuid, text[], integer)
from public, anon, authenticated;
grant execute on function public.begin_place_hours_fetch(uuid, uuid, text[], integer) to service_role;

comment on function public.begin_place_hours_fetch(uuid, uuid, text[], integer) is
  'Checks the caller can see a restaurant bowl, then reserves one Google hours request per place it still holds, within the month.';

alter table public.bowl_draw_events
  add column return_until timestamptz;

comment on column public.bowl_draw_events.return_until is
  'When set, a restaurant draw may be returned until this time rather than for two hours. Written only by set_bowl_draw_return_window.';

-- Sets the return deadline of the draw that took p_bowl_movie_id out of a
-- restaurant bowl. Only the person who drew may set it, only once, only while
-- the ordinary two-hour window is still open, and never past seven days from
-- the draw, which is as far ahead as the Open filter can pick a day. Answers
-- the deadline now in force, or null when nothing changed.
create function public.set_bowl_draw_return_window(
  p_bowl_movie_id uuid,
  p_until timestamptz
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_draw_event public.bowl_draw_events%rowtype;
  v_until timestamptz;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to plan a draw.'
      using errcode = '42501';
  end if;

  select e.*
  into v_draw_event
  from public.bowl_draw_events e
  join public.bowls b on b.id = e.bowl_id
  where e.source_bowl_movie_id = p_bowl_movie_id
    and e.drawn_by = auth.uid()
    and e.returned_at is null
    and e.removed_at is null
    and b.kind = 'restaurants'
  for update of e;

  if not found
    or p_until is null
    or v_draw_event.return_until is not null
    or now() > v_draw_event.drawn_at + interval '2 hours' then
    return null;
  end if;

  v_until := least(p_until, v_draw_event.drawn_at + interval '7 days');
  if v_until <= v_draw_event.drawn_at + interval '2 hours' then
    return null;
  end if;

  update public.bowl_draw_events
  set return_until = v_until
  where id = v_draw_event.id;

  return v_until;
end;
$$;

revoke all on function public.set_bowl_draw_return_window(uuid, timestamptz) from public, anon;
grant execute on function public.set_bowl_draw_return_window(uuid, timestamptz) to authenticated;

comment on function public.set_bowl_draw_return_window(uuid, timestamptz) is
  'Lets the person who just drew a restaurant keep the draw returnable until the end of the day it was drawn for.';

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
