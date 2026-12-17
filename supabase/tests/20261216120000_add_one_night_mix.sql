begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(43);

-- Scott owns Friday Night, with Jordan. Sam shares a bowl with Riley and keeps
-- one of their own; Casey belongs to none of it.
insert into auth.users (id, email)
values
  ('00000000-0000-0000-0000-000000001601', 'mix-scott@example.com'),
  ('00000000-0000-0000-0000-000000001602', 'mix-jordan@example.com'),
  ('00000000-0000-0000-0000-000000001603', 'mix-sam@example.com'),
  ('00000000-0000-0000-0000-000000001604', 'mix-riley@example.com'),
  ('00000000-0000-0000-0000-000000001605', 'mix-casey@example.com');

insert into public.profiles (id, email, display_name)
select id, email, initcap(split_part(split_part(email, '@', 1), '-', 2))
from auth.users where email like 'mix-%@example.com';

create function pg_temp.act_as(p_user uuid) returns void
language sql as $$
  select set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text,
    true
  );
$$;

insert into public.bowls (id, name, owner_id, kind)
values
  ('10000000-0000-0000-0000-000000001601', 'Friday Night', '00000000-0000-0000-0000-000000001601', 'movies'),
  ('10000000-0000-0000-0000-000000001602', 'Sam & Riley', '00000000-0000-0000-0000-000000001603', 'movies'),
  ('10000000-0000-0000-0000-000000001603', 'Sci-fi Club', '00000000-0000-0000-0000-000000001603', 'movies');

insert into public.bowl_members (bowl_id, user_id, role)
values
  ('10000000-0000-0000-0000-000000001601', '00000000-0000-0000-0000-000000001601', 'Owner'),
  ('10000000-0000-0000-0000-000000001601', '00000000-0000-0000-0000-000000001602', 'Member'),
  ('10000000-0000-0000-0000-000000001602', '00000000-0000-0000-0000-000000001603', 'Owner'),
  ('10000000-0000-0000-0000-000000001602', '00000000-0000-0000-0000-000000001604', 'Member'),
  ('10000000-0000-0000-0000-000000001603', '00000000-0000-0000-0000-000000001603', 'Owner');

insert into public.bowl_movies (id, bowl_id, tmdb_id, title, added_by, note, added_at)
values
  -- Friday Night already has Heat.
  ('20000000-0000-0000-0000-000000001601', '10000000-0000-0000-0000-000000001601', 1602, 'Heat', '00000000-0000-0000-0000-000000001601', null, now() - interval '9 days'),
  -- Sam & Riley: two of Sam's, a wish of Sam's, and one of Riley's.
  ('20000000-0000-0000-0000-000000001602', '10000000-0000-0000-0000-000000001602', 1601, 'Dune', '00000000-0000-0000-0000-000000001603', 'for Riley', now() - interval '8 days'),
  ('20000000-0000-0000-0000-000000001603', '10000000-0000-0000-0000-000000001602', 1602, 'Heat', '00000000-0000-0000-0000-000000001603', null, now() - interval '7 days'),
  ('20000000-0000-0000-0000-000000001604', '10000000-0000-0000-0000-000000001602', -1601, 'Something cozy', '00000000-0000-0000-0000-000000001603', null, now() - interval '6 days'),
  ('20000000-0000-0000-0000-000000001605', '10000000-0000-0000-0000-000000001602', 1603, 'Notting Hill', '00000000-0000-0000-0000-000000001604', null, now() - interval '5 days'),
  -- Sci-fi Club: Dune again, and Alien.
  ('20000000-0000-0000-0000-000000001606', '10000000-0000-0000-0000-000000001603', 1601, 'Dune', '00000000-0000-0000-0000-000000001603', null, now() - interval '4 days'),
  ('20000000-0000-0000-0000-000000001607', '10000000-0000-0000-0000-000000001603', 1604, 'Alien', '00000000-0000-0000-0000-000000001603', null, now() - interval '3 days');

create function pg_temp.copy_of(p_title text) returns uuid
language sql as $$
  select id from public.bowl_movies
  where bowl_id = '10000000-0000-0000-0000-000000001601'
    and mix_guest_id is not null and drawn_at is null and title = p_title;
$$;

create function pg_temp.history(p_user uuid, p_title text) returns bigint
language sql as $$
  select count(*) from public.user_watch_events where user_id = p_user and title = p_title;
$$;

select ok(
  has_function_privilege('authenticated', 'public.join_bowl_mix(text, uuid[])', 'execute')
    and has_function_privilege('authenticated', 'public.settle_bowl_mix_draw(uuid, uuid[])', 'execute')
    and has_function_privilege('authenticated', 'public.get_bowl_mix(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.get_bowl_mix_link(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.join_bowl_mix(text, uuid[])', 'execute')
    and not has_function_privilege('authenticated', 'public._purge_bowl_mix(uuid)', 'execute'),
  'only signed-in people reach the mix, and nobody reaches its cleanup directly'
);

