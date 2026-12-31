begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(39);

-- One owner, two members and an outsider; a rotation bowl, so a mark can be
-- shown not to be anyone's turn.
insert into auth.users (id, email)
values
  ('00000000-0000-0000-0000-000000000a01', 'mark-owner@example.com'),
  ('00000000-0000-0000-0000-000000000a02', 'mark-member@example.com'),
  ('00000000-0000-0000-0000-000000000a03', 'mark-other@example.com'),
  ('00000000-0000-0000-0000-000000000a04', 'mark-outsider@example.com');

insert into public.profiles (id, email)
select id, email from auth.users where email like 'mark-%@example.com';

create function pg_temp.act_as(p_user text) returns void
language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000' || p_user, 'role', 'authenticated')::text, true);
$$;

insert into public.bowls (id, name, owner_id, draw_method, kind)
values
  ('10000000-0000-0000-0000-000000000a01', 'Friday Night', '00000000-0000-0000-0000-000000000a01', 'rotation', 'movies'),
  ('10000000-0000-0000-0000-000000000a02', 'Chores', '00000000-0000-0000-0000-000000000a01', 'person_first', 'anything');

insert into public.bowl_members (bowl_id, user_id, role)
values
  ('10000000-0000-0000-0000-000000000a01', '00000000-0000-0000-0000-000000000a01', 'Owner'),
  ('10000000-0000-0000-0000-000000000a01', '00000000-0000-0000-0000-000000000a02', 'Member'),
  ('10000000-0000-0000-0000-000000000a01', '00000000-0000-0000-0000-000000000a03', 'Member'),
  ('10000000-0000-0000-0000-000000000a02', '00000000-0000-0000-0000-000000000a01', 'Owner');

insert into public.bowl_movies (id, bowl_id, added_by, tmdb_id, title, note, is_pinned)
values
  ('20000000-0000-0000-0000-000000000a01', '10000000-0000-0000-0000-000000000a01', '00000000-0000-0000-0000-000000000a02', 9001, 'Alone', 'For a quiet night', false),
  ('20000000-0000-0000-0000-000000000a02', '10000000-0000-0000-0000-000000000a01', '00000000-0000-0000-0000-000000000a02', 9002, 'Together', null, true),
  ('20000000-0000-0000-0000-000000000a03', '10000000-0000-0000-0000-000000000a01', '00000000-0000-0000-0000-000000000a02', 9003, 'Last Week', null, false),
  ('20000000-0000-0000-0000-000000000a04', '10000000-0000-0000-0000-000000000a01', '00000000-0000-0000-0000-000000000a01', 9004, 'Owners Own', null, false),
  ('20000000-0000-0000-0000-000000000a05', '10000000-0000-0000-0000-000000000a01', '00000000-0000-0000-0000-000000000a02', 9005, 'Still Here', null, false);
insert into public.bowl_movies (id, bowl_id, added_by, tmdb_id, title)
values ('20000000-0000-0000-0000-000000000a06', '10000000-0000-0000-0000-000000000a02', '00000000-0000-0000-0000-000000000a01', -9006, 'Dishes');

-- The owner was drawn in January and the member never: the member is next.
insert into public.bowl_draw_events (bowl_id, bowl_name, added_by, drawn_by, tmdb_id, title, drawn_at)
values ('10000000-0000-0000-0000-000000000a01', 'Friday Night', '00000000-0000-0000-0000-000000000a01', '00000000-0000-0000-0000-000000000a01', 9900, 'History', '2026-01-01T00:00:00Z');

create function pg_temp.mark(p_movie text, p_with text[] default '{}', p_day date default null, p_rating int default null, p_request text default '1')
returns public.user_watch_events language sql as $$
  select public.mark_own_bowl_movie_watched(
    ('20000000-0000-0000-0000-000000000' || p_movie)::uuid,
    p_day,
    array(select ('00000000-0000-0000-0000-000000000' || w)::uuid from unnest(p_with) w),
    p_rating::smallint,
    'UTC',
    ('40000000-0000-0000-0000-00000000000' || p_request)::uuid
  );
$$;

create function pg_temp.line() returns text[] language sql as $$
  select array_agg(right(queue.bucket_key, 3) || case when never_drawn then ' never' else '' end)
  from public.get_bowl_rotation_queue('10000000-0000-0000-0000-000000000a01',
    array['20000000-0000-0000-0000-000000000a04', '20000000-0000-0000-0000-000000000a05']::uuid[]) queue;
