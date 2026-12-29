begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(26);

-- Scott imports his Letterboxd history; Robin tries to reach it.
insert into auth.users (id, email)
values
  ('00000000-0000-0000-0000-000000001401', 'scott@example.com'),
  ('00000000-0000-0000-0000-000000001402', 'robin@example.com');

insert into public.profiles (id, email, display_name)
values
  ('00000000-0000-0000-0000-000000001401', 'scott@example.com', 'Scott'),
  ('00000000-0000-0000-0000-000000001402', 'robin@example.com', 'Robin');

-- Already in Scott's history: Heat on Dec 18, rated two up; a custom title.
insert into public.user_watch_events (id, user_id, source_kind, tmdb_id, title, watched_on)
values
  ('00000000-0000-0000-0000-0000000014e1', '00000000-0000-0000-0000-000000001401', 'manual', 949, 'Heat', '2026-12-18'),
  ('00000000-0000-0000-0000-0000000014e2', '00000000-0000-0000-0000-000000001401', 'manual', null, 'Wim Wenders shorts', '2026-11-01');

insert into public.user_movie_ratings (user_id, tmdb_id, rating)
values ('00000000-0000-0000-0000-000000001401', 949, 2);

-- Who may call it -----------------------------------------------------------

select ok(
  not has_function_privilege('anon', 'public.import_my_watch_events(uuid, jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.undo_my_watch_import(uuid)', 'execute'),
  'signed-out visitors cannot import or undo'
);

select ok(
  has_function_privilege('authenticated', 'public.import_my_watch_events(uuid, jsonb)', 'execute')
  and has_function_privilege('authenticated', 'public.undo_my_watch_import(uuid)', 'execute'),
  'signed-in people can import and undo'
);

set local role authenticated;

select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '', true);

select throws_ok(
  $$select public.import_my_watch_events('00000000-0000-0000-0000-0000000014b1', '[]'::jsonb)$$,
  '42501',
  null,
  'an import needs someone signed in'
);

-- Importing ------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000001401","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000001401', true);

select is(
  public.import_my_watch_events('00000000-0000-0000-0000-0000000014b1', $$[
    {"title": "Past Lives", "watched_on": "2026-12-20", "tmdb_id": 666277, "poster_path": "/p.jpg", "release_date": "2023-06-02", "runtime": 106, "genres": ["Drama", "Romance"], "rating": 2},
    {"title": "Heat", "watched_on": "2026-12-18", "tmdb_id": 949, "rating": -2},
    {"title": "Heat", "watched_on": "2025-03-01", "tmdb_id": 949, "rating": -2},
    {"title": "Past Lives", "watched_on": "2026-12-20", "tmdb_id": 666277},
    {"title": "wim wenders shorts", "watched_on": "2026-11-01"},
    {"title": "Home movies", "watched_on": "2024-07-04", "rating": -1}
  ]$$::jsonb),
  '{"imported": 3, "skipped": 3}'::jsonb,
  'new movies come in; the same movie on the same day is skipped, in the file or already here'
);

select is(
  (select count(*)::int from public.user_watch_events
   where import_batch_id = '00000000-0000-0000-0000-0000000014b1'),
  3,
  'each imported entry remembers its import'
);

select is(
  (select source_kind from public.user_watch_events where title = 'Past Lives'),
  'manual',
  'an imported entry is an ordinary manual entry'
);

select is(
  (select runtime || ' ' || array_to_string(genres, ',') from public.user_watch_events where title = 'Past Lives'),
  '106 Drama,Romance',
  'the details the browser matched are kept'
);

select is(
  (select rating from public.user_movie_ratings where tmdb_id = 666277),
  2::smallint,
  'a movie with no rating takes the file''s'
);

select is(
  (select rating from public.user_movie_ratings where tmdb_id = 949),
  2::smallint,
  'the file never overwrites a rating given here'
);

select is(
  (select rating from public.user_movie_ratings rating
   join public.user_watch_events event on event.id = rating.watch_event_id
   where event.title = 'Home movies'),
  (-1)::smallint,
  'a title TMDB does not know keeps its rating on its entry'
);

