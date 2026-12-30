begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(5);

insert into auth.users (id, email)
values ('00000000-0000-0000-0000-000000001301', 'health-run@example.com');
insert into public.profiles (id, email)
values ('00000000-0000-0000-0000-000000001301', 'health-run@example.com');
insert into public.bowls (id, name, owner_id)
values ('10000000-0000-0000-0000-000000001301', 'Health run', '00000000-0000-0000-0000-000000001301');
insert into public.bowl_members (bowl_id, user_id, role)
values ('10000000-0000-0000-0000-000000001301', '00000000-0000-0000-0000-000000001301', 'Owner');
insert into public.bowl_movies (id, bowl_id, tmdb_id, title, added_by)
values
  ('20000000-0000-0000-0000-000000001301', '10000000-0000-0000-0000-000000001301', 130101, 'Added after', '00000000-0000-0000-0000-000000001301'),
  ('20000000-0000-0000-0000-000000001302', '10000000-0000-0000-0000-000000001301', 130102, 'Warmed late', '00000000-0000-0000-0000-000000001301');

update public.bowl_movies set added_at = now() - interval '3 days';

-- The night's run started 20 hours ago and left nothing behind.
delete from public.tmdb_filter_metadata_refresh_runs;
update public.tmdb_filter_metadata set fetched_at = now() - interval '1 hour', created_at = now() - interval '3 days',
  refresh_started_at = null, refresh_token = null;
insert into public.tmdb_filter_metadata_refresh_runs
  (region, status, started_at, completed_at, claimed, succeeded, failed, exhausted, elapsed_ms, remaining_stale, error)
values ('US', 'completed', now() - interval '20 hours', now() - interval '20 hours', 0, 0, 0, true, 900, 0, null);

-- Added through a link since then, so nothing has fetched it yet.
update public.tmdb_filter_metadata set fetched_at = null, created_at = now() - interval '2 hours' where tmdb_id = 130101;
-- Warmed 23 hours before the run, so the run rightly passed it over; 43 now.
update public.tmdb_filter_metadata set fetched_at = now() - interval '43 hours' where tmdb_id = 130102;

select is(
  (public.get_tmdb_filter_metadata_health() ->> 'never_fetched')::integer,
  0, 'a title added since the last run waits for the next one'
);
select is(
  (public.get_tmdb_filter_metadata_health() ->> 'stale')::integer,
  0, 'a title the last run was right to skip is not stale'
);

-- The same titles, had they been due when the run started.
update public.tmdb_filter_metadata set created_at = now() - interval '21 hours' where tmdb_id = 130101;
update public.tmdb_filter_metadata set fetched_at = now() - interval '45 hours' where tmdb_id = 130102;

select is(
  (public.get_tmdb_filter_metadata_health() ->> 'never_fetched')::integer,
  1, 'a title the last run should have fetched is counted'
);
select is(
  (public.get_tmdb_filter_metadata_health() ->> 'stale')::integer,
  1, 'and so is one it should have refreshed'
);

-- With no run on record, everything is judged against now.
delete from public.tmdb_filter_metadata_refresh_runs;
update public.tmdb_filter_metadata set created_at = now() - interval '1 minute' where tmdb_id = 130101;
select is(
  (public.get_tmdb_filter_metadata_health() ->> 'never_fetched')::integer,
  1, 'without a run, an unfetched title counts'
);

select * from finish();
rollback;
