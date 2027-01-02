begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(18);

insert into auth.users (id, email)
values
  ('00000000-0000-0000-0000-000000002001', 'rec-scott@example.com'),
  ('00000000-0000-0000-0000-000000002002', 'rec-jordan@example.com');
insert into public.profiles (id, email, display_name)
values
  ('00000000-0000-0000-0000-000000002001', 'rec-scott@example.com', 'Scott'),
  ('00000000-0000-0000-0000-000000002002', 'rec-jordan@example.com', 'Jordan');

create function pg_temp.act_as(p_name text) returns void
language sql security definer as $$
  select set_config(
    'request.jwt.claims',
    json_build_object('sub', u.id, 'email', u.email, 'role', 'authenticated')::text,
    true
  ) from auth.users u where u.email = 'rec-' || p_name || '@example.com';
$$;

select ok(not has_function_privilege('anon', 'public.create_movie_recommendation(bigint, text)', 'execute'),
  'someone signed out cannot make a link');
select ok(has_function_privilege('anon', 'public.get_movie_recommendation(text)', 'execute'),
  'someone signed out can open one');
select ok(has_function_privilege('service_role', 'public.get_movie_recommendation(text)', 'execute'),
  'the server can read one for the message preview');

set local role authenticated;
select pg_temp.act_as('scott');

create temp table links as
  select 'why'::text as label, public.create_movie_recommendation(655, E'  The phone booth.\n') as token;
grant select on links to anon;
insert into links select 'bare', public.create_movie_recommendation(655, '   ');

select ok((select char_length(token) = 32 from links where label = 'why'), 'the token is long enough not to guess');
select is(public.create_movie_recommendation(655, 'The phone booth.'), (select token from links where label = 'why'),
  'the same words about the same movie are the same link');
select is(public.create_movie_recommendation(655, null), (select token from links where label = 'bare'),
  'and so is no note, however it was left empty');
select isnt(public.create_movie_recommendation(656, 'The phone booth.'), (select token from links where label = 'why'),
  'another movie is another link');

select throws_ok('select * from public.movie_recommendations', '42501', null, 'the links themselves are sealed');
select throws_ok('select public.create_movie_recommendation(-7, null)', '22023', null, 'a custom title cannot be recommended');
select throws_ok('select public.create_movie_recommendation(null, null)', '22023', null, 'nor can no movie');
select throws_ok($$select public.create_movie_recommendation(655, repeat('a', 301))$$, '22023', null, 'a note has a limit');
select lives_ok($$select public.create_movie_recommendation(655, repeat('a', 300))$$, 'up to and including it');

select pg_temp.act_as('jordan');
select isnt(public.create_movie_recommendation(655, 'The phone booth.'), (select token from links where label = 'why'),
  'someone else saying the same thing gets their own link');

-- Anyone holding it, signed in or not.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is(
  public.get_movie_recommendation((select token from links where label = 'why')),
  '{"tmdb_id": 655, "note": "The phone booth.", "from_name": "Scott"}'::jsonb,
  'a link answers the movie, the note and the name, and nothing else'
);
select is(public.get_movie_recommendation('nope'), null, 'an unknown link answers nothing');
select is(public.get_movie_recommendation(null), null, 'nor does a missing one');

-- The daily limit.
set local role authenticated;
select pg_temp.act_as('jordan');
do $$ begin
  for i in 1..49 loop perform public.create_movie_recommendation(1000 + i, null); end loop;
end $$;
select throws_ok('select public.create_movie_recommendation(2000, null)', 'P0001', null, 'a fifty-first in a day is refused');

reset role;
delete from auth.users where email = 'rec-scott@example.com';
select is((select count(*)::int from public.movie_recommendations where user_id = '00000000-0000-0000-0000-000000002001'), 0,
  'deleting the account takes its links with it');

select * from finish();
rollback;
