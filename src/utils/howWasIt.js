import { RETURN_UNDO_WINDOW_MS } from "./watchHistory";

// The "How was it?" card asks about one draw: the bowl's newest. It waits out
// the return window first -- a pick can still be put back for two hours, and
// nobody has finished the movie by then anyway -- and gives up three days
// after the draw, so it never turns into a list of movies you owe an opinion.
// A newer draw replaces it, and a returned or removed one is not in the
// watched list at all.
export const HOW_WAS_IT_OPENS_AFTER_MS = RETURN_UNDO_WINDOW_MS;
export const HOW_WAS_IT_LASTS_MS = 3 * 24 * 60 * 60 * 1000;

const KEY_PREFIX = "movieBowl.howWasIt.dismissed.v1";
// Enough to outlast any draw still inside its three days.
const MAX_REMEMBERED = 30;

export function getNewestDraw(watched) {
  return (Array.isArray(watched) ? watched : [])
    .filter((movie) => movie?.drawn_at && Number.isFinite(Date.parse(movie.drawn_at)))
    .reduce((latest, movie) => (
      !latest || Date.parse(movie.drawn_at) > Date.parse(latest.drawn_at) ? movie : latest
    ), null);
}

/** The draw the card may ask about right now, or null. */
export function getHowWasItDraw(watched, now = Date.now()) {
  const newest = getNewestDraw(watched);
  if (!newest) return null;

  const age = now - Date.parse(newest.drawn_at);
  if (age < HOW_WAS_IT_OPENS_AFTER_MS || age > HOW_WAS_IT_LASTS_MS) return null;
  return newest;
}

function storageKey(userId) {
  return userId ? `${KEY_PREFIX}:${userId}` : null;
}

export function readDismissedHowWasIt(userId) {
  const key = storageKey(userId);
  if (!key) return [];
  try {
    const saved = JSON.parse(window.localStorage.getItem(key) || "[]");
    return Array.isArray(saved) ? saved.filter((id) => typeof id === "string") : [];
  } catch {
    // Storage unavailable: the card comes back on the next visit, and ✕ still
    // closes it for this one.
    return [];
  }
}

export function dismissHowWasIt(userId, drawEventId) {
  const key = storageKey(userId);
  if (!key || !drawEventId) return;
  const next = [String(drawEventId), ...readDismissedHowWasIt(userId).filter((id) => id !== String(drawEventId))]
    .slice(0, MAX_REMEMBERED);
  try {
    window.localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Not remembered; it stays closed for this visit.
  }
}
