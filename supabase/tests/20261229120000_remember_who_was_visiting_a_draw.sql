begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(12);

-- Scott's Friday Night, with Sam and Riley visiting from the bowl they share,
-- and Casey, who only arrives after the draw.
insert into auth.users (id, email)
values
  ('00000000-0000-0000-0000-000000002901', 'visit-scott@example.com'),
  ('00000000-0000-0000-0000-000000002902', 'visit-sam@example.com'),
  ('00000000-0000-0000-0000-000000002903', 'visit-riley@example.com'),
  ('00000000-0000-0000-0000-000000002904', 'visit-casey@example.com');

insert into public.profiles (id, email, display_name)
select id, email, initcap(split_part(split_part(email, '@', 1), '-', 2))
from auth.users where email like 'visit-%@example.com';

create function pg_temp.act_as(p_user uuid) returns void
language sql as $$
  select set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text,
    true
  );
$$;

create function pg_temp.history(p_user uuid, p_title text) returns bigint
language sql as $$
  select count(*) from public.user_watch_events where user_id = p_user and title = p_title;
$$;

insert into public.bowls (id, name, owner_id, kind)
values
  ('10000000-0000-0000-0000-000000002901', 'Friday Night', '00000000-0000-0000-0000-000000002901', 'movies'),
  ('10000000-0000-0000-0000-000000002902', 'Sam & Riley', '00000000-0000-0000-0000-000000002902', 'movies'),
  ('10000000-0000-0000-0000-000000002904', 'Casey''s', '00000000-0000-0000-0000-000000002904', 'movies');

insert into public.bowl_members (bowl_id, user_id, role)
values
  ('10000000-0000-0000-0000-000000002901', '00000000-0000-0000-0000-000000002901', 'Owner'),
  ('10000000-0000-0000-0000-000000002902', '00000000-0000-0000-0000-000000002902', 'Owner'),
  ('10000000-0000-0000-0000-000000002902', '00000000-0000-0000-0000-000000002903', 'Member'),
  ('10000000-0000-0000-0000-000000002904', '00000000-0000-0000-0000-000000002904', 'Owner');

insert into public.bowl_movies (id, bowl_id, tmdb_id, title, added_by)
values
  ('20000000-0000-0000-0000-000000002901', '10000000-0000-0000-0000-000000002902', 2901, 'Dune', '00000000-0000-0000-0000-000000002902'),
  ('20000000-0000-0000-0000-000000002902', '10000000-0000-0000-0000-000000002902', 2902, 'Notting Hill', '00000000-0000-0000-0000-000000002903');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000002901');
create temporary table mix_code on commit drop as
select token from public.get_bowl_mix_link('10000000-0000-0000-0000-000000002901');
select pg_temp.act_as('00000000-0000-0000-0000-000000002902');
select public.join_bowl_mix((select token from mix_code), array['10000000-0000-0000-0000-000000002902']::uuid[]);
select pg_temp.act_as('00000000-0000-0000-0000-000000002903');
select public.join_bowl_mix((select token from mix_code), array['10000000-0000-0000-0000-000000002902']::uuid[]);

-- Sam's Dune is drawn, and both go home before the phone that drew settles it.
select pg_temp.act_as('00000000-0000-0000-0000-000000002901');
create temporary table drawn_dune on commit drop as
select id from public.bowl_movies
where bowl_id = '10000000-0000-0000-0000-000000002901' and title = 'Dune' and drawn_at is null;
select public.draw_bowl_movie((select id from drawn_dune), 'UTC');

select throws_ok(
  'select * from public.bowl_mix_draw_guests', '42501', null,
  'nobody reads who was visiting through the table API'
);
select throws_ok(
  $$ insert into public.bowl_mix_draw_guests (draw_event_id, user_id, source_bowl_ids)
     select id, '00000000-0000-0000-0000-000000002904', '{}' from public.bowl_draw_events
     where source_bowl_movie_id = (select id from drawn_dune) $$,
  '42501', null, 'and the person who drew cannot add someone to it'
);

