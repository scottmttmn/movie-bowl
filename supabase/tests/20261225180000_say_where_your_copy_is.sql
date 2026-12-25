begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(13);

insert into auth.users (id, email)
values
  ('00000000-0000-0000-0000-000000001401', 'scott@example.com'),
  ('00000000-0000-0000-0000-000000001402', 'robin@example.com');

insert into public.profiles (id, email, display_name, streaming_services)
values
  ('00000000-0000-0000-0000-000000001401', 'scott@example.com', 'Scott', array['Netflix']),
  ('00000000-0000-0000-0000-000000001402', 'robin@example.com', 'Robin', array['Max']);

select ok(
  has_function_privilege('authenticated', 'public.set_my_movie_copy_place(bigint, text)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.set_my_movie_copy_place(bigint, text)', 'EXECUTE'),
  'only signed-in people can say where a copy is'
);

select ok(
  not has_table_privilege('authenticated', 'public.user_owned_movies', 'UPDATE')
    and not has_column_privilege('authenticated', 'public.user_owned_movies', 'place', 'UPDATE'),
  'and only through the function'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000001402","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000001402', true);
select public.set_my_movie_owned(1793, true);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000001401","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000001401', true);
select public.set_my_movie_owned(1793, true);

select is(
  (select place from public.user_owned_movies where tmdb_id = 1793),
  null,
  'a mark says nothing about where until asked'
);

select is(
  public.set_my_movie_copy_place(1793, 'apple_tv'),
  array['Netflix', 'I have it'],
  'saying where returns the services as saved'
);

select is(
  (select place from public.user_owned_movies where tmdb_id = 1793),
  'apple_tv',
  'and keeps the answer'
);

select public.set_my_movie_owned(1793, true);
select is(
  (select place from public.user_owned_movies where tmdb_id = 1793),
  'apple_tv',
  'marking the movie again leaves the answer alone'
);

select throws_ok(
  $$select public.set_my_movie_copy_place(1793, 'laserdisc')$$,
  '23514',
  null,
  'only the four places are kept'
);

select throws_ok(
  $$select public.set_my_movie_copy_place(-7, 'disc')$$,
  '22023',
  null,
  'a custom title has no copy to place'
);

select public.set_my_movie_copy_place(1793, null);
select is(
  (select array_agg(coalesce(place, 'unsaid')) from public.user_owned_movies where tmdb_id = 1793),
  array['unsaid'],
  'taking the answer back keeps the mark'
);

select public.set_my_movie_copy_place(655, null);
select is(
  (select count(*)::int from public.user_owned_movies where tmdb_id = 655),
  0,
  'taking back an answer never given marks nothing'
);

select public.set_my_movie_copy_place(655, 'disc');
select is(
  (select place from public.user_owned_movies where tmdb_id = 655),
  'disc',
  'naming a place marks a movie whose mark had come off'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000001402","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000001402', true);

select is(
  (select array_agg(coalesce(place, 'unsaid')) from public.user_owned_movies),
  array['unsaid'],
  'none of it touches Robin''s mark on the same movie, and Robin sees only their own'
);

select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '', true);
select throws_ok(
  $$select public.set_my_movie_copy_place(1793, 'disc')$$,
  '42501',
  null,
  'no account, no answer'
);

select * from finish();
rollback;
