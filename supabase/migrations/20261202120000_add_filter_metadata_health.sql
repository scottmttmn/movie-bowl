-- The daily cache refresh's health, as counts and nothing else, for the
-- scheduled check in the private movie-bowl-issues repository. That check
-- reaches it through /api/health/filter-metadata with its own secret, so no
-- workflow holds a production database credential. It answers:
--
--   * the latest US refresh run (when, how it ended, failures, what it left);
--   * active US titles never fetched, or older than the 24 hours the refresh
--     promises, and leases older than the 15 minutes after which a claim is
--     taken over anyway (a warm in flight right now is normal);
--   * TMDB copies past the six-month cache limit that still hold a poster,
--     overview, runtime or genres, per table.
--
-- It reads only. Every number should be zero after a good night.
begin;

create or replace function public.get_tmdb_filter_metadata_health()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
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
        and exists (select 1 from public.bowl_active_tmdb_movies active where active.tmdb_id = metadata.tmdb_id)
    ),
    'stale', (
      select count(*)
      from public.tmdb_filter_metadata metadata
      where metadata.region = 'US'
        and metadata.fetched_at < now() - interval '24 hours'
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
