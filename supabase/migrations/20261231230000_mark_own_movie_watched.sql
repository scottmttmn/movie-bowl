-- "I watched it": one of your own slips, watched without a draw
-- (output/designs/mark-watched.md). The slip leaves the bowl either way.
--
-- Just you: a private history entry and nothing on the bowl, the shape a draw
-- for yourself already has, with the slip kept in solo_draw_removed_copies so
-- undo_solo_draw can put it back.
--
-- With others: the bowl watched it, so it is recorded where the bowl's watched
-- movies are, as a draw event plus a history row for each person named -- not
-- every member, only those who watched. No draw happened, so the event is
-- marked, and a marked event never counts as anyone's turn in rotation.
begin;

alter table public.bowl_draw_events
  add column marked_watched boolean not null default false;
alter table public.user_watch_events
  add column marked_watched boolean not null default false;

-- A pack title you claimed goes back to the pack when you delete it later, so
-- a copy taken out and put back has to remember the claim.
alter table public.solo_draw_removed_copies
  add column claimed_from_starter_pack text,
  add column claimed_from_starter_pack_name text;

comment on column public.bowl_draw_events.marked_watched is
  'Recorded by "I watched it" rather than drawn: shown as watched, never a rotation turn.';
comment on column public.user_watch_events.marked_watched is
  'Recorded by "I watched it" rather than by a draw.';

create function public.mark_own_bowl_movie_watched(
  p_bowl_movie_id uuid,
  p_watched_on date,
  p_with_user_ids uuid[],
  p_rating smallint,
  p_watched_timezone text,
  p_request_id uuid
)
returns public.user_watch_events
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_movie public.bowl_movies%rowtype;
  v_event public.user_watch_events%rowtype;
  v_bowl_id uuid;
  v_bowl_name text;
  v_bowl_kind text;
  v_timezone text := coalesce(nullif(btrim(p_watched_timezone), ''), 'UTC');
  v_today date;
  v_watched_on date;
  v_drawn_at timestamptz;
  v_draw_event_id uuid;
  v_with uuid[];
