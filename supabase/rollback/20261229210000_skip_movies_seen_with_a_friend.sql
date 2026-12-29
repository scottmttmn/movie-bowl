-- Reverts 20261229210000_skip_movies_seen_with_a_friend.sql. Move into
-- migrations/ with a fresh timestamp to run it, after rolling back the app
-- that calls the function: that app stops a draw with a friend when it cannot
-- check what has been seen. Nothing stored is lost.
begin;

drop function if exists public.get_bowl_mix_seen_movie_ids(uuid, uuid[]);

commit;
