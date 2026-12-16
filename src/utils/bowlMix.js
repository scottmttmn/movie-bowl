// One-night mix: friends who are not in the bowl bring their own movies to
// tonight's draw. Their slips are copies in this bowl, marked with the friend
// they came with (`mix_guest_id`), and stay only while that friend does. See
// output/designs/one-night-mix.md.

// How long a friend stays after they join or after the last draw. The server
// holds the real clock; this is only for what a screen says.
export const MIX_STAY_MS = 30 * 60 * 1000;

export function isMixCopy(movie) {
  return Boolean(movie?.mix_guest_id);
}

// The bowl's slips less the copies of friends who have gone home. `guestIds`
// null means the mix has not been read yet: nothing is dropped on a guess,
// because the draw refuses a lapsed copy anyway.
export function filterActiveMixMovies(movies, guestIds) {
  const list = Array.isArray(movies) ? movies : [];
  if (!Array.isArray(guestIds)) return list;
  const here = new Set(guestIds.map(String));
  return list.filter((movie) => !isMixCopy(movie) || here.has(String(movie.mix_guest_id)));
}

export function mixGuestKey(userId) {
  return `user:${userId}`;
}

// The link a friend opens: the QR code's address, and what Share sends.
export function getMixJoinUrl(token, origin = window.location.origin) {
  return `${origin}/mix/${encodeURIComponent(token)}`;
}

// The rows the friend's phone offers: each of their movie bowls with how many
// of their own undrawn titles it holds, and the titles that would come along
// from the bowls checked, one per movie however many bowls hold it.
export function summarizeOwnMovies(rows, bowlIds) {
  const list = Array.isArray(rows) ? rows : [];
  const byBowl = new Map();
  list.forEach((row) => {
    const titles = byBowl.get(row.bowl_id) || new Set();
    titles.add(titleKey(row));
    byBowl.set(row.bowl_id, titles);
  });
  const chosen = new Set((bowlIds || []).map(String));
  const seen = new Set();
  const titles = list
    .filter((row) => chosen.has(String(row.bowl_id)))
    .filter((row) => {
      const key = titleKey(row);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  return {
    countFor: (bowlId) => byBowl.get(bowlId)?.size || 0,
    titles,
  };
}

// The server matches a custom title, which has no TMDB id, by its name.
function titleKey(row) {
  return Number(row?.tmdb_id) > 0 ? `tmdb:${row.tmdb_id}` : `title:${String(row?.title || "").trim().toLowerCase()}`;
}
