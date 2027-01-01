begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(25);

-- Scott owns Friday Night, with Jordan in it. Sam, Riley and Casey are not.
insert into auth.users (id, email)
values
  ('00000000-0000-0000-0000-000000001901', 'join-scott@example.com'),
  ('00000000-0000-0000-0000-000000001902', 'join-jordan@example.com'),
  ('00000000-0000-0000-0000-000000001903', 'join-sam@example.com'),
  ('00000000-0000-0000-0000-000000001904', 'join-riley@example.com'),
  ('00000000-0000-0000-0000-000000001905', 'join-casey@example.com');

insert into public.profiles (id, email)
select id, email from auth.users where email like 'join-%@example.com';

insert into public.bowls (id, name, owner_id)
values ('10000000-0000-0000-0000-000000001901', 'Friday Night', '00000000-0000-0000-0000-000000001901');

insert into public.bowl_members (bowl_id, user_id, role)
values
  ('10000000-0000-0000-0000-000000001901', '00000000-0000-0000-0000-000000001901', 'Owner'),
  ('10000000-0000-0000-0000-000000001901', '00000000-0000-0000-0000-000000001902', 'Member');

insert into public.bowl_invites (bowl_id, invited_email, invited_by, token)
values
  ('10000000-0000-0000-0000-000000001901', 'Join-Sam@example.com', '00000000-0000-0000-0000-000000001901', 'join-invite-sam'),
  ('10000000-0000-0000-0000-000000001901', 'join-riley@example.com', '00000000-0000-0000-0000-000000001901', 'join-invite-riley');

create function pg_temp.act_as(p_name text) returns void
language sql security definer as $$
  select set_config(
    'request.jwt.claims',
    json_build_object('sub', u.id, 'email', u.email, 'role', 'authenticated')::text,
    true
  ) from auth.users u where u.email = 'join-' || p_name || '@example.com';
$$;

create function pg_temp.is_member(p_name text) returns boolean
language sql security definer as $$
  select exists (
    select 1 from public.bowl_members m join auth.users u on u.id = m.user_id
    where m.bowl_id = '10000000-0000-0000-0000-000000001901'
      and u.email = 'join-' || p_name || '@example.com'
  );
$$;

create function pg_temp.code() returns text
language sql as $$
  select token from public.get_bowl_join_code('10000000-0000-0000-0000-000000001901');
$$;

select ok(
  not has_function_privilege('anon', 'public.get_bowl_join_code(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.join_bowl_with_code(text)', 'execute'),
  'signed-out callers can neither make a code nor use one'
);

set local role authenticated;

-- Who may make one.
select pg_temp.act_as('jordan');
select throws_ok('select pg_temp.code()', '42501', null, 'a member who is not the owner cannot make a code');
select pg_temp.act_as('sam');
select throws_ok('select pg_temp.code()', '42501', null, 'someone outside the bowl cannot make a code');

select pg_temp.act_as('scott');
create temp table codes as select 'first'::text as label, pg_temp.code() as token;
select ok((select seconds_left between 590 and 600
  from public.get_bowl_join_code('10000000-0000-0000-0000-000000001901')),
  'a new code has ten minutes');
select is(pg_temp.code(), (select token from codes where label = 'first'),
  'reopening the sheet shows the same code');
select throws_ok('select * from public.bowl_join_codes', '42501', null, 'the codes themselves are sealed');

-- People already in the bowl do not spend it.
select is(public.join_bowl_with_code((select token from codes where label = 'first')),
  '10000000-0000-0000-0000-000000001901'::uuid, 'the owner opening their own link goes to the bowl');
select pg_temp.act_as('jordan');
select is(public.join_bowl_with_code((select token from codes where label = 'first')),
  '10000000-0000-0000-0000-000000001901'::uuid, 'so does a member');

-- One person gets in.
select pg_temp.act_as('sam');
select is(public.join_bowl_with_code((select token from codes where label = 'first')),
  '10000000-0000-0000-0000-000000001901'::uuid, 'the person who scans it joins the bowl');
select ok(pg_temp.is_member('sam'), 'and is a member');
select is(public.join_bowl_with_code((select token from codes where label = 'first')),
  '10000000-0000-0000-0000-000000001901'::uuid, 'asking twice is harmless');
select pg_temp.act_as('casey');
select throws_ok(format('select public.join_bowl_with_code(%L)', (select token from codes where label = 'first')),
  'P0001', 'This code has expired or was already used. Ask for a new one.', 'the next person is refused');
select ok(not pg_temp.is_member('casey'), 'and is not a member');
select throws_ok($$select public.join_bowl_with_code('no-such-code')$$,
  'P0001', 'This code has expired or was already used. Ask for a new one.', 'an unknown code reads the same');
select throws_ok($$select public.join_bowl_with_code(null)$$, 'P0001', null, 'and so does none at all');

reset role;
select isnt((select accepted_at from public.bowl_invites where token = 'join-invite-sam'), null,
  'joining answers their email invitation to the same bowl');
select is((select accepted_at from public.bowl_invites where token = 'join-invite-riley'), null,
  'and nobody else''s');
set local role authenticated;

-- A used code cannot undo a removal.
select pg_temp.act_as('scott');
delete from public.bowl_members
where bowl_id = '10000000-0000-0000-0000-000000001901' and user_id = '00000000-0000-0000-0000-000000001903';
select pg_temp.act_as('sam');
select throws_ok(format('select public.join_bowl_with_code(%L)', (select token from codes where label = 'first')),
  'P0001', null, 'someone removed cannot come back through the code they used');

-- The next code is a new one, and a lapsed one admits nobody.
select pg_temp.act_as('scott');
insert into codes select 'second', pg_temp.code();
select isnt((select token from codes where label = 'second'), (select token from codes where label = 'first'),
  'a used code is replaced');

reset role;
update public.bowl_join_codes set expires_at = now() + interval '4 minutes'
where token = (select token from codes where label = 'second');
set local role authenticated;
insert into codes select 'third', pg_temp.code();
select isnt((select token from codes where label = 'third'), (select token from codes where label = 'second'),
  'a code about to lapse is not shown again');
select pg_temp.act_as('riley');
select is(public.join_bowl_with_code((select token from codes where label = 'second')),
  '10000000-0000-0000-0000-000000001901'::uuid, 'but one already sent still works for the time it has left');

reset role;
update public.bowl_join_codes set expires_at = now() - interval '1 second'
where token = (select token from codes where label = 'third');
set local role authenticated;
select pg_temp.act_as('casey');
select throws_ok(format('select public.join_bowl_with_code(%L)', (select token from codes where label = 'third')),
  'P0001', null, 'a lapsed code admits nobody');

-- Handing the bowl over ends the old owner's codes.
select pg_temp.act_as('scott');
insert into codes select 'fourth', pg_temp.code();
reset role;
select is((select count(*)::integer from public.bowl_join_codes where expires_at <= now()), 0,
  'making a code clears the bowl''s lapsed ones');
update public.bowls set owner_id = '00000000-0000-0000-0000-000000001902'
where id = '10000000-0000-0000-0000-000000001901';
set local role authenticated;
select pg_temp.act_as('casey');
select throws_ok(format('select public.join_bowl_with_code(%L)', (select token from codes where label = 'fourth')),
  'P0001', null, 'a code made by a previous owner admits nobody');
select ok(not pg_temp.is_member('casey'), 'Casey never got in');

select * from finish();

rollback;