$$;

-- Who may

select ok(not has_function_privilege('anon', 'public.mark_own_bowl_movie_watched(uuid,date,uuid[],smallint,text,uuid)', 'EXECUTE'), 'anonymous callers cannot mark');
select ok(not has_function_privilege('anon', 'public.undo_own_bowl_movie_watched(uuid)', 'EXECUTE'), 'or undo');

set local role authenticated;
select pg_temp.act_as('a01');
select throws_ok($$ select pg_temp.mark('a01') $$, 'P0001', 'This movie is no longer available to mark as watched.', 'the owner cannot mark a member''s movie');
select throws_ok($$ select pg_temp.mark('a06') $$, 'P0001', 'This movie is no longer available to mark as watched.', 'a slip that is not a movie cannot be marked');
select pg_temp.act_as('a04');
select throws_ok($$ select pg_temp.mark('a01') $$, 'P0001', 'This movie is no longer available to mark as watched.', 'an outsider cannot mark anything');
select pg_temp.act_as('a02');
select throws_ok($$ select pg_temp.mark('a01', '{a04}') $$, 'P0001', 'Someone you chose is no longer in this bowl.', 'nobody outside the bowl can be named');
select throws_ok($$ select pg_temp.mark('a01', '{}', current_date + 2) $$, 'P0001', 'Choose a day that has already happened.', 'nor a day that has not happened');

-- Just you

create temporary table alone on commit drop as select * from pg_temp.mark('a01', '{}', current_date - 3, 2);
select is((select watched_on from alone), current_date - 3, 'the entry carries the day chosen');
select is((select note from alone), 'For a quiet night', 'and why it was in the bowl');
select is((select rating::int from public.user_movie_ratings where tmdb_id = 9001), 2, 'and your thumbs');
select is((select count(*)::int from public.bowl_movies where title = 'Alone'), 0, 'the movie leaves the bowl');
select is((select count(*)::int from public.bowl_draw_events where title = 'Alone'), 0, 'and the bowl does not say it watched it');
select is((select (pg_temp.mark('a01', '{}', current_date - 3, 2)).id), (select id from alone), 'a retry gets the same entry');
reset role;
select is((select count(*)::int from public.user_watch_events where title = 'Alone'), 1, 'one entry, and nobody else''s');

set local role authenticated;
select pg_temp.act_as('a01');
select throws_ok(format('select public.undo_own_bowl_movie_watched(%L)', (select id from alone)), 'P0001', 'This is no longer available to undo.', 'only whoever marked it can undo');
select pg_temp.act_as('a02');
select is((public.undo_own_bowl_movie_watched((select id from alone)) ->> 'restored')::int, 1, 'undo puts it back');
select is((select note from public.bowl_movies where title = 'Alone' and drawn_at is null), 'For a quiet night', 'as it was');
select is((select count(*)::int from public.user_watch_events where title = 'Alone'), 0, 'and takes the entry');
select is((select count(*)::int from public.user_movie_ratings where tmdb_id = 9001), 0, 'and the thumbs with it');

-- Together

select is(pg_temp.line(), array['a02 never', 'a01'], 'the member is next in line');
create temporary table together on commit drop as select * from pg_temp.mark('a02', '{a03,a02,a03}', null, 1, '2');
select is(pg_temp.line(), array['a02 never', 'a01'], 'and still is: a mark is nobody''s turn');
select is((select count(*)::int from public.bowl_draw_events where title = 'Together' and marked_watched), 1, 'the bowl watched it');
select is((select count(*)::int from public.bowl_movies where title = 'Together' and drawn_at is null), 0, 'and it is out of the bowl');
select is((select (pg_temp.mark('a02', '{a03}', null, 1, '3')).id), (select id from together), 'a retry gets the same entry');
reset role;
select is(
  (select array_agg(right(user_id::text, 3) order by user_id) from public.user_watch_events where title = 'Together'),
  array['a02', 'a03'],
  'everyone named has it once, and the member who was not does not'
);
select is((select count(*)::int from public.user_movie_ratings where tmdb_id = 9002), 1, 'only your own thumbs are given');

