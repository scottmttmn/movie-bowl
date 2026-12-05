begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(15);

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-000000000091', 'links-owner@example.com'),
  ('00000000-0000-4000-8000-000000000092', 'links-member@example.com'),
  ('00000000-0000-4000-8000-000000000093', 'links-outsider@example.com');
insert into public.profiles (id, email, streaming_services)
select id, email, array['Kanopy'] from auth.users where email like 'links-%@example.com';
insert into public.bowls (id, name, owner_id) values
  ('00000000-0000-4000-8000-000000000090', 'Link fixtures', '00000000-0000-4000-8000-000000000091');
insert into public.bowl_members (bowl_id, user_id) values
  ('00000000-0000-4000-8000-000000000090', '00000000-0000-4000-8000-000000000092');
insert into public.bowl_movies (bowl_id, added_by, tmdb_id, title) values
  ('00000000-0000-4000-8000-000000000090', '00000000-0000-4000-8000-000000000091', 15196, 'Clue');

select ok(not has_function_privilege(role_name, signature, 'EXECUTE'), role_name || ' cannot execute ' || signature)
from (values ('anon'), ('authenticated')) roles(role_name)
cross join (values ('public.complete_title_departure_fetch(bigint,uuid,jsonb,jsonb)'),
  ('public.title_departure_lookup_allowed(bigint,uuid,uuid)')) functions(signature);
select ok(has_function_privilege('service_role', 'public.complete_title_departure_fetch(bigint,uuid,jsonb,jsonb)', 'EXECUTE'),
  'the server may save links');

-- Drawing the slip drops it from the active registry, which is when the
-- watch button asks. The slip row itself is what keeps it allowed.
delete from public.bowl_active_tmdb_movies where bowl_id = '00000000-0000-4000-8000-000000000090' and tmdb_id = 15196;
select ok(can_fetch_title_departure(15196, '00000000-0000-4000-8000-000000000090', '00000000-0000-4000-8000-000000000092'),
  'a member may look up a drawn slip');
select ok(not can_fetch_title_departure(15196, '00000000-0000-4000-8000-000000000090', '00000000-0000-4000-8000-000000000093'),
  'an outsider may not');
select ok(not can_fetch_title_departure(99, '00000000-0000-4000-8000-000000000090', '00000000-0000-4000-8000-000000000091'),
  'a title that was never a slip may not');

set local role service_role;
select throws_ok($$select begin_title_departure_fetch(15196, '00000000-0000-4000-8000-000000000090', '00000000-0000-4000-8000-000000000093', 900)$$,
  '42501', 'Departure lookup not allowed', 'an outsider cannot spend quota on a drawn slip');
select is(begin_title_departure_fetch(15196, '00000000-0000-4000-8000-000000000090', '00000000-0000-4000-8000-000000000092', 900)->>'should_fetch',
  'true', 'a member can claim a drawn slip');
select throws_ok($$select complete_title_departure_fetch(15196, (select fetch_token from title_departures where tmdb_id = 15196), '[]', '{}')$$,
  '22023', 'Invalid departures', 'links must be a list');
select isnt(complete_title_departure_fetch(15196, (select fetch_token from title_departures where tmdb_id = 15196), '[]',
  '[{"service":"Kanopy","type":"free","webUrl":"https://www.kanopy.com/en/product/1"}]'), null::timestamptz, 'the lease saves links');
reset role;
select is((select links->0->>'service' from title_departures where tmdb_id = 15196), 'Kanopy', 'links are kept beside departures');
select is(begin_title_departure_fetch(15196, '00000000-0000-4000-8000-000000000090', '00000000-0000-4000-8000-000000000091', 0)->'links'->0->>'webUrl',
  'https://www.kanopy.com/en/product/1', 'a fresh row shares its links even at zero budget');

-- The deployment before this one completes with three arguments.
update title_departures set valid_until = now() - interval '1 second' where tmdb_id = 15196;
select begin_title_departure_fetch(15196, '00000000-0000-4000-8000-000000000090', '00000000-0000-4000-8000-000000000091', 900);
select isnt(complete_title_departure_fetch(15196, (select fetch_token from title_departures where tmdb_id = 15196), '[]'),
  null::timestamptz, 'the old three-argument call still completes');

select * from finish();
rollback;
