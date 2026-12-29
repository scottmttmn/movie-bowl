begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);

-- Scott owns Friday Night, with Jordan. Sam is visiting; Casey has no part in it.
insert into auth.users (id, email)
values
  ('00000000-0000-0000-0000-000000002901', 'seen-scott@example.com'),
  ('00000000-0000-0000-0000-000000002902', 'seen-jordan@example.com'),
  ('00000000-0000-0000-0000-000000002903', 'seen-sam@example.com'),
  ('00000000-0000-0000-0000-000000002905', 'seen-casey@example.com');

insert into public.profiles (id, email, display_name)
select id, email, initcap(split_part(split_part(email, '@', 1), '-', 2))
from auth.users where email like 'seen-%@example.com';

create function pg_temp.act_as(p_user uuid) returns void
language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

insert into public.bowls (id, name, owner_id, kind, draw_access_mode)
values ('10000000-0000-0000-0000-000000002901', 'Friday Night', '00000000-0000-0000-0000-000000002901', 'movies', 'all_members');

insert into public.bowl_members (bowl_id, user_id, role)
values
  ('10000000-0000-0000-0000-000000002901', '00000000-0000-0000-0000-000000002901', 'Owner'),
  ('10000000-0000-0000-0000-000000002901', '00000000-0000-0000-0000-000000002902', 'Member');

insert into public.bowl_movies (bowl_id, tmdb_id, title, release_date, added_by, starter_pack)
values
  ('10000000-0000-0000-0000-000000002901', 2901, 'Heat', '1995-12-15', '00000000-0000-0000-0000-000000002901', null),
  ('10000000-0000-0000-0000-000000002901', 2902, 'Moonstruck', '1987-12-16', '00000000-0000-0000-0000-000000002902', null),
  ('10000000-0000-0000-0000-000000002901', 2903, 'Arrival', '2016-11-11', '00000000-0000-0000-0000-000000002901', null),
  ('10000000-0000-0000-0000-000000002901', 2904, 'Alien', '1979-05-25', '00000000-0000-0000-0000-000000002902', null),
  ('10000000-0000-0000-0000-000000002901', 2905, 'Suspiria', '2018-10-26', '00000000-0000-0000-0000-000000002902', null),
  ('10000000-0000-0000-0000-000000002901', -2906, 'Something Cozy', null, '00000000-0000-0000-0000-000000002902', null);

insert into public.user_watch_events (user_id, source_kind, tmdb_id, title, release_date, watched_on)
values
  -- Scott's own viewing of Scott's own slip.
  ('00000000-0000-0000-0000-000000002901', 'manual', 2901, 'Heat', '1995-12-15', current_date - 10),
  -- Scott saw Jordan's Moonstruck, exactly a year ago; Alien was before that.
  ('00000000-0000-0000-0000-000000002901', 'manual', 2902, 'Moonstruck', '1987-12-16', (current_date - interval '1 year')::date),
  ('00000000-0000-0000-0000-000000002901', 'manual', 2904, 'Alien', '1979-05-25', (current_date - interval '1 year')::date - 1),
  -- Typed by hand: the other Suspiria, and one with only its name to go by.
  ('00000000-0000-0000-0000-000000002901', 'manual', null, 'Suspiria', '1977-02-01', current_date - 5),
  ('00000000-0000-0000-0000-000000002901', 'manual', null, ' something cozy ', null, current_date - 5),
  -- Sam saw Arrival, without a TMDB id. Casey saw everything and is not here.
  ('00000000-0000-0000-0000-000000002903', 'manual', null, 'Arrival', '2016-11-11', current_date - 20),
  ('00000000-0000-0000-0000-000000002905', 'manual', 2904, 'Alien', '1979-05-25', current_date - 1);

create function pg_temp.skipped(p_away uuid[] default '{}') returns text[]
language sql as $$
  select coalesce(array_agg(m.title order by m.title), '{}')
  from public.get_bowl_mix_seen_movie_ids('10000000-0000-0000-0000-000000002901', p_away) as seen(id)
  join public.bowl_movies m on m.id = seen.id;
$$;

select ok(
  has_function_privilege('authenticated', 'public.get_bowl_mix_seen_movie_ids(uuid, uuid[])', 'execute')
    and not has_function_privilege('anon', 'public.get_bowl_mix_seen_movie_ids(uuid, uuid[])', 'execute'),
  'only signed-in people can ask'
);

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000002901');
select is(pg_temp.skipped(), '{}'::text[], 'with no friend here nothing is answered');

reset role;
insert into public.bowl_mix_guests (bowl_id, user_id, source_bowl_ids, expires_at)
values ('10000000-0000-0000-0000-000000002901', '00000000-0000-0000-0000-000000002903', '{}', now() + interval '30 minutes');

set local role authenticated;
select is(
  pg_temp.skipped(), array['Arrival', 'Moonstruck', 'Something Cozy'],
  'one person here having seen it in the past year is enough, by id or by name'
);
select ok(not ('Heat' = any (pg_temp.skipped())), 'your own viewing leaves your own slip in');
select ok(not ('Alien' = any (pg_temp.skipped())), 'longer than a year ago, or by someone not here, does not count');
select ok(not ('Suspiria' = any (pg_temp.skipped())), 'the same title from another year is another movie');

select is(
  pg_temp.skipped(array['00000000-0000-0000-0000-000000002903']::uuid[]), '{}'::text[],
  'the only friend marked away makes it an ordinary draw'
);
select is(
  pg_temp.skipped(array['00000000-0000-0000-0000-000000002901']::uuid[]),
  array['Arrival', 'Moonstruck', 'Something Cozy'],
  'whoever is drawing is here whatever the list says'
);

select pg_temp.act_as('00000000-0000-0000-0000-000000002902');
select is(
  pg_temp.skipped(array['00000000-0000-0000-0000-000000002901']::uuid[]), array['Arrival'],
  'a member marked away does not count, the owner included'
);

reset role;
insert into public.user_watch_events (user_id, source_kind, tmdb_id, title, watched_on)
values ('00000000-0000-0000-0000-000000002902', 'manual', 2901, 'Heat', current_date);
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000002901');
select ok('Heat' = any (pg_temp.skipped()), 'your own slip goes once someone else here has seen it too');

select pg_temp.act_as('00000000-0000-0000-0000-000000002903');
select throws_ok(
  $$ select * from public.get_bowl_mix_seen_movie_ids('10000000-0000-0000-0000-000000002901', '{}') $$,
  '42501', null, 'the friend visiting cannot ask'
);
select pg_temp.act_as('00000000-0000-0000-0000-000000002905');
select throws_ok(
  $$ select * from public.get_bowl_mix_seen_movie_ids('10000000-0000-0000-0000-000000002901', '{}') $$,
  '42501', null, 'someone outside the bowl cannot ask'
);

reset role;
update public.bowls set draw_access_mode = 'selected_members' where id = '10000000-0000-0000-0000-000000002901';
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000002902');
select throws_ok(
  $$ select * from public.get_bowl_mix_seen_movie_ids('10000000-0000-0000-0000-000000002901', '{}') $$,
  '42501', null, 'a member who may not draw cannot ask'
);

reset role;
update public.bowl_mix_guests set expires_at = now() - interval '1 second';
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000002901');
select is(pg_temp.skipped(), '{}'::text[], 'once the friend''s evening is over nothing is answered');

select * from finish();
rollback;