set local role authenticated;
select pg_temp.act_as('a03');
select throws_ok(
  format('select public.undo_own_bowl_movie_watched(%L)', (select id from public.user_watch_events where title = 'Together')),
  'P0001', 'This is no longer available to undo.', 'someone named cannot undo it for everyone');
select pg_temp.act_as('a02');
select lives_ok(format('select public.undo_own_bowl_movie_watched(%L)', (select id from together)), 'whoever marked it can');
reset role;
select is((select count(*)::int from public.user_watch_events where title = 'Together'), 0, 'everyone''s entry goes');
select is((select count(*)::int from public.bowl_draw_events where title = 'Together'), 0, 'and the bowl''s');
select ok((select is_pinned and drawn_by is null from public.bowl_movies where title = 'Together' and drawn_at is null), 'the movie is back, still the favorite');

-- An earlier day, and the window

set local role authenticated;
select pg_temp.act_as('a02');
create temporary table earlier on commit drop as select * from pg_temp.mark('a03', '{a01}', current_date - 7, null, '4');
select is((select drawn_at from public.bowl_draw_events where title = 'Last Week'), (current_date - 7 + time '12:00') at time zone 'UTC', 'the bowl dates it to the day it was watched');
select lives_ok(format('select public.undo_own_bowl_movie_watched(%L)', (select id from earlier)), 'and it can still be undone tonight');
create temporary table later on commit drop as select * from pg_temp.mark('a03', '{a01}', null, null, '5');
reset role;
update public.bowl_draw_events set created_at = now() - interval '3 hours' where title = 'Last Week';
set local role authenticated;
select throws_ok(format('select public.undo_own_bowl_movie_watched(%L)', (select id from later)), 'P0001', 'This can no longer be undone.', 'but not after two hours');
reset role;

-- A movie since drawn, and one put back while its place was taken

update public.bowl_movies set drawn_at = now() where id = '20000000-0000-0000-0000-000000000a05';
update public.bowl_draw_events set created_at = now() where title = 'Last Week';
insert into public.bowl_movies (bowl_id, added_by, tmdb_id, title)
values ('10000000-0000-0000-0000-000000000a01', '00000000-0000-0000-0000-000000000a01', 9003, 'Last Week');
set local role authenticated;
select throws_ok($$ select pg_temp.mark('a05', '{}', null, null, '6') $$, 'P0001', 'This movie is no longer available to mark as watched.', 'a drawn movie cannot be marked');
select throws_ok(format('select public.undo_own_bowl_movie_watched(%L)', (select id from later)), 'P0001', 'This movie is already in the bowl.', 'undo says so when someone has added it again');
select is((select count(*)::int from public.user_watch_events where title = 'Last Week'), 1, 'and leaves the history alone');
reset role;

-- A pack title you claimed is still the pack's once it has been put back,
-- whichever of the two took it out.

update public.profiles set remove_from_bowls_on_solo_draw = true where email = 'mark-owner@example.com';
update public.bowl_movies set claimed_from_starter_pack = 'crowd_pleasers', claimed_from_starter_pack_name = 'Crowd Pleasers'
where id = '20000000-0000-0000-0000-000000000a04';
create function pg_temp.claim() returns text language sql security definer as $$
  select claimed_from_starter_pack || '/' || claimed_from_starter_pack_name
  from public.bowl_movies where id = '20000000-0000-0000-0000-000000000a04';
$$;
set local role authenticated;
select pg_temp.act_as('a01');
create temporary table claimed on commit drop as select * from pg_temp.mark('a04', '{}', null, null, '7');
do $$ begin perform public.undo_own_bowl_movie_watched((select id from claimed)); end $$;
select is(pg_temp.claim(), 'crowd_pleasers/Crowd Pleasers', 'marking and undoing keeps the pack claim');
create temporary table drawn on commit drop as
  select * from public.record_solo_draw('20000000-0000-0000-0000-000000000a04', 'UTC', '40000000-0000-0000-0000-000000000008');
do $$ begin
  if pg_temp.claim() is not null then raise exception 'the draw left the copy in the bowl'; end if;
  perform public.undo_solo_draw((select id from drawn));
end $$;
select is(pg_temp.claim(), 'crowd_pleasers/Crowd Pleasers', 'and so does drawing it for yourself');
reset role;

select * from finish();
rollback;