begin
  if v_me is null then
    raise exception 'You must be signed in to mark a movie watched.'
      using errcode = '42501';
  end if;

  if p_request_id is null then
    raise exception 'A request id is required.'
      using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_timezone_names zone where zone.name = v_timezone
  ) then
    raise exception 'The watched timezone is not recognized.'
      using errcode = '22023';
  end if;

  v_today := (now() at time zone v_timezone)::date;
  v_watched_on := coalesce(p_watched_on, v_today);
  if v_watched_on > v_today then
    raise exception 'Choose a day that has already happened.'
      using errcode = 'P0001';
  end if;

  select array_agg(distinct person.id) into v_with
  from unnest(coalesce(p_with_user_ids, '{}')) as person(id)
  where person.id is not null and person.id <> v_me;

  -- Locks the bowl before the slip, as a draw and a removal do, so the slip
  -- cannot be drawn and marked at once. A bowl it is not in, or that the
  -- caller has left, reads the same as a slip that has gone.
  select movie.bowl_id into v_bowl_id
  from public.bowl_movies movie
  where movie.id = p_bowl_movie_id;

  select bowl.name, bowl.kind into v_bowl_name, v_bowl_kind
  from public.bowls bowl
  where bowl.id = v_bowl_id
  for update;

  -- A retry of an answer that never arrived gets the entry it already made.
  select * into v_event
  from public.user_watch_events entry
  where entry.user_id = v_me
    and entry.marked_watched
    and (
      entry.request_id = p_request_id
      or entry.source_draw_event_id = (
        select event.id
        from public.bowl_draw_events event
        where event.source_bowl_movie_id = p_bowl_movie_id
          and event.marked_watched
          and event.drawn_by = v_me
          and event.returned_at is null
      )
    );
  if found then
    return v_event;
  end if;

  select * into v_movie
  from public.bowl_movies movie
  where movie.id = p_bowl_movie_id
    and movie.added_by = v_me
    -- A copy brought along for one night is not in this bowl to take out.
    and movie.mix_guest_id is null
    and movie.drawn_at is null
  for update;

  if not found
    or v_bowl_kind is distinct from 'movies'
    or not (public.is_bowl_owner(v_bowl_id) or public.is_bowl_member(v_bowl_id))
  then
    raise exception 'This movie is no longer available to mark as watched.'
      using errcode = 'P0001';
  end if;

  if v_with is null then
    insert into public.user_watch_events (
      user_id, source_kind, source_bowl_id, request_id, marked_watched,
      bowl_name, tmdb_id, title, poster_path, release_date, runtime, genres,
      overview, watched_on, note
    )
    values (
      v_me, 'solo_draw', v_movie.bowl_id, p_request_id, true,
      v_bowl_name, v_movie.tmdb_id, v_movie.title, v_movie.poster_path,
      v_movie.release_date, v_movie.runtime, coalesce(v_movie.genres, '{}'),
      v_movie.overview, v_watched_on, v_movie.note
    )
    returning * into v_event;

    insert into public.solo_draw_removed_copies (
      watch_event_id, bowl_movie_id, user_id, bowl_id, bowl_name, tmdb_id,
      title, poster_path, release_date, runtime, genres, overview, note,
      is_pinned, added_at, snapshot_at,
      claimed_from_starter_pack, claimed_from_starter_pack_name
    )
    values (
      v_event.id, v_movie.id, v_me, v_movie.bowl_id, v_bowl_name, v_movie.tmdb_id,
      v_movie.title, v_movie.poster_path, v_movie.release_date, v_movie.runtime,
      coalesce(v_movie.genres, '{}'), v_movie.overview, v_movie.note,
      v_movie.is_pinned, v_movie.added_at, v_movie.snapshot_at,
      v_movie.claimed_from_starter_pack, v_movie.claimed_from_starter_pack_name
    );

    delete from public.bowl_movies where id = v_movie.id;
  else
    if exists (
      select 1
      from unnest(v_with) as person(id)
      where not exists (
        select 1 from public.bowls bowl
        where bowl.id = v_movie.bowl_id and bowl.owner_id = person.id
      )
      and not exists (
        select 1 from public.bowl_members member
        where member.bowl_id = v_movie.bowl_id and member.user_id = person.id
      )
    ) then
      raise exception 'Someone you chose is no longer in this bowl.'
        using errcode = 'P0001';
    end if;

    -- The watched list is dated and ordered by drawn_at. An earlier day has no
    -- time of its own, so it takes noon where it was watched, which reads as
    -- that day in any nearby zone.
    v_drawn_at := case
      when v_watched_on = v_today then now()
      else (v_watched_on + time '12:00') at time zone v_timezone
    end;

    -- The favorite is left on the slip, where nothing reads it once drawn, so
    -- undo puts it back too.
    update public.bowl_movies
    set drawn_at = v_drawn_at,
        drawn_by = v_me
    where id = v_movie.id;

    insert into public.bowl_draw_events (
      bowl_id, source_bowl_movie_id, bowl_name, added_by, added_by_name,
      drawn_by, tmdb_id, title, poster_path, release_date, runtime, genres,
      overview, snapshot_at, drawn_at, note, marked_watched
    )
    values (
      v_movie.bowl_id, v_movie.id, v_bowl_name, v_movie.added_by,
      v_movie.added_by_name, v_me, v_movie.tmdb_id, v_movie.title,
      v_movie.poster_path, v_movie.release_date, v_movie.runtime,
      coalesce(v_movie.genres, '{}'), v_movie.overview, v_movie.snapshot_at,
      v_drawn_at, v_movie.note, true
    )
    returning id into v_draw_event_id;

    insert into public.user_watch_events (
      user_id, source_draw_event_id, source_kind, marked_watched, bowl_name,
      tmdb_id, title, poster_path, release_date, runtime, genres, overview,
      watched_on, note
    )
    select
      person.id, v_draw_event_id, 'bowl_draw', true, v_bowl_name,
      v_movie.tmdb_id, v_movie.title, v_movie.poster_path,
      v_movie.release_date, v_movie.runtime, coalesce(v_movie.genres, '{}'),
      v_movie.overview, v_watched_on, v_movie.note
    from unnest(array_append(v_with, v_me)) as person(id);

    select * into v_event
    from public.user_watch_events entry
    where entry.source_draw_event_id = v_draw_event_id
      and entry.user_id = v_me;
  end if;

  if p_rating is not null then
    perform public.set_my_movie_rating(v_event.id, p_rating);
  end if;

  return v_event;
