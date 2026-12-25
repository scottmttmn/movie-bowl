-- Reverts 20261225180000_say_where_your_copy_is.sql. Move into migrations/ with
-- a fresh timestamp to run it, after rolling back the app that reads the
-- column: that app reads no marks at all without it. Every mark stays; only
-- where each copy is gets lost.
begin;

drop function if exists public.set_my_movie_copy_place(bigint, text);
alter table public.user_owned_movies drop column if exists place;

commit;
