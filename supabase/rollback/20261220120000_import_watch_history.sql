-- Reverts 20261220120000_import_watch_history.sql. Move into migrations/ with a
-- fresh timestamp to run it. Imported entries stay in everyone's history as
-- ordinary manual entries; only the record of which import made them, and
-- the one-tap undo that reads it, go away.
begin;

drop function if exists public.undo_my_watch_import(uuid);
drop function if exists public.import_my_watch_events(uuid, jsonb);
drop index if exists public.user_watch_events_import_batch_idx;
alter table public.user_watch_events drop column if exists import_batch_id;

commit;
