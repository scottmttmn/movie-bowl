begin;

-- One-night mix: friends who do not share the bowl bring their own movies to
-- tonight's draw. A friend scans the bowl's code, chooses which of their bowls
-- come along, and their own slips (never anyone else's, never their notes) are
-- copied into this bowl for as long as they are here. Everything that reads a
-- bowl -- filters, streaming priority, the methods, rotation, the reveal, the
-- television -- then works on them unchanged, because they are slips of this
-- bowl. See output/designs/one-night-mix.md.
--
-- They stay 30 minutes after they join or after the last draw, whichever is
-- later. Nothing runs on a clock: the next read of the bowl's mix clears what
-- has lapsed, and the draw refuses a lapsed copy in the meantime.
--
-- The draw is this bowl's. The friends who were in the room get it in their
-- Watch History, and where two or more people from the friend's own bowl were
-- there, it counts as that bowl's draw too.

alter table public.bowl_movies
  add column mix_guest_id uuid references public.profiles(id) on delete cascade,
  add column mix_source_movie_ids uuid[];

comment on column public.bowl_movies.mix_guest_id is
  'One-night mix: the friend this slip is visiting with. Undrawn copies go when they do.';
comment on column public.bowl_movies.mix_source_movie_ids is
  'One-night mix: the friend''s own slips of this title, in the bowls they brought.';

-- Only join_bowl_mix says a slip is a friend's copy. Through the table API a
-- member could otherwise name a visiting friend and their slips, and a draw
-- of that forged copy would settle into the friend's own bowl.
create function public._guard_bowl_movie_mix_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('anon', 'authenticated') and (
    (tg_op = 'INSERT' and (new.mix_guest_id is not null or new.mix_source_movie_ids is not null))
    or (tg_op = 'UPDATE' and (
      new.mix_guest_id is distinct from old.mix_guest_id
      or new.mix_source_movie_ids is distinct from old.mix_source_movie_ids
    ))
  ) then
    raise exception 'Only a friend bringing their movies can mark a visiting slip.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger bowl_movies_guard_mix_columns
  before insert or update of mix_guest_id, mix_source_movie_ids on public.bowl_movies
  for each row execute function public._guard_bowl_movie_mix_columns();

revoke all on function public._guard_bowl_movie_mix_columns() from public, anon, authenticated;

create index bowl_movies_mix_guest_idx
  on public.bowl_movies (bowl_id, mix_guest_id)
  where mix_guest_id is not null;

alter table public.bowl_draw_events
  add column mix_parent_event_id uuid references public.bowl_draw_events(id) on delete set null;

comment on column public.bowl_draw_events.mix_parent_event_id is
  'One-night mix: the draw in the host bowl that this draw of the friend''s own bowl came from.';

create index bowl_draw_events_mix_parent_idx
  on public.bowl_draw_events (mix_parent_event_id)
  where mix_parent_event_id is not null;

-- The code a bowl shows, one at a time, good for half an hour.
create table public.bowl_mix_links (
  bowl_id uuid primary key references public.bowls(id) on delete cascade,
  token text not null unique,
  created_by uuid not null references public.profiles(id) on delete cascade,
  expires_at timestamptz not null
);

-- Who is visiting tonight, with which of their bowls.
create table public.bowl_mix_guests (
  bowl_id uuid not null references public.bowls(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  source_bowl_ids uuid[] not null,
  -- The code they came through, so their page still opens after it lapses.
  joined_token text,
  joined_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (bowl_id, user_id)
);

-- Both are sealed: only the functions below read or write them.
alter table public.bowl_mix_links enable row level security;
alter table public.bowl_mix_guests enable row level security;
revoke all on table public.bowl_mix_links from public, anon, authenticated, service_role;
revoke all on table public.bowl_mix_guests from public, anon, authenticated, service_role;

-- Clears friends whose evening is over, with the copies they did not get to
-- watch. Drawn copies stay: they are the bowl's history now.
create function public._purge_bowl_mix(p_bowl_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_removed integer;
begin
  delete from public.bowl_movies copy
  where copy.bowl_id = p_bowl_id
    and copy.mix_guest_id is not null
    and copy.drawn_at is null
    and not exists (
      select 1
      from public.bowl_mix_guests guest
      where guest.bowl_id = p_bowl_id
        and guest.user_id = copy.mix_guest_id
        and guest.expires_at > now()
    );
  get diagnostics v_removed = row_count;

  delete from public.bowl_mix_guests guest
  where guest.bowl_id = p_bowl_id
    and guest.expires_at <= now();

  return v_removed;
end;
$$;

-- The bowl's code, for whoever may draw in it. A code with a few minutes
-- left is reused, so a sheet opened twice shows the same square.
create function public.get_bowl_mix_link(p_bowl_id uuid)
returns table (token text, expires_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.bowl_mix_links%rowtype;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to bring friends in.'
      using errcode = '42501';
  end if;

  if not public.can_draw_from_bowl(p_bowl_id) then
    raise exception 'You do not have permission to draw in this bowl.'
      using errcode = '42501';
  end if;

  if not exists (select 1 from public.bowls b where b.id = p_bowl_id and b.kind = 'movies') then
    raise exception 'Only movie bowls take friends'' movies.'
      using errcode = 'P0001';
  end if;

  select * into v_link
  from public.bowl_mix_links link
  where link.bowl_id = p_bowl_id
    and link.expires_at > now() + interval '5 minutes';

  if not found then
    insert into public.bowl_mix_links (bowl_id, token, created_by, expires_at)
    values (
      p_bowl_id,
      pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''),
      auth.uid(),
      now() + interval '30 minutes'
    )
    on conflict (bowl_id) do update
      set token = excluded.token,
          created_by = excluded.created_by,
          expires_at = excluded.expires_at
    returning * into v_link;
  end if;

  return query select v_link.token, v_link.expires_at;
end;
$$;

-- What the friend's phone shows after the scan: whose bowl, and whether they
-- are already in it one way or the other.
create function public.get_bowl_mix_invite(p_token text)
returns table (
  bowl_id uuid,
  bowl_name text,
  bowl_emoji text,
  host_name text,
  is_member boolean,
  joined_bowl_ids uuid[]
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bowl_id uuid;
  v_host_id uuid;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to bring your movies.'
      using errcode = '42501';
  end if;

  select link.bowl_id, link.created_by into v_bowl_id, v_host_id
  from public.bowl_mix_links link
  where link.token = p_token
    and link.expires_at > now();

  -- A friend still visiting can open the page they came through after its
  -- code lapses, to see their movies are in and take them back. Joining
  -- through it is still refused.
  if v_bowl_id is null then
    select guest.bowl_id, b.owner_id into v_bowl_id, v_host_id
    from public.bowl_mix_guests guest
    join public.bowls b on b.id = guest.bowl_id
    where guest.joined_token = p_token
      and guest.user_id = auth.uid()
      and guest.expires_at > now();
  end if;

  if v_bowl_id is null then
    raise exception 'This code has expired. Ask for a new one.'
      using errcode = 'P0001';
  end if;

  return query
  select
    b.id,
    b.name,
    b.emoji,
    host.display_name,
    (b.owner_id = auth.uid() or exists (
      select 1 from public.bowl_members m where m.bowl_id = b.id and m.user_id = auth.uid()
    )),
    (
      select guest.source_bowl_ids
      from public.bowl_mix_guests guest
      where guest.bowl_id = b.id
        and guest.user_id = auth.uid()
        and guest.expires_at > now()
    )
  from public.bowls b
  left join public.profiles host on host.id = v_host_id
  where b.id = v_bowl_id;
end;
$$;

-- The friend brings their movies: every undrawn slip they added themselves in
-- the bowls they chose, one per title, leaving out titles the bowl already
-- holds. Joining again replaces what they brought. Answers how many came.
create function public.join_bowl_mix(p_token text, p_source_bowl_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.bowl_mix_links%rowtype;
  v_bowl_id uuid;
  v_name text;
  v_count integer;
  v_room integer;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to bring your movies.'
      using errcode = '42501';
  end if;

  select * into v_link
  from public.bowl_mix_links link
  where link.token = p_token
    and link.expires_at > now();

  if not found then
    raise exception 'This code has expired. Ask for a new one.'
      using errcode = 'P0001';
  end if;

  v_bowl_id := v_link.bowl_id;

  -- One bowl's drawer at a time, so two friends scanning together cannot
  -- both bring the same title.
  perform 1 from public.bowls b where b.id = v_bowl_id for update;

  if public.is_bowl_owner(v_bowl_id) or public.is_bowl_member(v_bowl_id) then
    raise exception 'You''re already in this bowl.'
      using errcode = 'P0001';
  end if;

  if p_source_bowl_ids is null or cardinality(p_source_bowl_ids) = 0 then
    raise exception 'Choose at least one of your bowls.'
      using errcode = '22023';
  end if;

  -- Only movie bowls the friend belongs to, never the one they are visiting.
  if exists (
    select 1
    from unnest(p_source_bowl_ids) as source(id)
    where source.id = v_bowl_id
      or not exists (
        select 1
        from public.bowls b
        where b.id = source.id
          and b.kind = 'movies'
          and (b.owner_id = auth.uid() or exists (
            select 1 from public.bowl_members m where m.bowl_id = b.id and m.user_id = auth.uid()
          ))
      )
  ) then
    raise exception 'You can only bring your own movie bowls.'
      using errcode = '42501';
  end if;

  perform public._purge_bowl_mix(v_bowl_id);

  delete from public.bowl_movies copy
  where copy.bowl_id = v_bowl_id
    and copy.mix_guest_id = auth.uid()
    and copy.drawn_at is null;

  select nullif(btrim(p.display_name), '') into v_name
  from public.profiles p
  where p.id = auth.uid();

  -- The draw functions take at most 500 candidates, so the night's bowl must
  -- stay within that with everyone's movies in it: a friend brings up to 300,
  -- and fewer when the bowl is already nearly full.
  select greatest(0, least(300, 500 - count(*)))::integer
  into v_room
  from public.bowl_movies here
  where here.bowl_id = v_bowl_id
    and here.drawn_at is null;

  insert into public.bowl_movies (
    bowl_id, added_by, added_by_name, tmdb_id, title, poster_path, release_date,
    runtime, genres, overview, snapshot_at, mix_guest_id, mix_source_movie_ids
  )
  select
    v_bowl_id, auth.uid(), v_name, title.tmdb_id, title.title, title.poster_path,
    title.release_date, title.runtime, title.genres, title.overview,
    title.snapshot_at, auth.uid(), title.source_ids
  from (
    select
      own.*,
      array_agg(own.id) over (
        partition by own.title_key order by own.added_at
        rows between unbounded preceding and unbounded following
      ) as source_ids,
      row_number() over (partition by own.title_key order by own.added_at) as title_rank
    from (
      select
        m.*,
        -- A custom title has no TMDB id to match on, so its name stands in.
        case when m.tmdb_id > 0 then m.tmdb_id::text else 'title:' || lower(btrim(m.title)) end as title_key
      from public.bowl_movies m
      where m.bowl_id = any (p_source_bowl_ids)
        and m.added_by = auth.uid()
        and m.drawn_at is null
        and m.starter_pack is null
        and m.mix_guest_id is null
    ) own
  ) title
  where title.title_rank = 1
    and not exists (
    select 1
    from public.bowl_movies here
    where here.bowl_id = v_bowl_id
      and here.drawn_at is null
      and (
        (title.tmdb_id > 0 and here.tmdb_id = title.tmdb_id)
        or (title.tmdb_id <= 0 and here.tmdb_id <= 0 and lower(btrim(here.title)) = lower(btrim(title.title)))
      )
  )
  order by title.added_at
  limit v_room;
  get diagnostics v_count = row_count;

  insert into public.bowl_mix_guests (bowl_id, user_id, source_bowl_ids, joined_token, expires_at)
  values (v_bowl_id, auth.uid(), p_source_bowl_ids, p_token, now() + interval '30 minutes')
  on conflict (bowl_id, user_id) do update
    set source_bowl_ids = excluded.source_bowl_ids,
        joined_token = excluded.joined_token,
        joined_at = now(),
        expires_at = greatest(public.bowl_mix_guests.expires_at, excluded.expires_at);

  return v_count;
end;
$$;

-- The friend takes their movies back.
create function public.leave_bowl_mix(p_bowl_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_removed integer;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to take your movies back.'
      using errcode = '42501';
  end if;

  delete from public.bowl_movies copy
  where copy.bowl_id = p_bowl_id
    and copy.mix_guest_id = auth.uid()
    and copy.drawn_at is null;
  get diagnostics v_removed = row_count;

  delete from public.bowl_mix_guests guest
  where guest.bowl_id = p_bowl_id
    and guest.user_id = auth.uid();

  return v_removed;
end;
$$;

-- Tonight's friends, for the bowl's own people. Clears any whose evening is
-- over first, so what it answers is what the bowl holds.
create function public.get_bowl_mix(p_bowl_id uuid)
returns table (
  user_id uuid,
  display_name text,
  expires_at timestamptz,
  movie_count integer,
  joined_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null
    or not (public.is_bowl_owner(p_bowl_id) or public.is_bowl_member(p_bowl_id)) then
    raise exception 'You do not have access to this bowl.'
      using errcode = '42501';
  end if;

  perform public._purge_bowl_mix(p_bowl_id);

  return query
  select
    guest.user_id,
    p.display_name,
    guest.expires_at,
    (
      select count(*)::integer
      from public.bowl_movies copy
      where copy.bowl_id = p_bowl_id
        and copy.mix_guest_id = guest.user_id
        and copy.drawn_at is null
    ),
    -- Moves whenever the friend brings movies again, so a host can tell new
    -- copies from old ones even when the count is the same.
    guest.joined_at
  from public.bowl_mix_guests guest
  left join public.profiles p on p.id = guest.user_id
  where guest.bowl_id = p_bowl_id
  order by guest.joined_at;
end;
$$;

-- Right after a draw, the person who drew settles the friends' part of it, as
-- leave_away_members_out_of_draw does for the members': the friends who were
-- here get it in their Watch History, everyone's evening runs 30 minutes past
-- this draw, and a friend's movie drawn with two or more people from its own
-- bowl here counts as that bowl's draw too. Like that call it leaves the draw
-- functions alone, so a failure leaves an ordinary draw. Safe to repeat.
-- Answers how many friends got the draw.
create function public.settle_bowl_mix_draw(p_bowl_movie_id uuid, p_away_user_ids uuid[])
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

  -- The friends visiting when the draw was made, less any marked away. The
  -- one who drew was in the room whatever the list says.
  select coalesce(array_agg(guest.user_id), '{}') into v_guests
  from public.bowl_mix_guests guest
  where guest.bowl_id = v_event.bowl_id
    and guest.expires_at > v_event.drawn_at
    -- Only friends already here when it was drawn, never one who came after.
    and guest.joined_at <= v_event.drawn_at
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
        from public.bowl_mix_guests guest
        where guest.bowl_id = v_event.bowl_id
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
  v_child public.bowl_draw_events%rowtype;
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

  -- A friend's bowl shares a mix draw made in another bowl. Everyone's
  -- history hangs off that draw, so it is put back there, which undoes this
  -- one too; putting back only this half would leave the rest standing.
  if v_draw_event.mix_parent_event_id is not null then
    raise exception 'Put this one back from the bowl it was drawn in.'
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

  -- A friend's movie was only visiting: putting it back takes it off the
  -- night, never into this bowl, and their own copy never left their bowls.
  if exists (
    select 1
    from public.bowl_movies copy
    where copy.id = v_draw_event.source_bowl_movie_id
      and copy.mix_guest_id is not null
  ) then
    v_restores_slip := false;
  end if;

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

  -- Where the draw also counted in the friend's own bowl, it goes back there
  -- too, the way any return does: a fresh slip from the draw's snapshot.
  for v_child in
    select *
    from public.bowl_draw_events child
    where child.mix_parent_event_id = v_draw_event.id
      and child.returned_at is null
      and child.removed_at is null
    for update
  loop
    -- Locked as an ordinary return locks its bowl, so the count holds.
    perform 1 from public.bowls b where b.id = v_child.bowl_id for update;

    -- A friend's bowl deleted since, or filled to the draw's 500 since, has
    -- no room to take it back; the undo still goes through everywhere else.
    if v_child.bowl_id is not null
      and (
        select count(*)
        from public.bowl_movies here
        where here.bowl_id = v_child.bowl_id
          and here.drawn_at is null
      ) < 500 then
    begin
      insert into public.bowl_movies (
        bowl_id, added_by, tmdb_id, title, poster_path, release_date, runtime,
        genres, overview, snapshot_at, added_by_name, note, cuisine, link
      )
      values (
        v_child.bowl_id, v_child.added_by, v_child.tmdb_id, v_child.title,
        v_child.poster_path, v_child.release_date, v_child.runtime, v_child.genres,
        v_child.overview, coalesce(v_child.snapshot_at, v_returned_at),
        v_child.added_by_name, v_child.note, v_child.cuisine, v_child.link
      );
    exception
      -- Someone there added it again since: it is already back.
      when unique_violation then null;
    end;
    end if;

    update public.bowl_draw_events
    set returned_at = v_returned_at,
        returned_by = auth.uid()
    where id = v_child.id;
  end loop;

  -- Every return that reaches here is inside the window, so it is an undo and
  -- the personal rows this draw generated go with it.
  delete from public.user_watch_events
  where source_draw_event_id = v_draw_event.id
    and source_kind = 'bowl_draw';

  return v_new_bowl_movie_id;
end;
$$;


revoke all on function public._purge_bowl_mix(uuid) from public, anon, authenticated;
revoke all on function public.get_bowl_mix_link(uuid) from public, anon;
revoke all on function public.get_bowl_mix_invite(text) from public, anon;
revoke all on function public.join_bowl_mix(text, uuid[]) from public, anon;
revoke all on function public.leave_bowl_mix(uuid) from public, anon;
revoke all on function public.get_bowl_mix(uuid) from public, anon;
revoke all on function public.settle_bowl_mix_draw(uuid, uuid[]) from public, anon;

grant execute on function public.get_bowl_mix_link(uuid) to authenticated;
grant execute on function public.get_bowl_mix_invite(text) to authenticated;
grant execute on function public.join_bowl_mix(text, uuid[]) to authenticated;
grant execute on function public.leave_bowl_mix(uuid) to authenticated;
grant execute on function public.get_bowl_mix(uuid) to authenticated;
grant execute on function public.settle_bowl_mix_draw(uuid, uuid[]) to authenticated;

comment on function public.get_bowl_mix_link(uuid) is
  'The code a bowl shows so a friend can bring their movies tonight.';
comment on function public.join_bowl_mix(text, uuid[]) is
  'A friend brings their own undrawn movies from the bowls they choose, for the evening.';
comment on function public.settle_bowl_mix_draw(uuid, uuid[]) is
  'After a draw: friends here get it in their history, and their own bowl when two or more of its people were here.';

commit;