set local role authenticated;

-- The code.
select pg_temp.act_as('00000000-0000-0000-0000-000000001605');
select throws_ok(
  $$ select * from public.get_bowl_mix_link('10000000-0000-0000-0000-000000001601') $$,
  '42501', null, 'someone outside the bowl cannot show its code'
);

select pg_temp.act_as('00000000-0000-0000-0000-000000001601');
create temporary table mix_code on commit drop as
select token from public.get_bowl_mix_link('10000000-0000-0000-0000-000000001601');
grant select on mix_code to authenticated;

select is(
  (select token from public.get_bowl_mix_link('10000000-0000-0000-0000-000000001601')),
  (select token from mix_code),
  'asking twice shows the same code'
);

select pg_temp.act_as('00000000-0000-0000-0000-000000001603');
select results_eq(
  $$ select bowl_name, host_name, is_member, joined_bowl_ids from public.get_bowl_mix_invite((select token from mix_code)) $$,
  $$ values ('Friday Night'::text, 'Scott'::text, false, null::uuid[]) $$,
  'the friend sees whose bowl it is'
);

select throws_ok(
  $$ select * from public.get_bowl_mix_invite('not-a-code') $$,
  'P0001', 'This code has expired. Ask for a new one.', 'an unknown code says so'
);

-- Joining.
select pg_temp.act_as('00000000-0000-0000-0000-000000001602');
select throws_ok(
  $$ select public.join_bowl_mix((select token from mix_code), array['10000000-0000-0000-0000-000000001601'::uuid]) $$,
  'P0001', 'You''re already in this bowl.', 'a member has nothing to bring'
);

select pg_temp.act_as('00000000-0000-0000-0000-000000001605');
select throws_ok(
  $$ select public.join_bowl_mix((select token from mix_code), array['10000000-0000-0000-0000-000000001602'::uuid]) $$,
  '42501', null, 'nobody can bring a bowl they are not in'
);

select pg_temp.act_as('00000000-0000-0000-0000-000000001603');
select throws_ok(
  $$ select public.join_bowl_mix((select token from mix_code), '{}') $$,
  '22023', null, 'bringing no bowls is refused'
);

select is(
  public.join_bowl_mix(
    (select token from mix_code),
    array['10000000-0000-0000-0000-000000001602', '10000000-0000-0000-0000-000000001603']::uuid[]
  ),
  3,
  'Sam brings Dune once, Alien and the wish, and not Heat, which the bowl has'
);

reset role;

select ok(pg_temp.copy_of('Notting Hill') is null, 'Riley''s movie stays home');
select is(
  (select note from public.bowl_movies where id = pg_temp.copy_of('Dune')),
  null, 'notes stay home'
);
select is(
  (select cardinality(mix_source_movie_ids) from public.bowl_movies where id = pg_temp.copy_of('Dune')),
  2, 'the copy remembers both of Sam''s Dunes'
);
select is(
  (select added_by_name from public.bowl_movies where id = pg_temp.copy_of('Alien')),
  'Sam', 'and carries Sam''s name'
);

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000001603');
select is(
  public.join_bowl_mix((select token from mix_code), array['10000000-0000-0000-0000-000000001602', '10000000-0000-0000-0000-000000001603']::uuid[]),
  3, 'joining again replaces what came rather than doubling it'
);

-- The bowl's people see who is visiting; nobody else does.
select pg_temp.act_as('00000000-0000-0000-0000-000000001605');
select throws_ok(
  $$ select * from public.get_bowl_mix('10000000-0000-0000-0000-000000001601') $$,
  '42501', null, 'an outsider cannot see who is visiting'
);

select pg_temp.act_as('00000000-0000-0000-0000-000000001602');
select results_eq(
  $$ select display_name, movie_count from public.get_bowl_mix('10000000-0000-0000-0000-000000001601') $$,
  $$ values ('Sam'::text, 3) $$,
  'a member sees Sam and Sam''s three movies'
);

-- Scott draws Sam's Dune with only Sam from Sam & Riley here.
select pg_temp.act_as('00000000-0000-0000-0000-000000001601');
select lives_ok(
  $$ select public.draw_bowl_movie(pg_temp.copy_of('Dune'), 'UTC') $$,
  'a friend''s movie draws like any other'
);

create temporary table drawn_dune on commit drop as
select id from public.bowl_movies
where bowl_id = '10000000-0000-0000-0000-000000001601' and title = 'Dune' and drawn_at is not null;
grant select on drawn_dune to authenticated;

