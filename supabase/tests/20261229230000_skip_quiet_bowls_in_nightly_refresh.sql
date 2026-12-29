begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(17);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000002301', 'quiet-owner@example.com'),
  ('00000000-0000-0000-0000-000000002302', 'quiet-stranger@example.com');
insert into public.profiles (id, email) values
  ('00000000-0000-0000-0000-000000002301', 'quiet-owner@example.com'),
  ('00000000-0000-0000-0000-000000002302', 'quiet-stranger@example.com');
insert into public.bowls (id, name, owner_id) values
  ('10000000-0000-0000-0000-000000002301', 'Added to', '00000000-0000-0000-0000-000000002301'),
  ('10000000-0000-0000-0000-000000002302', 'Drawn from', '00000000-0000-0000-0000-000000002301'),
  ('10000000-0000-0000-0000-000000002303', 'Quiet', '00000000-0000-0000-0000-000000002301');
insert into public.bowl_members (bowl_id, user_id, role)
select id, owner_id, 'Owner' from public.bowls where name in ('Added to', 'Drawn from', 'Quiet');

insert into public.bowl_movies (bowl_id, tmdb_id, title, added_by, added_at) values
  ('10000000-0000-0000-0000-000000002301', 230101, 'New slip', '00000000-0000-0000-0000-000000002301', now() - interval '29 days'),
  ('10000000-0000-0000-0000-000000002301', 230102, 'Old slip beside it', '00000000-0000-0000-0000-000000002301', now() - interval '90 days'),
  ('10000000-0000-0000-0000-000000002302', 230103, 'Old slip, recent draw', '00000000-0000-0000-0000-000000002301', now() - interval '90 days'),
  ('10000000-0000-0000-0000-000000002303', 230104, 'Quiet only', '00000000-0000-0000-0000-000000002301', now() - interval '31 days'),
  ('10000000-0000-0000-0000-000000002303', 230102, 'Also in a busy bowl', '00000000-0000-0000-0000-000000002301', now() - interval '90 days'),
  ('10000000-0000-0000-0000-000000002303', 230105, 'Quiet, never fetched', '00000000-0000-0000-0000-000000002301', now() - interval '90 days'),
  ('10000000-0000-0000-0000-000000002303', 230106, 'Quiet, near the cache limit', '00000000-0000-0000-0000-000000002301', now() - interval '170 days');
insert into public.bowl_draw_events (bowl_id, bowl_name, tmdb_id, title, drawn_by, drawn_at) values
  ('10000000-0000-0000-0000-000000002302', 'Drawn from', 230199, 'Drawn lately', '00000000-0000-0000-0000-000000002301', now() - interval '10 days'),
  ('10000000-0000-0000-0000-000000002303', 'Quiet', 230198, 'Drawn long ago', '00000000-0000-0000-0000-000000002301', now() - interval '40 days');

delete from public.tmdb_filter_metadata_refresh_runs;
update public.tmdb_filter_metadata set fetched_at = now() - interval '3 days', created_at = now() - interval '90 days',
  refresh_started_at = null, refresh_token = null;
update public.tmdb_filter_metadata set fetched_at = null where tmdb_id = 230105;
update public.tmdb_filter_metadata set fetched_at = now() - interval '151 days' where tmdb_id = 230106;

create temp table nightly as
select tmdb_id from public.claim_tmdb_filter_metadata_refreshes(100, 'US', now() - interval '22 hours', null, null, null);

select ok(exists (select 1 from nightly where tmdb_id = 230101), 'a bowl added to in the last month is refreshed');
select ok(exists (select 1 from nightly where tmdb_id = 230102), 'with its older slips, even one a quiet bowl holds too');
select ok(exists (select 1 from nightly where tmdb_id = 230103), 'a bowl drawn from in the last month is refreshed');
select ok(not exists (select 1 from nightly where tmdb_id = 230104), 'a bowl with neither is passed over');
select ok(exists (select 1 from nightly where tmdb_id = 230105), 'a title never fetched is read wherever it is');
select ok(exists (select 1 from nightly where tmdb_id = 230106), 'and one nearing the six-month limit is renewed');