end;
$$;

-- Takes a mark back within two hours, by whoever made it. Counted from when it
-- was made, never from the day it says it was watched: return_bowl_draw_to_bowl
-- counts from drawn_at and would refuse a movie marked for last week at once.
-- Nothing was drawn, so there is no draw to keep and the event goes too.
create function public.undo_own_bowl_movie_watched(p_watch_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entry public.user_watch_events%rowtype;
  v_event public.bowl_draw_events%rowtype;
  v_movie public.bowl_movies%rowtype;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to undo this.'
      using errcode = '42501';
  end if;

  select * into v_entry
  from public.user_watch_events entry
  where entry.id = p_watch_event_id
    and entry.user_id = auth.uid()
    and entry.marked_watched;

  if not found then
    raise exception 'This is no longer available to undo.'
      using errcode = 'P0001';
  end if;

  if v_entry.source_kind = 'solo_draw' then
    return public.undo_solo_draw(v_entry.id);
  end if;

  -- The bowl first, as everywhere else that moves a slip.
  perform 1
  from public.bowls bowl
  join public.bowl_draw_events event on event.bowl_id = bowl.id
  where event.id = v_entry.source_draw_event_id
  for update of bowl;

  select * into v_event
  from public.bowl_draw_events event
  where event.id = v_entry.source_draw_event_id
    and event.drawn_by = auth.uid()
    and event.marked_watched
    and event.returned_at is null
    and event.removed_at is null
  for update;

  if not found
    or v_event.bowl_id is null
    or not (public.is_bowl_owner(v_event.bowl_id) or public.is_bowl_member(v_event.bowl_id))
  then
    raise exception 'This is no longer available to undo.'
      using errcode = 'P0001';
  end if;

  if now() > v_event.created_at + interval '2 hours' then
    raise exception 'This can no longer be undone.'
      using errcode = 'P0001';
  end if;

  if (
    select count(*) from public.bowl_movies movie
    where movie.bowl_id = v_event.bowl_id and movie.drawn_at is null
  ) >= 500 then
    raise exception 'Bowl is at the undrawn movie limit (500).'
      using errcode = 'P0001';
  end if;

  select * into v_movie
  from public.bowl_movies movie
  where movie.id = v_event.source_bowl_movie_id
  for update;

  if not found then
    raise exception 'This is no longer available to undo.'
      using errcode = 'P0001';
  end if;

  begin
    update public.bowl_movies
    set drawn_at = null,
        drawn_by = null,
        -- One favorite each: it may have moved while this one was gone.
        is_pinned = v_movie.is_pinned and not exists (
          select 1 from public.bowl_movies other
          where other.bowl_id = v_movie.bowl_id
            and other.added_by = v_movie.added_by
            and other.is_pinned
            and other.drawn_at is null
        )
    where id = v_movie.id;
  exception
    when unique_violation then
      raise exception 'This movie is already in the bowl.'
        using errcode = 'P0001';
  end;

  delete from public.user_watch_events where source_draw_event_id = v_event.id;
  delete from public.bowl_draw_events where id = v_event.id;

  return jsonb_build_object('restored', 1, 'skipped', '[]'::jsonb);
end;
$$;

revoke all on function public.mark_own_bowl_movie_watched(uuid, date, uuid[], smallint, text, uuid)
from public, anon, authenticated;
revoke all on function public.undo_own_bowl_movie_watched(uuid)
from public, anon, authenticated;
grant execute on function public.mark_own_bowl_movie_watched(uuid, date, uuid[], smallint, text, uuid)
to authenticated;
grant execute on function public.undo_own_bowl_movie_watched(uuid)
to authenticated;

comment on function public.mark_own_bowl_movie_watched(uuid, date, uuid[], smallint, text, uuid) is
  'Takes the caller own undrawn movie out of its bowl as watched: private to them, or in the bowl watched list and the history of the members named.';
comment on function public.undo_own_bowl_movie_watched(uuid) is
  'Within two hours, puts back a movie the caller marked watched and removes the history that made.';

-- Drawing for yourself, unchanged except that the copies it takes out, and the
-- undo that puts them back, keep the pack claim. Undo here serves both.
create or replace function public.record_solo_draw(
  p_bowl_movie_id uuid,
  p_watched_timezone text,
  p_request_id uuid
)
returns public.user_watch_events
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.user_watch_events%rowtype;
  v_movie public.bowl_movies%rowtype;
  v_bowl_name text;
  v_watched_timezone text := coalesce(nullif(btrim(p_watched_timezone), ''), 'UTC');
  v_watched_on date;
  v_remove_copies boolean := false;
  v_copy record;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to draw a movie.'
      using errcode = '42501';
  end if;

  if p_request_id is null then
    raise exception 'A draw request id is required.'
      using errcode = 'P0001';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_timezone_names timezone_info
    where timezone_info.name = v_watched_timezone
  ) then
    raise exception 'The watched timezone is not recognized.'
      using errcode = '22023';
  end if;

  -- A retry of an answer the caller never saw must return the original draw.
  -- Pairing the request id with the movie it drew means a client reusing an id
  -- for a different movie is told so rather than silently handed the old pick.
  select *
  into v_event
  from public.user_watch_events
  where user_id = auth.uid()
    and request_id = p_request_id;

  if found then
    -- source_bowl_movie_id is a foreign key that nulls itself when the slip is
    -- gone, and with this setting on the draw itself is what deletes the slip.
    -- The snapshot is then the only record of which row this entry drew, so a
    -- retry is matched against it before the id is called a different movie.
    if v_event.source_bowl_movie_id is distinct from p_bowl_movie_id
      and not exists (
        select 1
        from public.solo_draw_removed_copies
        where watch_event_id = v_event.id
          and bowl_movie_id = p_bowl_movie_id
      )
    then
      raise exception 'This draw was already recorded for a different movie.'
        using errcode = 'P0001';
    end if;

    -- The retry returns here, before any removal, so a draw never removes a
    -- second set of copies for an entry that already exists.
    return v_event;
  end if;

  select *
  into v_movie
  from public.bowl_movies
  where id = p_bowl_movie_id
    and added_by = auth.uid()
    and added_by_name is null
    and added_via_link_id is null
    and drawn_at is null;

  -- Losing access to a bowl revokes drawing from it even while the caller still
  -- knows a row uuid they created, and the generic message keeps a stale id
  -- indistinguishable from somebody else's.
  if not found
    or not (
      public.is_bowl_owner(v_movie.bowl_id)
      or public.is_bowl_member(v_movie.bowl_id)
    )
  then
    raise exception 'This movie is no longer available to draw.'
      using errcode = 'P0001';
  end if;

  select name
  into v_bowl_name
  from public.bowls
  where id = v_movie.bowl_id;

  if v_bowl_name is null then
    raise exception 'This movie is no longer available to draw.'
      using errcode = 'P0001';
  end if;

  v_watched_on := (now() at time zone v_watched_timezone)::date;

  begin
    insert into public.user_watch_events (
      user_id,
      source_kind,
      source_bowl_movie_id,
      source_bowl_id,
      request_id,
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
    values (
      auth.uid(),
      'solo_draw',
      v_movie.id,
      v_movie.bowl_id,
      p_request_id,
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
    )
    returning * into v_event;
  exception
    when unique_violation then
      -- Two retries in flight at once: the loser reports the winner's draw.
      select *
      into v_event
      from public.user_watch_events
      where user_id = auth.uid()
        and request_id = p_request_id;

      if not found then
        raise;
      end if;

      return v_event;
  end;

  select coalesce(remove_from_bowls_on_solo_draw, false)
  into v_remove_copies
  from public.profiles
  where id = auth.uid();

  if coalesce(v_remove_copies, false) then
    -- Every accessible own undrawn copy, not only the ones in the draw's scope:
    -- once you have watched it, you have watched it everywhere. Custom titles
    -- carry a negative synthetic id unique to their row, so they match by the
    -- drawn row itself rather than by title.
    for v_copy in
      select movie.*, bowl.name as bowl_name
      from public.bowl_movies movie
      join public.bowls bowl on bowl.id = movie.bowl_id
      where movie.added_by = auth.uid()
        and movie.added_by_name is null
        and movie.added_via_link_id is null
        and movie.drawn_at is null
        and (
          movie.id = v_movie.id
          or (v_movie.tmdb_id > 0 and movie.tmdb_id = v_movie.tmdb_id)
        )
        and (
          public.is_bowl_owner(movie.bowl_id)
          or public.is_bowl_member(movie.bowl_id)
        )
      for update of movie
    loop
      insert into public.solo_draw_removed_copies (
        watch_event_id,
        bowl_movie_id,
        user_id,
        bowl_id,
        bowl_name,
        tmdb_id,
        title,
        poster_path,
        release_date,
        runtime,
        genres,
        overview,
        note,
        is_pinned,
        added_at,
        snapshot_at,
        claimed_from_starter_pack,
        claimed_from_starter_pack_name
      )
      values (
        v_event.id,
        v_copy.id,
        auth.uid(),
        v_copy.bowl_id,
        v_copy.bowl_name,
        v_copy.tmdb_id,
        v_copy.title,
        v_copy.poster_path,
        v_copy.release_date,
        v_copy.runtime,
        coalesce(v_copy.genres, '{}'),
        v_copy.overview,
        v_copy.note,
        v_copy.is_pinned,
        v_copy.added_at,
        v_copy.snapshot_at,
        v_copy.claimed_from_starter_pack,
        v_copy.claimed_from_starter_pack_name
      );

      delete from public.bowl_movies where id = v_copy.id;
    end loop;
  end if;

  return v_event;
end;
$$;

create or replace function public.undo_solo_draw(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.user_watch_events%rowtype;
  v_copy public.solo_draw_removed_copies%rowtype;
  v_restored integer := 0;
  v_skipped jsonb := '[]'::jsonb;
  v_reason text;
  v_pinned boolean;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to undo a draw.'
      using errcode = '42501';
  end if;

  select *
  into v_event
  from public.user_watch_events
  where id = p_event_id
    and user_id = auth.uid()
    and source_kind = 'solo_draw'
  for update;

  if not found then
    raise exception 'This solo draw is no longer available to undo.'
      using errcode = 'P0001';
  end if;

  -- Measured from the commit time the server wrote, never from the editable
  -- watched date, and enforced here rather than trusted from the label.
  if now() - v_event.created_at > interval '2 hours' then
    raise exception 'This draw can no longer be undone.'
      using errcode = 'P0001';
  end if;

  for v_copy in
    select *
    from public.solo_draw_removed_copies
    where watch_event_id = v_event.id
    order by bowl_name, title
  loop
    v_reason := null;

    if v_copy.bowl_id is null
      or not exists (select 1 from public.bowls where id = v_copy.bowl_id)
    then
      v_reason := 'bowl_gone';
    elsif not (
      public.is_bowl_owner(v_copy.bowl_id)
      or public.is_bowl_member(v_copy.bowl_id)
    ) then
      v_reason := 'no_access';
    elsif exists (
      select 1
      from public.bowl_movies movie
      where movie.id = v_copy.bowl_movie_id
    ) or exists (
      -- Anyone's copy, not only your own: bowl_active_tmdb_movies admits one
      -- active copy of a title per bowl whoever added it, so a title somebody
      -- else re-added while yours was gone is the place being taken. Custom
      -- titles hold a negative synthetic id that registry ignores, so for them
      -- only the row id above can collide.
      select 1
      from public.bowl_movies movie
      where movie.bowl_id = v_copy.bowl_id
        and movie.drawn_at is null
        and coalesce(v_copy.tmdb_id, 0) > 0
        and movie.tmdb_id = v_copy.tmdb_id
    ) then
      v_reason := 'already_added';
    end if;

    if v_reason is not null then
      v_skipped := v_skipped || jsonb_build_object(
        'bowl_name', v_copy.bowl_name,
        'title', v_copy.title,
        'reason', v_reason
      );
      continue;
    end if;

    -- The pin is part of "as it was", but a contributor may hold only one pin
    -- per bowl and the pin may have moved while the copy was gone. The copy
    -- still goes back; only its pin is dropped, because refusing the whole
    -- restore over it would lose more than it protects.
    v_pinned := v_copy.is_pinned;
    if v_pinned and exists (
      select 1
      from public.bowl_movies movie
      where movie.bowl_id = v_copy.bowl_id
        and movie.added_by = auth.uid()
        and movie.is_pinned
        and movie.drawn_at is null
    ) then
      v_pinned := false;
    end if;

    insert into public.bowl_movies (
      id,
      bowl_id,
      added_by,
      tmdb_id,
      title,
      poster_path,
      release_date,
      runtime,
      genres,
      overview,
      note,
      is_pinned,
      added_at,
      snapshot_at,
      claimed_from_starter_pack,
      claimed_from_starter_pack_name
    )
    values (
      v_copy.bowl_movie_id,
      v_copy.bowl_id,
      auth.uid(),
      v_copy.tmdb_id,
      v_copy.title,
      v_copy.poster_path,
      v_copy.release_date,
      v_copy.runtime,
      coalesce(v_copy.genres, '{}'),
      v_copy.overview,
      v_copy.note,
      v_pinned,
      v_copy.added_at,
      v_copy.snapshot_at,
      v_copy.claimed_from_starter_pack,
      v_copy.claimed_from_starter_pack_name
    );

    v_restored := v_restored + 1;
  end loop;

  -- Undo still deletes the entry, whatever could not go back. The snapshot rows
  -- cascade with it.
  delete from public.user_watch_events
  where id = v_event.id
    and user_id = auth.uid();

  return jsonb_build_object(
    'restored', v_restored,
    'skipped', v_skipped
  );
end;
$$;

-- Rotation, unchanged except that a marked event is nobody's turn. The draw and
-- the readout rank the same way, so both skip it.
create or replace function public.draw_bowl_movie_by_rotation(
  p_bowl_id uuid,
  p_candidate_movie_ids uuid[],
  p_watched_timezone text
)
returns table (
  bowl_movie_id uuid,
  draw_event_id uuid,
  drawn_at timestamptz,
  turn_bucket_key text,
  rotation_queue jsonb
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_draw_method text;
  v_turn_bucket_key text;
  v_rotation_queue jsonb;
  v_selected_movie_id uuid;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to draw from a bowl.'
      using errcode = '42501';
  end if;

  if coalesce(cardinality(p_candidate_movie_ids), 0) = 0 then
    raise exception 'No eligible movies are available for this rotation draw.'
      using errcode = 'P0001';
  end if;

  if cardinality(p_candidate_movie_ids) > 500 then
    raise exception 'Too many candidate movies were supplied.'
      using errcode = 'P0001';
  end if;

  select bowl.draw_method
  into v_draw_method
  from public.bowls bowl
  where bowl.id = p_bowl_id
  for update;

  if not found then
    raise exception 'This bowl is no longer available.'
      using errcode = 'P0001';
  end if;

  if not public.can_draw_from_bowl(p_bowl_id) then
    raise exception 'You do not have permission to draw in this bowl.'
      using errcode = '42501';
  end if;

  if v_draw_method <> 'rotation' then
    raise exception 'This bowl is not using rotation.'
      using errcode = 'P0001';
  end if;

  with candidate_buckets as (
    select distinct public._bowl_contributor_bucket_key(
      movie.added_by, movie.added_by_name, movie.starter_pack
    ) as bucket_key
    from public.bowl_movies movie
    where movie.bowl_id = p_bowl_id
      and movie.drawn_at is null
      and movie.starter_pack is null
      and movie.id = any(p_candidate_movie_ids)
  ),
  -- A draw's turn is the one it recorded, else its slip's contributor. A pack
  -- draw that recorded no turn spent nobody's, and counts for no one.
  history_by_bucket as (
    select
      coalesce(
        event.turn_bucket_key,
        public._bowl_contributor_bucket_key(
          event.added_by, event.added_by_name, event.starter_pack
        )
      ) as bucket_key,
      max(event.drawn_at) as last_drawn_at
    from public.bowl_draw_events event
    where event.bowl_id = p_bowl_id
      and not event.marked_watched
      and (event.turn_bucket_key is not null or event.starter_pack is null)
    group by 1
  ),
  -- One ranking, so the turn and the queue cannot disagree about a tie.
  ranked as (
    select
      candidate.bucket_key,
      history.last_drawn_at,
      row_number() over (order by history.last_drawn_at asc nulls first, random()) as queue_position
    from candidate_buckets candidate
    left join history_by_bucket history using (bucket_key)
  )
  select
    (array_agg(ranked.bucket_key order by ranked.queue_position))[1],
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'bucket_key', ranked.bucket_key,
          'never_drawn', ranked.last_drawn_at is null
        )
        order by ranked.queue_position
      ),
      '[]'::jsonb
    )
  into v_turn_bucket_key, v_rotation_queue
  from ranked;

  select movie.id
  into v_selected_movie_id
  from public.bowl_movies movie
  where movie.bowl_id = p_bowl_id
    and movie.drawn_at is null
    and movie.id = any(p_candidate_movie_ids)
    and (
      movie.starter_pack is not null
      or public._bowl_contributor_bucket_key(
        movie.added_by, movie.added_by_name, movie.starter_pack
      ) = v_turn_bucket_key
    )
  order by movie.is_pinned desc, random()
  limit 1;

  if v_selected_movie_id is null then
    raise exception 'The eligible rotation pool is stale. Please try again.'
      using errcode = 'P0001';
  end if;

  return query
  select
    v_selected_movie_id,
    recorded.draw_event_id,
    recorded.drawn_at,
    v_turn_bucket_key,
    v_rotation_queue
  from public._record_bowl_movie_draw(
    v_selected_movie_id,
    p_watched_timezone,
    v_turn_bucket_key
  ) recorded;
