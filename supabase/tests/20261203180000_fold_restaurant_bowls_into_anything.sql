begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(12);

insert into auth.users (id, email)
values ('00000000-0000-0000-0000-000000001301', 'fold-owner@example.com');

insert into public.profiles (id, email)
select id, email from auth.users where email = 'fold-owner@example.com';

create function pg_temp.act_as(p_user uuid) returns void
language sql as $$
  select set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text,
    true
  );
$$;

-- Google leaves nothing behind

-- Kept for one release so a tab still on the old client keeps loading.
select has_column('public', 'bowl_movies', 'place_id', 'slips keep the retired place column for older clients');
select has_column('public', 'bowl_draw_events', 'place_id', 'draws keep the retired place column for older clients');
select has_column('public', 'bowl_draw_events', 'return_until', 'draws keep the retired deadline column for older clients');
select has_column('public', 'profiles', 'restaurant_bowls_enabled', 'profiles keep the retired switch for older clients');
select hasnt_table('public', 'place_details_usage', 'the Google budget table is gone');
select hasnt_function('public', 'begin_place_details_fetch', 'the place details budget is gone');
select hasnt_function('public', 'begin_place_hours_fetch', 'the opening hours budget is gone');
select hasnt_function('public', 'set_bowl_draw_return_window', 'the planned-day return window is gone');

-- Creating and listing know two kinds

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000001301');
select throws_ok(
  $$ select public.create_owned_bowl('10000000-0000-0000-0000-000000001301', 'Eats', 'restaurants', null) $$,
  '22023',
  'Unknown bowl kind.',
  'a restaurant bowl can no longer be created'
);
select lives_ok(
  $$ select public.create_owned_bowl('10000000-0000-0000-0000-000000001302', 'Eats', 'anything', U&'\+01F37D\FE0F') $$,
  'the same bowl is an anything bowl with the plate'
);
select ok(
  not (public.get_my_bowl_context() ? 'restaurant_bowls_enabled'),
  'the bowl context no longer reports the switch'
);
reset role;

-- The conversion lifted the kind lock only for itself

select throws_ok(
  $$ update public.bowls set kind = 'movies', emoji = null
     where id = '10000000-0000-0000-0000-000000001302' $$,
  '22023',
  'A bowl''s kind cannot change.',
  'a bowl''s kind is still fixed'
);

select * from finish();
rollback;
