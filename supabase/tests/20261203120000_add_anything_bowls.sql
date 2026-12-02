begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(30);

insert into auth.users (id, email)
values
  ('00000000-0000-0000-0000-000000001201', 'anything-owner@example.com'),
  ('00000000-0000-0000-0000-000000001202', 'anything-member@example.com'),
  ('00000000-0000-0000-0000-000000001203', 'anything-outsider@example.com');

insert into public.profiles (id, email)
select id, email from auth.users where email like 'anything-%@example.com';

create function pg_temp.act_as(p_user uuid) returns void
language sql as $$
  select set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text,
    true
  );
$$;

-- Creating: open to every signed-in account, with no setting to turn on

select ok(
  has_function_privilege('authenticated', 'public.create_owned_bowl(uuid, text, text, text)', 'execute'),
  'signed-in callers can create a bowl with an emoji'
);
select ok(
  not has_function_privilege('anon', 'public.create_owned_bowl(uuid, text, text, text)', 'execute'),
  'anonymous callers cannot'
);

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000001201');
select is(
  (select row(b.kind, b.emoji)::text
   from public.create_owned_bowl('10000000-0000-0000-0000-000000001201', 'Date Ideas', 'anything', U&'\+01F4A1') b),
  row('anything', U&'\+01F4A1')::text,
  'any signed-in account creates an anything bowl with its emoji'
);
select is(
  (public.create_owned_bowl('10000000-0000-0000-0000-000000001202', 'Chores', 'anything', null)).emoji,
  U&'\2728',
  'an anything bowl with no emoji gets the default one'
);
select is(
  (public.create_owned_bowl('10000000-0000-0000-0000-000000001203', 'Films', 'movies', U&'\+01F3B2')).emoji,
  null,
  'a movie bowl keeps no emoji, even when one is sent'
);
select is(
  (public.create_owned_bowl('10000000-0000-0000-0000-000000001204', 'Games', 'anything')).emoji,
  U&'\2728',
  'the three-argument form makes an anything bowl too'
);
select throws_ok(
  $$ select public.create_owned_bowl('10000000-0000-0000-0000-000000001205', 'Long', 'anything', repeat('x', 17)) $$,
  '22023',
  'That emoji is too long.',
  'an emoji longer than the table allows is refused'
);
select is(
  (public.create_owned_bowl('10000000-0000-0000-0000-000000001201', 'Date Ideas', 'anything', U&'\+01F3B2')).emoji,
  U&'\+01F4A1',
  'replaying a creation returns the existing bowl, emoji unchanged'
);
select throws_ok(
  $$ update public.bowls set kind = 'movies' where id = '10000000-0000-0000-0000-000000001201' $$,
  '22023',
  'A bowl''s kind cannot change.',
  'an anything bowl stays one'
);
reset role;

select throws_ok(
  $$ update public.bowls set emoji = U&'\+01F3B2' where id = '10000000-0000-0000-0000-000000001203' $$,
  '23514',
  null,
  'the table refuses an emoji on a movie bowl'
);

insert into public.bowl_members (bowl_id, user_id, role)
values ('10000000-0000-0000-0000-000000001201', '00000000-0000-0000-0000-000000001202', 'Member');

-- Slips

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000001202');
select lives_ok(
  $$ insert into public.bowl_movies (id, bowl_id, added_by, tmdb_id, title, cuisine, link, note)
     values ('20000000-0000-0000-0000-000000001201', '10000000-0000-0000-0000-000000001201',
             '00000000-0000-0000-0000-000000001202', -1201, 'Pottery class', 'Out',
             'https://claywork.example/date-night', 'Saw it at the library') $$,
  'a member adds a slip with a tag and a link'
);
select lives_ok(
  $$ insert into public.bowl_movies (bowl_id, added_by, tmdb_id, title)
     values ('10000000-0000-0000-0000-000000001201', '00000000-0000-0000-0000-000000001202', -1202, 'Fondue night') $$,
  'a slip needs neither'
);
reset role;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000001203');
select throws_ok(
  $$ insert into public.bowl_movies (bowl_id, added_by, tmdb_id, title)
     values ('10000000-0000-0000-0000-000000001201', '00000000-0000-0000-0000-000000001203', -1203, 'Sneaky') $$,
  '42501',
  null,
  'someone outside the bowl cannot add to it'
);
reset role;

