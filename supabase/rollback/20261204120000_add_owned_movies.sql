-- Reverts 20261204120000_add_owned_movies.sql. Move into migrations/ with a
-- fresh timestamp to run it; every mark is lost, and the "I have it" pill
-- errors until the app that offers it is rolled back too. "I have it" stays in
-- people's saved services, where it matches nothing and does no harm.
begin;

drop function if exists public.set_my_movie_owned(bigint, boolean);
drop table if exists public.user_owned_movies;

commit;
