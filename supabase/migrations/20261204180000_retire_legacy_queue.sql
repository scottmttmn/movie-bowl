-- The contribution queue was replaced by the contributor-first draw in June
-- 2026 (20260622120000), and nothing in the app has written a queue row since.
-- The table's client policies and its promotion triggers stayed behind, so the
-- queue was still a second way to put slips into a bowl: one that ran on every
-- add and remove, skipped the checks an ordinary add goes through, and kept
-- its rows where a bowl's owner cannot read them.
--
-- This removes that path. The table stays, sealed, because delete_owned_bowl,
-- delete_account_data_for_user and select_tmdb_title_snapshot_refreshes still
-- tidy it, and its promoted rows are a record of how old slips arrived.
-- Every statement is safe to repeat.

begin;

drop trigger if exists promote_queued_movies_after_bowl_movie_change on public.bowl_movies;
drop trigger if exists promote_queued_movies_after_bowl_meta_change on public.bowls;

drop function if exists public.trigger_promote_queued_movies();
drop function if exists public.trigger_promote_queued_movies_on_bowl_update();
drop function if exists public.refresh_bowl_queue_promotions(uuid);
drop function if exists public.promote_queued_movies_for_bowl(uuid);
drop function if exists public.queue_user_is_eligible(uuid, uuid);

drop policy if exists "Queue members can insert own rows" on public.bowl_movie_queue;
drop policy if exists "Queue users can view own rows" on public.bowl_movie_queue;
drop policy if exists "Queue users can update own pending rows" on public.bowl_movie_queue;
drop policy if exists "Queue users can delete own pending rows" on public.bowl_movie_queue;

-- Row level security stays on with no policy, and the client roles lose the
-- table outright. The service role keeps it, as it bypasses policies anyway.
revoke all on table public.bowl_movie_queue from public, anon, authenticated;

-- A row that was never promoted now never will be, so it is not a record of
-- anything. Promoted and removed rows are left as they are.
delete from public.bowl_movie_queue
where promoted_at is null
  and removed_at is null;

commit;