-- The night's run finishes: everything it claimed is fresh.
update public.tmdb_filter_metadata set fetched_at = now(), refresh_started_at = null, refresh_token = null
where tmdb_id in (select tmdb_id from nightly);

select is(
  (select remaining_stale from public.record_tmdb_filter_metadata_refresh_run(
    'US', 'completed', now(), now(), 5, 5, 0, true, 900, null)),
  0, 'the run does not report the title it passed over'
);
select is(
  (public.get_tmdb_filter_metadata_health() ->> 'stale')::integer,
  0, 'and neither does the health read'
);

update public.tmdb_filter_metadata set fetched_at = now() - interval '2 days' where tmdb_id = 230103;
select is(
  (public.get_tmdb_filter_metadata_health() ->> 'stale')::integer,
  1, 'a stale title in a busy bowl still counts'
);
update public.tmdb_filter_metadata set fetched_at = now() where tmdb_id = 230103;

-- A quiet title due for its long renewal is the run's job too, so missing it
-- shows in both counts.
update public.tmdb_filter_metadata set fetched_at = now() - interval '151 days' where tmdb_id = 230106;
select is(
  (public.get_tmdb_filter_metadata_health() ->> 'stale')::integer,
  1, 'a renewal the run missed counts as stale'
);
select is(
  (select remaining_stale from public.record_tmdb_filter_metadata_refresh_run(
    'US', 'completed', now(), now(), 0, 0, 0, false, 900, null)),
  1, 'and the run reports it as left behind'
);
update public.tmdb_filter_metadata set fetched_at = now() where tmdb_id = 230106;

-- The quiet bowl wakes up after the run.
update public.tmdb_filter_metadata_refresh_runs set started_at = now() - interval '5 hours', completed_at = now() - interval '5 hours';
insert into public.bowl_movies (bowl_id, tmdb_id, title, added_by)
values ('10000000-0000-0000-0000-000000002303', 230107, 'Added today', '00000000-0000-0000-0000-000000002301');
select is(
  (public.get_tmdb_filter_metadata_health() ->> 'stale')::integer,
  0, 'a bowl that woke since the run is not held against it'
);
delete from public.bowl_movies where tmdb_id = 230107;

-- Opening a quiet bowl.
select is_empty(
  $$select * from public.claim_tmdb_filter_metadata_refreshes(100, 'US', now() - interval '24 hours', null,
    '10000000-0000-0000-0000-000000002303', '00000000-0000-0000-0000-000000002302')$$,
  'someone outside the bowl cannot refresh it'
);
select results_eq(
  $$select tmdb_id from public.claim_tmdb_filter_metadata_refreshes(100, 'US', now() - interval '24 hours', null,
    '10000000-0000-0000-0000-000000002303', '00000000-0000-0000-0000-000000002301')$$,
  array[230104::bigint], 'a member opening it refreshes what is stale there'
);
update public.tmdb_filter_metadata set refresh_started_at = null, refresh_token = null;
select results_eq(
  $$select tmdb_id from public.claim_tmdb_filter_metadata_refreshes(1, 'US', now() - interval '24 hours', 230104,
    '10000000-0000-0000-0000-000000002303', '00000000-0000-0000-0000-000000002301')$$,
  array[230104::bigint], 'and one title can still be warmed there on its own'
);

select ok(not has_function_privilege('authenticated', 'public.get_nightly_filter_metadata_titles(timestamptz)', 'execute'),
  'signed-in users cannot list titles across bowls');
select ok(not has_function_privilege('anon', 'public.get_nightly_filter_metadata_titles(timestamptz)', 'execute'),
  'and neither can anyone else');

select * from finish();
rollback;
