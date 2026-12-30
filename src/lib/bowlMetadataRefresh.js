import { refreshTmdbBowlFilterMetadata } from "./tmdbApi";

// A title TMDB keeps failing on stays old, and the cache is read again on every
// add, so one ask per bowl stands for a while whatever came of it.
const REFRESH_COOLDOWN_MS = 10 * 60 * 1000;
// A little past the server's own limit. After this the older answers are used.
const REFRESH_WAIT_MS = 25 * 1000;
const refreshes = new Map();

export function clearBowlMetadataRefreshes() {
  refreshes.clear();
}

async function requestRefresh(supabaseClient, bowlId) {
  let timer;
  try {
    const { data } = await supabaseClient.auth.getSession();
    const accessToken = data?.session?.access_token;
    if (!accessToken) return;
    await Promise.race([
      refreshTmdbBowlFilterMetadata(bowlId, accessToken),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("Timed out")), REFRESH_WAIT_MS);
      }),
    ]);
  } catch (error) {
    // Month-old services still filter better than none.
    console.error("[bowlMetadataRefresh] Failed to refresh a quiet bowl", error);
  } finally {
    clearTimeout(timer);
  }
}

// Resolves true when the cache is worth reading again.
export async function refreshQuietBowl(supabaseClient, bowlId) {
  const last = refreshes.get(bowlId);
  if (last && Date.now() - last.startedAt < REFRESH_COOLDOWN_MS) {
    if (last.done) return false;
    await last.promise;
    return true;
  }
  const refresh = { startedAt: Date.now(), done: false };
  refresh.promise = requestRefresh(supabaseClient, bowlId).then(() => { refresh.done = true; });
  refreshes.set(bowlId, refresh);
  await refresh.promise;
  return true;
}
