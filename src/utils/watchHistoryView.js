// Which way Watch History is shown, list or calendar, kept per device so the
// page opens the way it was last left. The list is the default: it is the one
// that reads at a glance.

export const WATCH_HISTORY_VIEWS = ["list", "calendar"];

const STORAGE_KEY = "movie-bowl:watch-history-view";

export function readWatchHistoryView(storage = globalThis.localStorage) {
  // Storage can be off or full; the page then opens on the list every time.
  try {
    return storage?.getItem(STORAGE_KEY) === "calendar" ? "calendar" : "list";
  } catch {
    return "list";
  }
}

export function saveWatchHistoryView(view, storage = globalThis.localStorage) {
  // Not remembered, the switch still works for the visit.
  try {
    storage?.setItem(STORAGE_KEY, view === "calendar" ? "calendar" : "list");
  } catch {
    // Degrades to the default on the next visit.
  }
}
