begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

select ok(
  not has_function_privilege('anon', 'public.get_tmdb_filter_metadata_health()', 'execute')
    and not has_function_privilege('authenticated', 'public.get_tmdb_filter_metadata_health()', 'execute'),
  'only the server can read the refresh health'
);
select ok(
  has_function_privilege('service_role', 'public.get_tmdb_filter_metadata_health()', 'execute'),
  'the server can'
);

insert into auth.users (id, email)
values ('00000000-0000-0000-0000-000000001201', 'health-owner@example.com');
insert into public.profiles (id, email)
values ('00000000-0000-0000-0000-000000001201', 'health-owner@example.com');
insert into public.bowls (id, name, owner_id)
values ('10000000-0000-0000-0000-000000001201', 'Health', '00000000-0000-0000-0000-000000001201');
insert into public.bowl_members (bowl_id, user_id, role)
values ('10000000-0000-0000-0000-000000001201', '00000000-0000-0000-0000-000000001201', 'Owner');
insert into public.bowl_movies (id, bowl_id, tmdb_id, title, added_by, poster_path)
values
  ('20000000-0000-0000-0000-000000001201', '10000000-0000-0000-0000-000000001201', 120101, 'Fresh', '00000000-0000-0000-0000-000000001201', '/fresh.jpg'),
  ('20000000-0000-0000-0000-000000001202', '10000000-0000-0000-0000-000000001201', 120102, 'Old', '00000000-0000-0000-0000-000000001201', '/old.jpg');

-- A good night: everything active fetched today, nothing leased, no old copies.
delete from public.tmdb_filter_metadata_refresh_runs;
update public.tmdb_filter_metadata set fetched_at = now(), refresh_started_at = null, refresh_token = null;
-- Both slips were in the bowl before the run started.
update public.bowl_movies set snapshot_at = now(), added_at = now() - interval '3 days';
update public.bowl_draw_events set snapshot_at = now();
update public.user_watch_events set snapshot_at = now();
update public.solo_draw_removed_copies set snapshot_at = now();
insert into public.tmdb_filter_metadata_refresh_runs
  (region, status, started_at, completed_at, claimed, succeeded, failed, exhausted, elapsed_ms, remaining_stale, error)
values
  ('US', 'failed', now() - interval '2 days', now() - interval '2 days', 0, 0, 0, null, 10, 3, 'boom'),
  ('US', 'completed', now() - interval '1 minute', now(), 2, 2, 0, true, 900, 0, null);

select is(
  public.get_tmdb_filter_metadata_health() - 'latest_run',
  '{"never_fetched": 0, "stale": 0, "leases": 0, "expired_snapshots": {"bowl_movies": 0, "bowl_draw_events": 0, "user_watch_events": 0, "solo_draw_removed_copies": 0}}'::jsonb,
  'a good night counts zero everywhere'
);
select is(
  public.get_tmdb_filter_metadata_health() -> 'latest_run',
  jsonb_build_object('status', 'completed', 'completed_at', now(), 'failed', 0, 'remaining_stale', 0),
  'and reports the latest US run, not an older one'
);
select ok(
  (select count(*) from public.tmdb_filter_metadata where region = 'US' and tmdb_id in (120101, 120102)) = 2,
  'adding a title queues it for the refresh'
);

-- A bad night: both titles were there before the run started.
update public.tmdb_filter_metadata set fetched_at = null, created_at = now() - interval '2 days' where tmdb_id = 120101;
update public.tmdb_filter_metadata set fetched_at = now() - interval '25 hours',
  refresh_started_at = now() - interval '1 hour', refresh_token = gen_random_uuid() where tmdb_id = 120102;
update public.bowl_movies set snapshot_at = now() - interval '7 months' where id = '20000000-0000-0000-0000-000000001202';

select is(
  public.get_tmdb_filter_metadata_health() - 'latest_run' - 'expired_snapshots',
  '{"never_fetched": 1, "stale": 1, "leases": 1}'::jsonb,
  'counts never-fetched, stale and abandoned leases apart'
);
select is(
  (public.get_tmdb_filter_metadata_health() #>> '{expired_snapshots,bowl_movies}')::integer,
  1, 'counts a TMDB copy past six months'
);

update public.tmdb_filter_metadata set refresh_started_at = now(), refresh_token = gen_random_uuid() where tmdb_id = 120101;
select is(
  (public.get_tmdb_filter_metadata_health() ->> 'leases')::integer,
  1, 'a warm in flight is not an abandoned lease'
);

-- Cleared past six months is compliant, however old.
update public.bowl_movies set poster_path = null, overview = null, runtime = null, genres = '{}'
where id = '20000000-0000-0000-0000-000000001202';
select is(
  (public.get_tmdb_filter_metadata_health() #>> '{expired_snapshots,bowl_movies}')::integer,
  0, 'a cleared old copy is not counted'
);

select * from finish();
rollback;