select pg_temp.act_as('00000000-0000-0000-0000-000000002902');
select public.leave_bowl_mix('10000000-0000-0000-0000-000000002901');
select pg_temp.act_as('00000000-0000-0000-0000-000000002903');
select public.leave_bowl_mix('10000000-0000-0000-0000-000000002901');
select pg_temp.act_as('00000000-0000-0000-0000-000000002904');
select public.join_bowl_mix((select token from mix_code), array['10000000-0000-0000-0000-000000002904']::uuid[]);

select is(
  public.settle_bowl_mix_draw((select id from drawn_dune), '{}'),
  0, 'someone who did not draw settles nothing'
);
select pg_temp.act_as('00000000-0000-0000-0000-000000002901');
select is(
  public.settle_bowl_mix_draw((select id from drawn_dune), array['00000000-0000-0000-0000-000000002903'::uuid]),
  1, 'Sam gets the draw after leaving; Riley, marked away, does not'
);
select is(
  public.settle_bowl_mix_draw((select id from drawn_dune), array['00000000-0000-0000-0000-000000002903'::uuid]),
  0, 'and settling again adds nothing'
);
reset role;

select is(pg_temp.history('00000000-0000-0000-0000-000000002902', 'Dune'), 1::bigint, 'it is in Sam''s Watch History once');
select is(pg_temp.history('00000000-0000-0000-0000-000000002903', 'Dune'), 0::bigint, 'and not in Riley''s');
select is(pg_temp.history('00000000-0000-0000-0000-000000002904', 'Dune'), 0::bigint, 'nor Casey''s, who came after the draw');

-- Drawn with both of them here: it still counts in the bowl they share.
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000002902');
select public.join_bowl_mix((select token from mix_code), array['10000000-0000-0000-0000-000000002902']::uuid[]);
select pg_temp.act_as('00000000-0000-0000-0000-000000002903');
select public.join_bowl_mix((select token from mix_code), array['10000000-0000-0000-0000-000000002902']::uuid[]);
select pg_temp.act_as('00000000-0000-0000-0000-000000002901');
create temporary table drawn_hill on commit drop as
select id from public.bowl_movies
where bowl_id = '10000000-0000-0000-0000-000000002901' and title = 'Notting Hill' and drawn_at is null;
select public.draw_bowl_movie((select id from drawn_hill), 'UTC');
reset role;
-- Their half hour runs out, and the bowl is read, before it is settled.
update public.bowl_mix_guests set expires_at = now() - interval '1 second';
set local role authenticated;
select count(*) from public.get_bowl_mix('10000000-0000-0000-0000-000000002901');
select public.settle_bowl_mix_draw((select id from drawn_hill), '{}');
reset role;

select is(pg_temp.history('00000000-0000-0000-0000-000000002903', 'Notting Hill'), 1::bigint, 'Riley gets it though the visit lapsed before settling');
select is(
  (select count(*) from public.bowl_draw_events
   where bowl_id = '10000000-0000-0000-0000-000000002902' and title = 'Notting Hill' and mix_parent_event_id is not null),
  1::bigint, 'and it still counts in Sam & Riley''s bowl'
);

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000002901');
select public.return_bowl_draw_to_bowl(
  (select id from public.bowl_draw_events where source_bowl_movie_id = (select id from drawn_hill))
);
reset role;
select is(pg_temp.history('00000000-0000-0000-0000-000000002903', 'Notting Hill'), 0::bigint, 'putting it back takes it off Riley''s history');
select is(
  (select count(*) from public.bowl_movies where bowl_id = '10000000-0000-0000-0000-000000002902' and title = 'Notting Hill' and drawn_at is null),
  1::bigint, 'and puts it back in the bowl it came from'
);

select * from finish();
rollback;
