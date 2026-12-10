-- The refresh health's never-fetched and stale counts judged every active
-- title against the clock at the moment of the check. The check runs from
-- GitHub's schedule, which starts hours late, so it landed long after the
-- night's refresh and counted titles added since then -- a public add link and
-- a starter pack do not warm the cache, and nor does a warm that failed --
-- as if the refresh had missed them. It had not had its turn yet.
--
-- Both counts now judge titles against the latest US run's start, which is the
-- moment that run chose what to refresh: a title added before it and still
-- never fetched, or already 24 hours old by then and still not refreshed, is
-- one the refresh missed. Anything newer waits for the next run, which the
-- check requires within 26 hours. With no run on record they judge against
-- now, as before. Nothing else changes.
begin;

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

revoke all on function public.get_tmdb_filter_metadata_health() from public, anon, authenticated;
grant execute on function public.get_tmdb_filter_metadata_health() to service_role;

commit;
