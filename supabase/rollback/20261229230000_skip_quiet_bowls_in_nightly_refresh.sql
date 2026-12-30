-- Reverts 20261229230000_skip_quiet_bowls_in_nightly_refresh.sql: the nightly
-- run, its report and the health read cover every active title again. Move into
-- migrations/ with a fresh timestamp to run it.
begin;

create or replace function public.claim_tmdb_filter_metadata_refreshes(
  p_limit integer,
  p_region text,
  p_stale_before timestamptz,
  p_tmdb_id bigint,
  p_bowl_id uuid,
  p_user_id uuid
)
returns table (
  tmdb_id bigint,
  region text,
  refresh_token uuid
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- TMDB permits caching for at most six months. A missing fetched_at keeps the
  -- queue row while removing the expired TMDB-derived values.
  update public.tmdb_filter_metadata metadata
  set
    certification = null,
    providers = '{}',
    fetched_at = null,
    updated_at = now()
  where metadata.fetched_at < now() - interval '6 months';

  return query
  with candidates as (
    select metadata.tmdb_id, metadata.region
    from public.tmdb_filter_metadata metadata
    where metadata.region = upper(p_region)
      and (p_tmdb_id is null or metadata.tmdb_id = p_tmdb_id)
      and (
        metadata.fetched_at is null
        or metadata.fetched_at < p_stale_before
      )
      and (metadata.retry_after is null or metadata.retry_after <= now())
      and (
        metadata.refresh_started_at is null
        or metadata.refresh_started_at < now() - interval '15 minutes'
      )
      and exists (
        select 1
        from public.bowl_active_tmdb_movies active
        where active.tmdb_id = metadata.tmdb_id
          and (p_bowl_id is null or active.bowl_id = p_bowl_id)
      )
      and (
        p_user_id is null
        or (
          p_bowl_id is not null
          and exists (
            select 1
            from public.bowls bowl
            where bowl.id = p_bowl_id
              and (
                bowl.owner_id = p_user_id
                or exists (
                  select 1
                  from public.bowl_members member
                  where member.bowl_id = bowl.id
                    and member.user_id = p_user_id
                )
              )
          )
        )
      )
    order by metadata.fetched_at nulls first, metadata.updated_at
    for update of metadata skip locked
    limit greatest(1, least(coalesce(p_limit, 1), 100))
  ),
  claimed as (
    update public.tmdb_filter_metadata metadata
    set
      refresh_started_at = now(),
      refresh_token = gen_random_uuid(),
      updated_at = now()
    from candidates
    where metadata.tmdb_id = candidates.tmdb_id
      and metadata.region = candidates.region
    returning metadata.tmdb_id, metadata.region, metadata.refresh_token
  )
  select claimed.tmdb_id, claimed.region, claimed.refresh_token
  from claimed;
end;
$$;

create or replace function public.record_tmdb_filter_metadata_refresh_run(
  p_region text,
  p_status text,
  p_started_at timestamptz,
  p_completed_at timestamptz,
  p_claimed integer,
  p_succeeded integer,
  p_failed integer,
  p_exhausted boolean,
  p_elapsed_ms integer,
  p_error text
)
returns table (
  run_id uuid,
  remaining_stale integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run_id uuid;
  v_remaining_stale integer;
begin
  delete from public.tmdb_filter_metadata_refresh_runs
  where completed_at < now() - interval '90 days';

  select count(*)::integer
  into v_remaining_stale
  from public.tmdb_filter_metadata metadata
  where metadata.region = upper(p_region)
    and (
      metadata.fetched_at is null
      or metadata.fetched_at < now() - interval '24 hours'
    )
    and exists (
      select 1
      from public.bowl_active_tmdb_movies active
      where active.tmdb_id = metadata.tmdb_id
    );

  insert into public.tmdb_filter_metadata_refresh_runs (
    region,
    status,
    started_at,
    completed_at,
    claimed,
    succeeded,
    failed,
    exhausted,
    elapsed_ms,
    remaining_stale,
    error
  ) values (
    upper(p_region),
    p_status,
    p_started_at,
    p_completed_at,
    p_claimed,
    p_succeeded,
    p_failed,
    p_exhausted,
    p_elapsed_ms,
    v_remaining_stale,
    case when p_error is null then null else left(p_error, 500) end
  )
  returning id into v_run_id;

  return query
  select v_run_id, v_remaining_stale;
end;
$$;

create or replace function public.get_tmdb_filter_metadata_health()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with last_run as (
    select coalesce(
      (
        select run.started_at
        from public.tmdb_filter_metadata_refresh_runs run
        where run.region = 'US'
        order by run.completed_at desc
        limit 1
      ),
      now()
    ) as checked_from
  )
  select jsonb_build_object(
    'latest_run', (
      select jsonb_build_object(
        'status', run.status,
        'completed_at', run.completed_at,
        'failed', run.failed,
        'remaining_stale', run.remaining_stale
      )
      from public.tmdb_filter_metadata_refresh_runs run
      where run.region = 'US'
      order by run.completed_at desc
      limit 1
    ),
    'never_fetched', (
      select count(*)
      from public.tmdb_filter_metadata metadata
      where metadata.region = 'US'
        and metadata.fetched_at is null
        and metadata.created_at < (select checked_from from last_run)
        and exists (select 1 from public.bowl_active_tmdb_movies active where active.tmdb_id = metadata.tmdb_id)
    ),
    'stale', (
      select count(*)
      from public.tmdb_filter_metadata metadata
      where metadata.region = 'US'
        and metadata.fetched_at < (select checked_from from last_run) - interval '24 hours'
        and exists (select 1 from public.bowl_active_tmdb_movies active where active.tmdb_id = metadata.tmdb_id)
    ),
    'leases', (
      select count(*)
      from public.tmdb_filter_metadata metadata
      where metadata.refresh_started_at < now() - interval '15 minutes'
    ),
    'expired_snapshots', jsonb_build_object(
      'bowl_movies', (
        select count(*) from public.bowl_movies row_
        where row_.tmdb_id > 0
          and coalesce(row_.snapshot_at, '-infinity') < now() - interval '6 months'
          and (row_.poster_path is not null or row_.overview is not null
            or row_.runtime is not null or row_.genres <> '{}')
      ),
      'bowl_draw_events', (
        select count(*) from public.bowl_draw_events row_
        where row_.tmdb_id > 0
          and coalesce(row_.snapshot_at, '-infinity') < now() - interval '6 months'
          and (row_.poster_path is not null or row_.overview is not null
            or row_.runtime is not null or row_.genres <> '{}')
      ),
      'user_watch_events', (
        select count(*) from public.user_watch_events row_
        where row_.tmdb_id > 0
          and coalesce(row_.snapshot_at, '-infinity') < now() - interval '6 months'
          and (row_.poster_path is not null or row_.overview is not null
            or row_.runtime is not null or row_.genres <> '{}')
      ),
      'solo_draw_removed_copies', (
        select count(*) from public.solo_draw_removed_copies row_
        where row_.tmdb_id > 0
          and coalesce(row_.snapshot_at, '-infinity') < now() - interval '6 months'
          and (row_.poster_path is not null or row_.overview is not null
            or row_.runtime is not null or row_.genres <> '{}')
      )
    )
  );
$$;

drop function public.get_nightly_filter_metadata_titles(timestamptz);

commit;
