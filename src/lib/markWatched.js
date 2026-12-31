import { supabase } from "./supabase";
import { addResult } from "./addBowlMovie";
import { getBrowserTimeZone } from "../utils/getBrowserTimeZone";
import { OFFLINE_MESSAGE, describeNetworkError, isOffline } from "../utils/networkErrors";

const MARK_ERROR = "Could not mark this as watched. Please try again.";
const UNDO_ERROR = "Could not undo this. Please try again.";

function failure(error, fallback) {
  // The database's own refusals are written to be read; anything else is not.
  if (error?.code === "P0001" && error.message) return addResult(false, "refused", error.message);
  return addResult(false, "failed", describeNetworkError(error, fallback));
}

/**
 * Takes one of your own movies out of its bowl as watched. `withUserIds` are
 * the other members who watched it: with none it goes on your history only,
 * with any the bowl's watched list and each of theirs get it too. Hold one
 * `requestId` across retries, so an answer that never arrived is not a second
 * entry.
 */
export async function markMovieWatched({ movieId, watchedOn, withUserIds = [], rating = null, requestId }) {
  if (isOffline()) return addResult(false, "offline", OFFLINE_MESSAGE);
  try {
    const { data, error } = await supabase.rpc("mark_own_bowl_movie_watched", {
      p_bowl_movie_id: movieId,
      p_watched_on: watchedOn,
      p_with_user_ids: withUserIds,
      p_rating: rating,
      p_watched_timezone: getBrowserTimeZone(),
      p_request_id: requestId,
    });
    if (error) throw error;
    const entry = Array.isArray(data) ? data[0] : data;
    if (!entry?.id) throw new Error("No history entry came back.");
    return { ...addResult(true), entry };
  } catch (error) {
    console.error("[markWatched] Failed to mark a movie watched", error);
    return failure(error, MARK_ERROR);
  }
}

export async function undoMovieWatched(entryId) {
  if (isOffline()) return addResult(false, "offline", OFFLINE_MESSAGE);
  try {
    const { data, error } = await supabase.rpc("undo_own_bowl_movie_watched", { p_watch_event_id: entryId });
    if (error) throw error;
    return { ...addResult(true), skipped: Array.isArray(data?.skipped) ? data.skipped : [] };
  } catch (error) {
    console.error("[markWatched] Failed to undo", error);
    return failure(error, UNDO_ERROR);
  }
}
