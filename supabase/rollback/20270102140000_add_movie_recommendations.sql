-- Reverts 20270102140000_add_movie_recommendations.sql. Move into migrations/
-- with a fresh timestamp to run it, after deploying code without the recommend
-- button. Every link already sent stops working; movies added from one stay.
begin;

drop function if exists public.get_movie_recommendation(text);
drop function if exists public.create_movie_recommendation(bigint, text);
drop table if exists public.movie_recommendations;

commit;
