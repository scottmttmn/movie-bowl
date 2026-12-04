begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(13);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000b01', 'queue-retired-owner@example.com'),
  ('00000000-0000-0000-0000-000000000b02', 'queue-retired-member@example.com');

insert into public.profiles (id, email) values
  ('00000000-0000-0000-0000-000000000b01', 'queue-retired-owner@example.com'),
  ('00000000-0000-0000-0000-000000000b02', 'queue-retired-member@example.com');

insert into public.bowls (id, name, owner_id)
values ('10000000-0000-0000-0000-000000000b01', 'Queue Retired', '00000000-0000-0000-0000-000000000b01');

insert into public.bowl_members (bowl_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000b01', 'Owner'),
  ('10000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000b02', 'Member');

-- A row as an older deploy could have left it: pending, and not one an
-- ordinary add would accept.
insert into public.bowl_movie_queue (id, bowl_id, queued_by, tmdb_id, title)
values (
  '50000000-0000-0000-0000-000000000b01',
  '10000000-0000-0000-0000-000000000b01',
  '00000000-0000-0000-0000-000000000b02',
  null,
  'Left In The Queue'
);

select hasnt_trigger(
  'public', 'bowl_movies', 'promote_queued_movies_after_bowl_movie_change',
  'adding or removing a slip no longer promotes from the queue'
);

select hasnt_trigger(
  'public', 'bowls', 'promote_queued_movies_after_bowl_meta_change',
  'changing a bowl no longer promotes from the queue'
);

select is(
  array(
    select p.proname::text
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'trigger_promote_queued_movies',
        'trigger_promote_queued_movies_on_bowl_update',
        'refresh_bowl_queue_promotions',
        'promote_queued_movies_for_bowl',
        'queue_user_is_eligible'
      )
    order by 1
  ),
  array[]::text[],
  'the queue functions are gone'
);

select policies_are(
  'public', 'bowl_movie_queue', array[]::text[],
  'the queue has no client policy'
);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.bowl_movie_queue'::regclass),
  'and keeps row level security on'
);

select ok(
  not exists (
    select 1
    from unnest(array['anon', 'authenticated']) as r(role)
    cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) as p(privilege)
    where has_table_privilege(r.role, 'public.bowl_movie_queue', p.privilege)
  ),
  'neither client role holds a row grant on the queue'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000b02","email":"queue-retired-member@example.com","role":"authenticated"}';

select throws_ok(
  $$insert into public.bowl_movie_queue (bowl_id, queued_by, tmdb_id, title)
    values ('10000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000b02', 603, 'The Matrix')$$,
  '42501',
  null,
  'a member cannot queue a title'
);

select throws_ok(
  $$select count(*) from public.bowl_movie_queue$$,
  '42501',
  null,
  'or read the queue'
);

select lives_ok(
  $$insert into public.bowl_movies (id, bowl_id, added_by, tmdb_id, title)
    values ('40000000-0000-0000-0000-000000000b02', '10000000-0000-0000-0000-000000000b01',
      '00000000-0000-0000-0000-000000000b02', 603, 'The Matrix')$$,
  'a member adds a slip beside a pending queue row'
);

select lives_ok(
  $$delete from public.bowl_movies where id = '40000000-0000-0000-0000-000000000b02'$$,
  'and removes it again'
);

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000b01","email":"queue-retired-owner@example.com","role":"authenticated"}';

select lives_ok(
  $$insert into public.bowl_movies (id, bowl_id, added_by, tmdb_id, title)
    values ('40000000-0000-0000-0000-000000000b01', '10000000-0000-0000-0000-000000000b01',
      '00000000-0000-0000-0000-000000000b01', 604, 'The Matrix Reloaded')$$,
  'the owner adds a slip beside a pending queue row'
);

reset role;

select is(
  (select array_agg(title order by title) from public.bowl_movies
   where bowl_id = '10000000-0000-0000-0000-000000000b01'),
  array['The Matrix Reloaded']::text[],
  'the bowl holds only what was added to it'
);

select is(
  (select promoted_at from public.bowl_movie_queue
   where id = '50000000-0000-0000-0000-000000000b01'),
  null::timestamptz,
  'and the queue row was not promoted'
);

select * from finish();
rollback;
