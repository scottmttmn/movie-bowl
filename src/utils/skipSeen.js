// With a friend visiting (the one-night mix), the draw leaves out what someone
// here watched in the past year. The database decides which slips those are,
// because nobody's Watch History is readable by anyone else; this holds the
// words and the filter. See output/designs/skip-seen.md.
export const SKIP_SEEN_LABEL = "Skip seen in the past year";
export const SKIP_SEEN_FAILED = "Couldn't check what's been seen.";

export function describeSkipSeen(on, count) {
  return on && typeof count === "number" ? `${SKIP_SEEN_LABEL}, ${count} skipped` : SKIP_SEEN_LABEL;
}

export function filterSeenMovies(movies, seenFilter) {
  const skipped = new Set(seenFilter?.skippedIds || []);
  return skipped.size ? movies.filter((movie) => !skipped.has(movie.id)) : movies;
}

// Room keys are "user:<id>"; the database takes the ids.
export function awayUserIds(awayKeys) {
  return (awayKeys || [])
    .filter((key) => typeof key === "string" && key.startsWith("user:"))
    .map((key) => key.slice("user:".length));
}
