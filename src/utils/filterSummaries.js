import { RATING_LADDER, getRatingRange } from "./movieRatings";
import { RUNTIME_FILTER_MAX_MINUTES, RUNTIME_FILTER_MIN_MINUTES } from "./drawSettings";

// What each filter row reads back, in the words someone would use out loud:
// "Any length", "Up to 2 hr", "PG-13, R". An untouched filter says "Any";
// only a narrowed one says what it narrowed to.

export function formatMinutes(minutes) {
  const value = Math.max(0, Math.round(Number(minutes) || 0));
  const hours = Math.floor(value / 60);
  const rest = value % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

export function describeRatings(selected, includeUnknown = true) {
  const { low, high } = getRatingRange(selected);
  const top = RATING_LADDER.length - 1;
  if (low === 0 && high === top) return includeUnknown ? "Any rating" : "Rated only";
  let range = `${RATING_LADDER[low]} to ${RATING_LADDER[high]}`;
  if (low === high) range = `Only ${RATING_LADDER[low]}`;
  else if (low === 0) range = `Up to ${RATING_LADDER[high]}`;
  else if (high === top) range = `${RATING_LADDER[low]} and up`;
  return includeUnknown ? `${range} or unrated` : range;
}

function listGenres(names, joiner) {
  if (names.length <= 2) return names.join(joiner);
  return `${names.length} genres`;
}

// `selected` is the "only" list (null when nothing is singled out) and
// `skipped` the genres left out; the sheet never holds both at once.
export function describeGenres(selected, available = [], includeUnknown = true, skipped = []) {
  // In the sheet's own order where it knows the genres, so the summary does
  // not reshuffle as chips are tapped.
  const inOrder = (names) => {
    const ordered = available.filter((genre) => names.includes(genre));
    return ordered.length === names.length ? ordered : names;
  };
  if (!Array.isArray(selected)) {
    if (skipped.length > 0) return `No ${listGenres(inOrder(skipped), ", ")}`;
    return includeUnknown ? "Any genre" : "Listed genres only";
  }
  if (selected.length === 0) return includeUnknown ? "Uncategorized only" : "None";
  const list = `Only ${listGenres(inOrder(selected), " or ")}`;
  return includeUnknown ? `${list} or uncategorized` : list;
}

export function describeRuntime(min = RUNTIME_FILTER_MIN_MINUTES, max = RUNTIME_FILTER_MAX_MINUTES, includeUnknown = true) {
  const hasMin = min > RUNTIME_FILTER_MIN_MINUTES;
  const hasMax = max < RUNTIME_FILTER_MAX_MINUTES;
  if (!hasMin && !hasMax) return includeUnknown ? "Any length" : "Known lengths only";
  let range = `${formatMinutes(min)} to ${formatMinutes(max)}`;
  if (!hasMin) range = `Up to ${formatMinutes(max)}`;
  else if (!hasMax) range = `At least ${formatMinutes(min)}`;
  return includeUnknown ? `${range} or unknown` : range;
}