select throws_ok(
  $$ insert into public.bowl_movies (bowl_id, added_by, tmdb_id, title)
     values ('10000000-0000-0000-0000-000000001201', '00000000-0000-0000-0000-000000001201', 603, 'The Matrix') $$,
  '22023',
  'Anything bowls hold slips, not movies.',
  'a TMDB title cannot land in an anything bowl'
);
select throws_ok(
  $$ insert into public.bowl_movies (bowl_id, added_by, tmdb_id, title, cuisine)
     values ('10000000-0000-0000-0000-000000001203', '00000000-0000-0000-0000-000000001201', -1204, 'Tagged', 'Out') $$,
  '22023',
  'Movie bowls hold movies, not slips.',
  'a tag cannot land in a movie bowl'
);
select throws_ok(
  $$ insert into public.bowl_movies (bowl_id, added_by, tmdb_id, title, link)
     values ('10000000-0000-0000-0000-000000001203', '00000000-0000-0000-0000-000000001201', -1205, 'Heat', 'https://example.com') $$,
  '22023',
  'Movie bowls hold movies, not slips.',
  'a link cannot land in a movie bowl'
);
select throws_ok(
  $$ insert into public.bowl_movies (bowl_id, added_by, tmdb_id, title, link)
     values ('10000000-0000-0000-0000-000000001201', '00000000-0000-0000-0000-000000001201', -1206, 'Click me', 'javascript:alert(1)') $$,
  '23514',
  null,
  'a script link is refused'
);
select throws_ok(
  $$ insert into public.bowl_movies (bowl_id, added_by, tmdb_id, title, link)
     values ('10000000-0000-0000-0000-000000001201', '00000000-0000-0000-0000-000000001201', -1207, 'Data', 'data:text/html,hi') $$,
  '23514',
  null,
  'a data link is refused'
);
select throws_ok(
  $$ insert into public.bowl_movies (bowl_id, added_by, tmdb_id, title, link)
     values ('10000000-0000-0000-0000-000000001201', '00000000-0000-0000-0000-000000001201', -1208, 'Bare', 'https://localhost') $$,
  '23514',
  null,
  'a link with no domain is refused'
);
select throws_ok(
  $$ insert into public.bowl_movies (bowl_id, added_by, tmdb_id, title, link)
     values ('10000000-0000-0000-0000-000000001201', '00000000-0000-0000-0000-000000001201', -1209, 'Long', 'https://example.com/' || repeat('a', 2040)) $$,
  '23514',
  null,
  'a link over 2048 characters is refused'
);

-- The account's bowl list names the kind and the emoji, members included

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000001202');
select is(
  (select row(c->>'kind', c->>'emoji')::text from jsonb_array_elements(public.get_my_bowl_context()->'bowls') c
   where c->>'id' = '10000000-0000-0000-0000-000000001201'),
  row('anything', U&'\+01F4A1')::text,
  'a member sees the anything bowl, its kind and its emoji'
);
reset role;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000001203');
select is(
  (select count(*)::integer from jsonb_array_elements(public.get_my_bowl_context()->'bowls') c
   where c->>'id' = '10000000-0000-0000-0000-000000001201'),
  0,
  'someone outside the bowl does not see it'
);
reset role;

-- Drawing

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000001201');
select lives_ok(
  $$ select public.draw_bowl_movie('20000000-0000-0000-0000-000000001201', 'UTC') $$,
  'the owner draws the slip'
);
reset role;

select is(
  (select row(cuisine, link, note, title)::text from public.bowl_draw_events
   where source_bowl_movie_id = '20000000-0000-0000-0000-000000001201'),
  row('Out', 'https://claywork.example/date-night', 'Saw it at the library', 'Pottery class')::text,
  'the draw event carries the tag, the link and the reason'
);
select is(
  (select count(*)::integer from public.user_watch_events e
   join public.bowl_draw_events d on d.id = e.source_draw_event_id
   where d.source_bowl_movie_id = '20000000-0000-0000-0000-000000001201'),
  0,
  'an anything draw writes no personal watch history'
);

-- Returning

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000001202');
select lives_ok(
  $$ select public.return_bowl_draw_to_bowl(
       (select id from public.bowl_draw_events where source_bowl_movie_id = '20000000-0000-0000-0000-000000001201')) $$,
  'a member returns the drawn slip inside the undo window'
);
reset role;
select is(
  (select row(cuisine, link, note)::text from public.bowl_movies
   where bowl_id = '10000000-0000-0000-0000-000000001201' and drawn_at is null and title = 'Pottery class'),
  row('Out', 'https://claywork.example/date-night', 'Saw it at the library')::text,
  'the returned slip keeps its tag and link'
);

-- Returning is a two-hour undo, for slips as for movies

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000001201');
select lives_ok(
  $$ select public.draw_bowl_movie(
       (select id from public.bowl_movies where bowl_id = '10000000-0000-0000-0000-000000001201'
        and drawn_at is null and title = 'Fondue night'), 'UTC') $$,
  'the owner draws again'
);
reset role;
update public.bowl_draw_events set drawn_at = now() - interval '3 hours'
where bowl_id = '10000000-0000-0000-0000-000000001201' and title = 'Fondue night';
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000001201');
select throws_ok(
  $$ select public.return_bowl_draw_to_bowl(
       (select id from public.bowl_draw_events where bowl_id = '10000000-0000-0000-0000-000000001201'
        and title = 'Fondue night')) $$,
  'P0001',
  'This draw is too old to move back to the bowl. Add the movie again instead.',
  'a slip drawn three hours ago cannot be returned'
);
reset role;

-- Restaurant bowls are gone as a kind

select throws_ok(
  $$ insert into public.bowls (id, owner_id, name, kind)
     values ('10000000-0000-0000-0000-000000001206', '00000000-0000-0000-0000-000000001201', 'Eats', 'restaurants') $$,
  '23514',
  null,
  'no bowl can be a restaurant bowl'
);

select * from finish();
rollback;
