-- Reverts 20261202120000_add_filter_metadata_health.sql. Move into
-- migrations/ with a fresh timestamp to run it. /api/health/filter-metadata
-- then answers 500 and the daily check fails until it is removed too.
begin;

drop function if exists public.get_tmdb_filter_metadata_health();

commit;
