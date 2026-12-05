-- Movie of the Night answers the departure lookup with a link to the title on
-- every service that carries it. Watchmode, which supplies the drawn movie's
-- watch button, does not track Kanopy at all, so these links are the only way
-- that button can open a Kanopy movie. They are kept beside the departures,
-- from the same request, so they cost no extra quota.
--
-- A drawn movie also has to be allowed to ask. The active registry drops a
-- slip at draw time, which is exactly when the watch button wants its link,
-- so a lookup now accepts the same titles the provider-link lookup does: any
-- slip of the bowl, drawn ones included, or the copy a solo draw kept.
-- Every statement is safe to repeat.

begin;

alter table public.title_departures
  add column if not exists links jsonb not null default '[]'
  check (jsonb_typeof(links) = 'array');

-- Rows fetched before this kept no links. Letting them lapse now means the
-- next lookup of each title fills them in, rather than a week from now.
update public.title_departures set valid_until = now()
  where valid_until > now() and links = '[]'::jsonb;

create or replace function public.title_departure_lookup_allowed(p_tmdb_id bigint, p_bowl_id uuid, p_user_id uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
  select coalesce(p_tmdb_id > 0, false)
    and exists (
      select 1 from public.profiles where id = p_user_id and cardinality(streaming_services) > 0
    )
    and exists (
      select 1 from public.bowls b
      where b.id = p_bowl_id
        and (b.owner_id = p_user_id or exists (
          select 1 from public.bowl_members m where m.bowl_id = b.id and m.user_id = p_user_id
        ))
        and (
          exists (
            select 1 from public.bowl_active_tmdb_movies a where a.bowl_id = b.id and a.tmdb_id = p_tmdb_id
          )
          or exists (
            select 1 from public.bowl_movies movie where movie.bowl_id = b.id and movie.tmdb_id = p_tmdb_id
          )
          or exists (
            select 1 from public.solo_draw_removed_copies removed
            where removed.bowl_id = b.id and removed.tmdb_id = p_tmdb_id and removed.user_id = p_user_id
          )
        )
    );
$$;

create or replace function public.can_fetch_title_departure(p_tmdb_id bigint, p_bowl_id uuid, p_user_id uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
  select public.title_departure_lookup_allowed(p_tmdb_id, p_bowl_id, p_user_id);
$$;

create or replace function public.begin_title_departure_fetch(p_tmdb_id bigint, p_bowl_id uuid, p_user_id uuid, p_budget integer)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  cached public.title_departures%rowtype;
  today date := (now() at time zone 'UTC')::date;
  token uuid;
begin
  if p_tmdb_id is null or p_tmdb_id <= 0 or p_budget is null or p_budget < 0 or p_budget > 900 then
    raise exception using errcode = '22023', message = 'Invalid departure lookup';
  end if;
  -- A search result cannot spend quota: the caller must own or belong to a
  -- bowl holding this movie as a slip, drawn or not.
  if not public.title_departure_lookup_allowed(p_tmdb_id, p_bowl_id, p_user_id) then
    raise exception using errcode = '42501', message = 'Departure lookup not allowed';
  end if;
  -- Serializes quota reservation across titles and users, including cache misses.
  perform pg_catalog.pg_advisory_xact_lock(61019182452);
  select * into cached from public.title_departures where tmdb_id = p_tmdb_id and region = 'US';
  if cached.valid_until > now() then
    return jsonb_build_object('should_fetch', false, 'departures', cached.departures,
      'links', cached.links, 'valid_until', cached.valid_until);
  end if;
  if cached.retry_after > now() then
    return jsonb_build_object('should_fetch', false, 'departures', '[]'::jsonb, 'links', '[]'::jsonb);
  end if;
  -- Include 32 UTC dates: conservative across any 31-day billing window.
  if (select coalesce(sum(request_count), 0) from public.title_departure_usage where usage_day >= today - 31) >= p_budget
     or (select coalesce(sum(request_count), 0) from public.title_departure_usage where usage_day = today and user_id = p_user_id) >= 30 then
    return jsonb_build_object('should_fetch', false, 'departures', '[]'::jsonb, 'links', '[]'::jsonb);
  end if;
  insert into public.title_departure_usage (usage_day, user_id, request_count)
    values (today, p_user_id, 1)
    on conflict (usage_day, user_id) do update set request_count = public.title_departure_usage.request_count + 1;
  token := gen_random_uuid();
  insert into public.title_departures (tmdb_id, fetch_token, retry_after)
    values (p_tmdb_id, token, now() + interval '1 minute')
    on conflict (tmdb_id, region) do update set fetch_token = token, retry_after = now() + interval '1 minute',
      departures = '[]', links = '[]', valid_until = null;
  return jsonb_build_object('should_fetch', true, 'token', token);
end;
$$;

create or replace function public.complete_title_departure_fetch(p_tmdb_id bigint, p_token uuid, p_departures jsonb, p_links jsonb)
returns timestamptz language plpgsql security invoker set search_path = '' as $$
declare valid_until timestamptz;
begin
  if p_departures is null or jsonb_typeof(p_departures) <> 'array'
     or p_links is null or jsonb_typeof(p_links) <> 'array' then
    raise exception using errcode = '22023', message = 'Invalid departures';
  end if;
  update public.title_departures set
    departures = p_departures, links = p_links, fetched_at = now(), fetch_token = null, retry_after = null,
    valid_until = now() + case when jsonb_array_length(p_departures) > 0 then interval '1 day' else interval '7 days' end
    where tmdb_id = p_tmdb_id and region = 'US' and fetch_token = p_token
    returning title_departures.valid_until into valid_until;
  return valid_until;
end;
$$;

-- The deployment that predates the links still calls the three-argument form
-- until the release that ships with this migration replaces it.
create or replace function public.complete_title_departure_fetch(p_tmdb_id bigint, p_token uuid, p_departures jsonb)
returns timestamptz language sql security invoker set search_path = '' as $$
  select public.complete_title_departure_fetch(p_tmdb_id, p_token, p_departures, '[]'::jsonb);
$$;

revoke all on function public.title_departure_lookup_allowed(bigint, uuid, uuid),
  public.complete_title_departure_fetch(bigint, uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.title_departure_lookup_allowed(bigint, uuid, uuid),
  public.complete_title_departure_fetch(bigint, uuid, jsonb, jsonb) to service_role;

commit;
