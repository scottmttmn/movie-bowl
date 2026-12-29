begin;

-- With a friend visiting (the one-night mix), the draw skips what someone in
-- the room has watched in the past year. Everyone's Watch History is private
-- to them, so the phone cannot work that out: it names who is away and gets
-- back only which of the bowl's undrawn slips to leave out, never who saw them
-- or when. See output/designs/skip-seen.md.
--
-- One person having seen it is enough, except that your own viewing never
-- rules out your own slip: you put it in wanting to see it again.
--
-- Answers nothing unless a friend is here, so the bowl's own draws are not
-- touched and there is no asking about its members on an ordinary night.
create function public.get_bowl_mix_seen_movie_ids(p_bowl_id uuid, p_away_user_ids uuid[])
returns setof uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_away uuid[] := coalesce(p_away_user_ids, '{}');
begin
  if auth.uid() is null or not public.can_draw_from_bowl(p_bowl_id) then
    raise exception 'You do not have permission to draw in this bowl.'
      using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.bowl_mix_guests guest
    where guest.bowl_id = p_bowl_id
      and guest.expires_at > now()
      and not (guest.user_id = any (v_away))
  ) then
    return;
  end if;

  return query
  with room as (
    select person.id
    from (
      select auth.uid() as id
      union
      select b.owner_id from public.bowls b where b.id = p_bowl_id
      union
      select m.user_id from public.bowl_members m where m.bowl_id = p_bowl_id
      union
      select guest.user_id
      from public.bowl_mix_guests guest
      where guest.bowl_id = p_bowl_id
        and guest.expires_at > now()
    ) person
    where person.id is not null
      -- Whoever is drawing is in the room whatever the list says.
      and (person.id = auth.uid() or not (person.id = any (v_away)))
  ),
  seen as materialized (
    select w.user_id, w.tmdb_id, lower(btrim(w.title)) as title,
      extract(year from w.release_date) as release_year
    from public.user_watch_events w
    join room on room.id = w.user_id
    where w.watched_on >= (current_date - interval '1 year')::date
  )
  select slip.id
  from public.bowl_movies slip
  where slip.bowl_id = p_bowl_id
    and slip.drawn_at is null
    and exists (
      select 1
      from seen
      where seen.user_id is distinct from slip.added_by
        and (
          (slip.tmdb_id > 0 and seen.tmdb_id = slip.tmdb_id)
          -- An entry or a slip typed by hand has no TMDB id, so its name
          -- stands in, unless the years say they are different movies.
          or (
            (coalesce(slip.tmdb_id, 0) <= 0 or coalesce(seen.tmdb_id, 0) <= 0)
            and seen.title = lower(btrim(slip.title))
            and coalesce(seen.release_year = extract(year from slip.release_date), true)
          )
        )
    );
end;
$$;

revoke all on function public.get_bowl_mix_seen_movie_ids(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.get_bowl_mix_seen_movie_ids(uuid, uuid[]) to authenticated;

comment on function public.get_bowl_mix_seen_movie_ids(uuid, uuid[]) is
  'One-night mix: the undrawn slips someone here, other than whoever added them, watched in the past year.';

commit;
