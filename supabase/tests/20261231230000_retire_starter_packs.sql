begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000b01', 'remove-owner@example.com'),
  ('00000000-0000-0000-0000-000000000b02', 'remove-member@example.com'),
  ('00000000-0000-0000-0000-000000000b03', 'remove-outsider@example.com');

insert into public.profiles (id, email)
select id, email from auth.users
where id::text like '00000000-0000-0000-0000-000000000b0%';

insert into public.bowls (id, name, owner_id) values
  ('10000000-0000-0000-0000-000000000b01', 'No Packs', '00000000-0000-0000-0000-000000000b01');

insert into public.bowl_members (bowl_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000b01', 'Owner'),
  ('10000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000b02', 'Member');

insert into public.bowl_movies (id, bowl_id, added_by, tmdb_id, title, drawn_at) values
  ('20000000-0000-0000-0000-000000000b01', '10000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000b02', 61001, 'Memento', null),
  ('20000000-0000-0000-0000-000000000b02', '10000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000b01', 61002, 'Insomnia', null),
  ('20000000-0000-0000-0000-000000000b03', '10000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000b02', 61003, 'The Prestige', now());

select hasnt_function('public', 'install_bowl_starter_pack', 'a pack can no longer be poured in');
select hasnt_function('public', 'remove_bowl_starter_pack', 'nor taken out');
select hasnt_function('public', 'claim_bowl_starter_pack_movie', 'nor claimed from');
select hasnt_function('public', '_starter_pack_movie_row', 'and their helper is gone with them');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000b02","role":"authenticated"}', true);

-- The columns are still there until a later migration, so their guard is too.
select throws_ok(
  $$ insert into public.bowl_movies (bowl_id, added_by, tmdb_id, title, claimed_from_starter_pack, claimed_from_starter_pack_name)
     values ('10000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000b02', 61009, 'Forged', 'nolan-2000s', 'Nolan') $$,
  '42501',
  null,
  'a member cannot insert a title that claims to come from a pack'
);

-- Removing a title of your own.
select throws_ok(
  $$ select public.remove_own_bowl_movie('10000000-0000-0000-0000-000000000b01', '20000000-0000-0000-0000-000000000b02') $$,
  'P0001',
  'This movie is no longer available to remove.',
  'a member cannot remove someone else''s title'
);
select throws_ok(
  $$ select public.remove_own_bowl_movie('10000000-0000-0000-0000-000000000b01', '20000000-0000-0000-0000-000000000b03') $$,
  'P0001',
  'This movie is no longer available to remove.',
  'nor their own once it is drawn'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000b01","role":"authenticated"}', true);
select throws_ok(
  $$ select public.remove_own_bowl_movie('10000000-0000-0000-0000-000000000b01', '20000000-0000-0000-0000-000000000b01') $$,
  'P0001',
  'This movie is no longer available to remove.',
  'the owner cannot remove a member''s title through this path'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000b03","role":"authenticated"}', true);
select throws_ok(
  $$ select public.remove_own_bowl_movie('10000000-0000-0000-0000-000000000b01', '20000000-0000-0000-0000-000000000b01') $$,
  '42501',
  null,
  'someone outside the bowl cannot call it'
);

select set_config('request.jwt.claims', '', true);
select throws_ok(
  $$ select public.remove_own_bowl_movie('10000000-0000-0000-0000-000000000b01', '20000000-0000-0000-0000-000000000b01') $$,
  '42501',
  null,
  'nor someone signed out'
);
select ok(
  not has_function_privilege('anon', 'public.remove_own_bowl_movie(uuid, uuid)', 'execute'),
  'and anon cannot execute it'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000b02","role":"authenticated"}', true);
select is(
  public.remove_own_bowl_movie('10000000-0000-0000-0000-000000000b01', '20000000-0000-0000-0000-000000000b01') ->> 'id',
  '20000000-0000-0000-0000-000000000b01',
  'a member removes their own undrawn title'
);

reset role;
select ok(
  not exists (select 1 from public.bowl_movies where id = '20000000-0000-0000-0000-000000000b01'),
  'and it is gone'
);
select is(
  (select count(*)::integer from public.bowl_movies where bowl_id = '10000000-0000-0000-0000-000000000b01'),
  2,
  'with everything else left alone'
);

select * from finish();
rollback;