select pg_temp.act_as('00000000-0000-0000-0000-000000001602');
select is(
  public.settle_bowl_mix_draw((select id from drawn_dune), '{}'),
  0, 'only the person who drew settles it'
);

select pg_temp.act_as('00000000-0000-0000-0000-000000001601');
select is(public.settle_bowl_mix_draw((select id from drawn_dune), '{}'), 1, 'Sam gets the draw');
select is(public.settle_bowl_mix_draw((select id from drawn_dune), '{}'), 0, 'and only once');

reset role;

select is(pg_temp.history('00000000-0000-0000-0000-000000001603', 'Dune'), 1::bigint, 'it is in Sam''s Watch History');
select is(pg_temp.history('00000000-0000-0000-0000-000000001602', 'Dune'), 1::bigint, 'and the members''');
select is(
  (select count(*) from public.bowl_movies where title = 'Dune' and bowl_id <> '10000000-0000-0000-0000-000000001601' and drawn_at is null),
  2::bigint, 'one of Sam & Riley''s people was here, so their bowls keep Dune'
);
select ok(
  (select expires_at > now() + interval '29 minutes' from public.bowl_mix_guests where user_id = '00000000-0000-0000-0000-000000001603'),
  'the draw keeps the friends 30 minutes more'
);

-- Riley comes too, and Riley's movie is drawn: two of Sam & Riley's here.
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000001604');
select is(
  public.join_bowl_mix((select token from mix_code), array['10000000-0000-0000-0000-000000001602']::uuid[]),
  1, 'Riley brings Notting Hill, and nothing of Sam''s'
);

select pg_temp.act_as('00000000-0000-0000-0000-000000001601');
create temporary table drawn_hill on commit drop as
select pg_temp.copy_of('Notting Hill') as id;
grant select on drawn_hill to authenticated;
select public.draw_bowl_movie((select id from drawn_hill), 'UTC');
select is(public.settle_bowl_mix_draw((select id from drawn_hill), '{}'), 2, 'Sam and Riley both get it');

reset role;

select ok(
  (select drawn_at is not null from public.bowl_movies where id = '20000000-0000-0000-0000-000000001605'),
  'with two of them here it leaves Sam & Riley''s bowl'
);
select is(
  (select count(*) from public.bowl_draw_events
   where bowl_id = '10000000-0000-0000-0000-000000001602' and title = 'Notting Hill' and mix_parent_event_id is not null),
  1::bigint, 'and shows in that bowl''s Watched'
);
select is(pg_temp.history('00000000-0000-0000-0000-000000001604', 'Notting Hill'), 1::bigint, 'with one history row for Riley, not two');

-- Riley's bowl holds its half of the draw, but it goes back from Friday
-- Night: everyone's history hangs off that one.
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000001604');
select throws_ok(
  format('select public.return_bowl_draw_to_bowl(%L)', (
    select id from public.bowl_draw_events
    where bowl_id = '10000000-0000-0000-0000-000000001602' and mix_parent_event_id is not null
  )),
  'P0001', 'Put this one back from the bowl it was drawn in.',
  'the friend''s bowl cannot put back only its half'
);
reset role;

-- Putting it back undoes it everywhere, without landing it in Friday Night.
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000001601');
select public.return_bowl_draw_to_bowl(
  (select id from public.bowl_draw_events where source_bowl_movie_id = (select id from drawn_hill))
);
reset role;

select is(
  (select count(*) from public.bowl_movies where bowl_id = '10000000-0000-0000-0000-000000001601' and title = 'Notting Hill' and drawn_at is null),
  0::bigint, 'a friend''s movie put back does not stay in the host bowl'
);
select is(
  (select count(*) from public.bowl_movies where bowl_id = '10000000-0000-0000-0000-000000001602' and title = 'Notting Hill' and drawn_at is null),
  1::bigint, 'it goes back into Sam & Riley''s bowl'
);
select is(pg_temp.history('00000000-0000-0000-0000-000000001604', 'Notting Hill'), 0::bigint, 'and off Riley''s history');

-- The code lapses while Sam is still visiting: Sam's page still opens, to
-- take the movies back, but nobody can join through it.
update public.bowl_mix_links set expires_at = now() - interval '1 minute';
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000001603');
select is(
  (select bowl_name from public.get_bowl_mix_invite((select token from mix_code))),
  'Friday Night', 'a friend still visiting can open the page after the code lapses'
);
select pg_temp.act_as('00000000-0000-0000-0000-000000001605');
select throws_ok(
  format('select * from public.get_bowl_mix_invite(%L)', (select token from mix_code)),
  'P0001', 'This code has expired. Ask for a new one.', 'nobody else can'
);
reset role;
update public.bowl_mix_links set expires_at = now() + interval '30 minutes';

