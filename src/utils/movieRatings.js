const VALID_RATINGS = ["G", "PG", "PG-13", "R", "NC-17"];

export function normalizeMpaaRating(value) {
  if (!value || typeof value !== "string") return null;
  const normalized = value.trim().toUpperCase();
  if (VALID_RATINGS.includes(normalized)) return normalized;
  return null;
}

export function extractUsMovieRating(movieDetails) {
  const results = movieDetails?.release_dates?.results;
  if (!Array.isArray(results)) return null;

  const usEntry = results.find((entry) => String(entry?.iso_3166_1 || "").toUpperCase() === "US");
  if (!usEntry || !Array.isArray(usEntry.release_dates)) return null;

  for (const release of usEntry.release_dates) {
    const rating = normalizeMpaaRating(release?.certification);
    if (rating) return rating;
  }

  return null;
}

export const MPAA_RATING_OPTIONS = VALID_RATINGS;

// The filter's ladder: four steps, with NC-17 folded into the top one. Hardly
// any film carries NC-17, and nobody narrowing a draw means "R but not NC-17".
export const RATING_LADDER = ["G", "PG", "PG-13", "R"];

export function ratingLadderStep(rating) {
  const normalized = normalizeMpaaRating(rating);
  if (normalized === "NC-17") return RATING_LADDER.length - 1;
  return normalized ? RATING_LADDER.indexOf(normalized) : -1;
}

// A saved selection read as the ladder's range: its lowest and highest steps.
// The filter is a floor and a ceiling, so a selection with a hole in it (saved
// by the old chips) reads as the span it covers, and an empty one as all.
export function getRatingRange(selected) {
  const steps = (Array.isArray(selected) ? selected : [])
    .map(ratingLadderStep)
    .filter((step) => step >= 0);
  if (steps.length === 0) return { low: 0, high: RATING_LADDER.length - 1 };
  return { low: Math.min(...steps), high: Math.max(...steps) };
}

export function getRatingsInRange(low, high) {
  const from = Math.max(0, Math.min(low, high));
  const to = Math.min(RATING_LADDER.length - 1, Math.max(low, high));
  const ratings = RATING_LADDER.slice(from, to + 1);
  return to === RATING_LADDER.length - 1 ? [...ratings, "NC-17"] : ratings;
}
