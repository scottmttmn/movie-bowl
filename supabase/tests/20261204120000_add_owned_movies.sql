begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);

-- Scott has Netflix and Max; Robin has nothing saved yet.
insert into auth.users (id, email)
values
  ('00000000-0000-0000-0000-000000001301', 'scott@example.com'),
  ('00000000-0000-0000-0000-000000001302', 'robin@example.com');

insert into public.profiles (id, email, display_name, streaming_services)
values
  ('00000000-0000-0000-0000-000000001301', 'scott@example.com', 'Scott', array['Netflix', 'Max']),
  ('00000000-0000-0000-0000-000000001302', 'robin@example.com', 'Robin', null);

-- Grants ------------------------------------------------------------------

select ok(
  (select relrowsecurity from pg_class where oid = 'public.user_owned_movies'::regclass),
  'marks have RLS enabled'
);

select ok(
  has_table_privilege('authenticated', 'public.user_owned_movies', 'SELECT')
    and not has_table_privilege('authenticated', 'public.user_owned_movies', 'INSERT')
    and not has_table_privilege('authenticated', 'public.user_owned_movies', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.user_owned_movies', 'DELETE')
    and not has_table_privilege('anon', 'public.user_owned_movies', 'SELECT'),
  'signed-in people read marks but only write through the function; anonymous visitors do neither'
);

select ok(
  has_function_privilege('authenticated', 'public.set_my_movie_owned(bigint, boolean)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.set_my_movie_owned(bigint, boolean)', 'EXECUTE'),
  'only signed-in people can mark a movie'
);

-- Marking ------------------------------------------------------------------

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000001301","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000001301', true);

select is(
  public.set_my_movie_owned(1793, true),
  array['Netflix', 'Max', 'I have it'],
  'the first mark puts "I have it" at the end of Scott''s services'
);

select is(
  public.set_my_movie_owned(655, true),
  array['Netflix', 'Max', 'I have it'],
  'a second mark does not add it twice'
);

select is(
  public.set_my_movie_owned(655, true),
  array['Netflix', 'Max', 'I have it'],
  'marking a movie again changes nothing'
);

select is(
  (select array_agg(tmdb_id order by tmdb_id) from public.user_owned_movies),
  array[655, 1793]::bigint[],
  'Scott reads his two marks'
);

select throws_ok(
  $$select public.set_my_movie_owned(-7, true)$$,
  '22023',
  null,
  'a custom title cannot be marked'
);

select throws_ok(
  $$insert into public.user_owned_movies (user_id, tmdb_id) values ('00000000-0000-0000-0000-000000001302', 42)$$,
  '42501',
  null,
  'no one writes the table directly, least of all someone else''s row'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000001302","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000001302', true);

select is(
  (select count(*)::int from public.user_owned_movies),
  0,
  'Robin cannot read Scott''s marks'
);

select is(
  public.set_my_movie_owned(1793, true),
  array['I have it'],
  'a person with no saved services gets the one'
);

select is(
  public.set_my_movie_owned(655, false),
  array['I have it'],
  'unmarking a movie Robin never marked touches nothing of Scott''s'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000001301","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000001301', true);

select is(
  public.set_my_movie_owned(655, false),
  array['Netflix', 'Max', 'I have it'],
  'taking a mark off leaves the service where it was'
);

select is(
  (select array_agg(tmdb_id) from public.user_owned_movies),
  array[1793]::bigint[],
  'and removes only that mark'
);

select * from finish();
rollback;