select is(
  public.import_my_watch_events('00000000-0000-0000-0000-0000000014b1', $$[
    {"title": "Past Lives", "watched_on": "2026-12-20", "tmdb_id": 666277}
  ]$$::jsonb),
  '{"imported": 0, "skipped": 1}'::jsonb,
  'a batch sent twice adds nothing the second time'
);

select throws_ok(
  $$select public.import_my_watch_events('00000000-0000-0000-0000-0000000014b2', '[{"title": "", "watched_on": "2026-01-01"}]'::jsonb)$$,
  '22023',
  null,
  'every movie needs a title'
);

select throws_ok(
  $$select public.import_my_watch_events('00000000-0000-0000-0000-0000000014b2', '[{"title": "Ran", "watched_on": "someday"}]'::jsonb)$$,
  '22023',
  null,
  'every movie needs a real date'
);

select throws_ok(
  $$select public.import_my_watch_events('00000000-0000-0000-0000-0000000014b2', '[{"title": "Ran", "watched_on": "2026-01-01", "rating": 5}]'::jsonb)$$,
  '22023',
  null,
  'a rating is a thumb, never stars'
);

select throws_ok(
  $$select public.import_my_watch_events('00000000-0000-0000-0000-0000000014b2', (select jsonb_agg(jsonb_build_object('title', 'Ran', 'watched_on', '2026-01-01')) from generate_series(1, 501)))$$,
  '22023',
  null,
  'at most 500 movies a call'
);

select throws_ok(
  $$insert into public.user_watch_events (user_id, source_kind, title, watched_on, import_batch_id) values ('00000000-0000-0000-0000-000000001401', 'manual', 'Ran', '2026-01-01', '00000000-0000-0000-0000-0000000014b3')$$,
  '42501',
  null,
  'nobody writes history entries directly'
);

-- Someone else ----------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000001402","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000001402', true);

select is(
  public.undo_my_watch_import('00000000-0000-0000-0000-0000000014b1'),
  0,
  'undoing someone else''s import removes nothing'
);

select throws_ok(
  $$select public.import_my_watch_events('00000000-0000-0000-0000-0000000014b1', '[{"title": "Ran", "watched_on": "2026-01-01"}]'::jsonb)$$,
  '42501',
  null,
  'nobody adds to someone else''s import'
);

select is(
  (select count(*)::int from public.user_watch_events),
  0,
  'and nobody reads it'
);

-- Undo -----------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000001401","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000001401', true);

select is(
  public.undo_my_watch_import('00000000-0000-0000-0000-0000000014b1'),
  3,
  'undo takes the whole import back out'
);

select is(
  (select array_agg(title order by watched_on)::text from public.user_watch_events),
  '{"Wim Wenders shorts",Heat}',
  'and only the import: what was already here stays'
);

select is(
  (select count(*)::int from public.user_movie_ratings where tmdb_id = 666277),
  0,
  'a rating the import brought goes with its movie'
);

select is(
  (select rating from public.user_movie_ratings where tmdb_id = 949),
  2::smallint,
  'and a rating given here stays'
);

-- A late try of an undone import --------------------------------------------

select throws_ok(
  $$select public.import_my_watch_events('00000000-0000-0000-0000-0000000014b1', '[{"title": "Past Lives", "watched_on": "2026-12-20", "tmdb_id": 666277}]'::jsonb)$$,
  'P0001',
  'That import was undone. Import the file again.',
  'a late try of an undone import saves nothing'
);

select is(
  public.import_my_watch_events('00000000-0000-0000-0000-0000000014b2', '[{"title": "Past Lives", "watched_on": "2026-12-20", "tmdb_id": 666277}]'::jsonb),
  '{"imported": 1, "skipped": 0}'::jsonb,
  'importing the file again is a new import, and works'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000001402","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000001402', true);
select public.undo_my_watch_import('00000000-0000-0000-0000-0000000014b2');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000001401","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000001401', true);
select is(
  public.import_my_watch_events('00000000-0000-0000-0000-0000000014b2', '[{"title": "Heat", "watched_on": "2020-01-01", "tmdb_id": 949}]'::jsonb),
  '{"imported": 1, "skipped": 0}'::jsonb,
  'someone else undoing an import that is not theirs does not stop it'
);

select * from finish();
rollback;