-- Sam marked away for Alien gets nothing.
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000001601');
create temporary table drawn_alien on commit drop as
select pg_temp.copy_of('Alien') as id;
grant select on drawn_alien to authenticated;
select public.draw_bowl_movie((select id from drawn_alien), 'UTC');
select public.settle_bowl_mix_draw((select id from drawn_alien), array['00000000-0000-0000-0000-000000001603'::uuid]);
reset role;
select is(pg_temp.history('00000000-0000-0000-0000-000000001603', 'Alien'), 0::bigint, 'a friend marked away does not get the draw');

-- Their evening ends: the copy cannot be drawn, and the next read clears it.
update public.bowl_mix_guests set expires_at = now() - interval '1 minute';
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000001601');
select throws_ok(
  format('select public.draw_bowl_movie(%L, %L)', pg_temp.copy_of('Something cozy'), 'UTC'),
  'P0001', 'This movie is no longer available to draw.', 'a friend gone home takes their movies'
);
select is(
  (select count(*) from public.get_bowl_mix('10000000-0000-0000-0000-000000001601')),
  0::bigint, 'and the bowl''s next read clears them'
);
reset role;
select is(
  (select count(*) from public.bowl_movies where bowl_id = '10000000-0000-0000-0000-000000001601' and mix_guest_id is not null and drawn_at is null),
  0::bigint, 'leaving the drawn ones as history'
);

-- Only join_bowl_mix marks a friend's copy: Scott cannot forge one through
-- the table to reach into Sam's bowls.
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000001601');
select throws_ok(
  $$ insert into public.bowl_movies (bowl_id, tmdb_id, title, added_by, mix_guest_id, mix_source_movie_ids)
     values ('10000000-0000-0000-0000-000000001601', 1609, 'Forged', '00000000-0000-0000-0000-000000001601',
             '00000000-0000-0000-0000-000000001603', array['20000000-0000-0000-0000-000000001606']::uuid[]) $$,
  '42501', 'Only a friend bringing their movies can mark a visiting slip.',
  'nobody marks a slip as a friend''s through the table'
);
reset role;

-- A friend's bowl deleted after the draw: putting it back still undoes the
-- rest. Sam and Riley bring their movies again and Dune is drawn with both.
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000001603');
select public.join_bowl_mix((select token from mix_code), array['10000000-0000-0000-0000-000000001602']::uuid[]);
select pg_temp.act_as('00000000-0000-0000-0000-000000001604');
select public.join_bowl_mix((select token from mix_code), array['10000000-0000-0000-0000-000000001602']::uuid[]);
select pg_temp.act_as('00000000-0000-0000-0000-000000001601');
create temporary table drawn_cozy on commit drop as
select pg_temp.copy_of('Something cozy') as id;
grant select on drawn_cozy to authenticated;
select public.draw_bowl_movie((select id from drawn_cozy), 'UTC');
select public.settle_bowl_mix_draw((select id from drawn_cozy), '{}');
reset role;
update public.bowl_draw_events set bowl_id = null
where mix_parent_event_id = (select id from public.bowl_draw_events where source_bowl_movie_id = (select id from drawn_cozy));
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000001601');
select lives_ok(
  format('select public.return_bowl_draw_to_bowl(%L)', (select id from public.bowl_draw_events where source_bowl_movie_id = (select id from drawn_cozy))),
  'a deleted friend''s bowl does not stop the put back'
);
reset role;

-- A bowl nearly full: the draw takes at most 500 candidates, so a friend
-- brings only what fits.
insert into public.bowls (id, name, owner_id, kind)
values ('10000000-0000-0000-0000-000000001604', 'Big Night', '00000000-0000-0000-0000-000000001602', 'movies');
insert into public.bowl_members (bowl_id, user_id, role)
values ('10000000-0000-0000-0000-000000001604', '00000000-0000-0000-0000-000000001602', 'Owner');
insert into public.bowl_movies (bowl_id, tmdb_id, title, added_by)
select '10000000-0000-0000-0000-000000001604', 900000 + n, 'Filler ' || n, '00000000-0000-0000-0000-000000001602'
from generate_series(1, 499) as n;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000001602');
create temporary table big_code on commit drop as
select token from public.get_bowl_mix_link('10000000-0000-0000-0000-000000001604');
grant select on big_code to authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000001603');
select is(
  public.join_bowl_mix((select token from big_code), array['10000000-0000-0000-0000-000000001603']::uuid[]),
  1, 'a friend brings only what keeps the bowl within the draw''s 500'
);
reset role;
select is(
  (select count(*) from public.bowl_movies where bowl_id = '10000000-0000-0000-0000-000000001604' and drawn_at is null),
  500::bigint, 'leaving the bowl at 500'
);

select * from finish();
rollback;
