-- Starter packs are gone from the app. They went almost unused, and every draw
-- had to work around slips that belong to no one.
--
-- No bowl loses a movie: a pack's undrawn slips become the bowl owner's own.
-- The owner is who poured them in, and the only person who could take them out.
-- A title someone claimed is already theirs, and forgets where it came from, so
-- deleting it is an ordinary delete again.
--
-- The columns stay for now, null on everything still in a bowl, and so do the
-- draw functions that read them. This runs before the code that stops asking for the columns ships, and
-- a tab still open on the old build selects them on every read of a bowl:
-- dropping them here would take those reads down. A later migration drops both.

begin;

-- First, so nothing can pour, claim or remove while the slips change hands.
drop function public.install_bowl_starter_pack(uuid, text, text, jsonb);
drop function public.remove_bowl_starter_pack(uuid);
drop function public.claim_bowl_starter_pack_movie(uuid, bigint, text);
drop function public._starter_pack_movie_row(jsonb);

update public.bowl_movies movie
set added_by = bowl.owner_id,
    added_by_name = null,
    starter_pack = null
from public.bowls bowl
where bowl.id = movie.bowl_id
  and movie.starter_pack is not null
  and movie.drawn_at is null;

-- A pack title drawn in the last two hours can still be put back, and a return
-- only restores a pack slip while its pack is installed. Made the owner's here
-- as well, it goes back as an ordinary slip instead of vanishing. Whose turn it
-- spent stays in turn_bucket_key. Older draws keep saying what they were.
update public.bowl_draw_events event
set added_by = bowl.owner_id,
    added_by_name = null,
    starter_pack = null
from public.bowls bowl
where bowl.id = event.bowl_id
  and event.starter_pack = bowl.starter_pack
  and event.returned_at is null
  and event.removed_at is null
  and event.drawn_at > now() - interval '2 hours';

update public.bowl_movies
set claimed_from_starter_pack = null,
    claimed_from_starter_pack_name = null
where claimed_from_starter_pack is not null;

update public.bowls
set starter_pack = null,
    starter_pack_installed_at = null
where starter_pack is not null;

commit;