end;
$$;

create or replace function public.get_bowl_rotation_queue(
  p_bowl_id uuid,
  p_candidate_movie_ids uuid[]
)
returns table (
  bucket_key text,
  never_drawn boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to read a bowl.'
      using errcode = '42501';
  end if;

  if not (public.is_bowl_owner(p_bowl_id) or public.is_bowl_member(p_bowl_id)) then
    raise exception 'You do not have access to this bowl.'
      using errcode = '42501';
  end if;

  if cardinality(p_candidate_movie_ids) > 500 then
    raise exception 'Too many candidate movies were supplied.'
      using errcode = 'P0001';
  end if;

  return query
  with candidate_buckets as (
    select distinct public._bowl_contributor_bucket_key(
      movie.added_by, movie.added_by_name, movie.starter_pack
    ) as bucket_key
    from public.bowl_movies movie
    join public.bowls bowl on bowl.id = movie.bowl_id
    where movie.bowl_id = p_bowl_id
      and bowl.draw_method = 'rotation'
      and movie.drawn_at is null
      and movie.starter_pack is null
      and movie.id = any(coalesce(p_candidate_movie_ids, array[]::uuid[]))
  ),
  history_by_bucket as (
    select
      coalesce(
        event.turn_bucket_key,
        public._bowl_contributor_bucket_key(
          event.added_by, event.added_by_name, event.starter_pack
        )
      ) as bucket_key,
      max(event.drawn_at) as last_drawn_at
    from public.bowl_draw_events event
    where event.bowl_id = p_bowl_id
      and not event.marked_watched
      and (event.turn_bucket_key is not null or event.starter_pack is null)
    group by 1
  )
  select
    candidate.bucket_key,
    history.last_drawn_at is null
  from candidate_buckets candidate
  left join history_by_bucket history using (bucket_key)
  order by history.last_drawn_at asc nulls first, candidate.bucket_key;
end;
$$;

commit;
