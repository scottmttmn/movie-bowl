import { MPAA_RATING_OPTIONS, getRatingRange, getRatingsInRange } from "./movieRatings.js";
import { RENT_FROM_ANY, normalizeRentFrom } from "./rentalStores.js";

export const RUNTIME_FILTER_MIN_MINUTES = 0;
export const RUNTIME_FILTER_MAX_MINUTES = 500;

export const DRAW_GENRE_OPTIONS = [
  "Action",
  "Adventure",
  "Animation",
  "Comedy",
  "Crime",
  "Documentary",
  "Drama",
  "Family",
  "Fantasy",
  "History",
  "Horror",
  "Music",
  "Mystery",
  "Romance",
  "Science Fiction",
  "TV Movie",
  "Thriller",
  "War",
  "Western",
];

export const THEATER_TRAILER_COUNT_OPTIONS = [1, 2, 3, 4];
export const DEFAULT_THEATER_TRAILER_COUNT = 3;

// The preview count is deliberately absent from the settings below. It is a
// device setting now -- the switch under the draw button is its only control
// -- so the account carries no value for a device to inherit and every device
// starts at DEFAULT_THEATER_TRAILER_COUNT until its own switch says otherwise.
// `mergeDeviceDrawSettings` is where a device's stored count is applied.

export const DEFAULT_DRAW_SETTINGS = {
  prioritizeStreaming: false,
  useStreamingRank: true,
  enablePreferredWebLaunch: false,
  rentFrom: RENT_FROM_ANY,
  theaterModeEnabled: false,
  prerollCaptionsEnabled: false,
  selectedRatings: MPAA_RATING_OPTIONS,
  includeUnknownRatings: true,
  selectedGenres: null,
  skippedGenres: [],
  includeUnknownGenres: true,
  runtimeMinMinutes: RUNTIME_FILTER_MIN_MINUTES,
  runtimeMaxMinutes: RUNTIME_FILTER_MAX_MINUTES,
  includeUnknownRuntime: true,
};

function normalizePositiveInteger(value, fallback) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  const rounded = Math.round(parsed);
  return rounded >= 1 ? rounded : fallback;
}

function normalizeNonNegativeInteger(value, fallback) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  const rounded = Math.round(parsed);
  return rounded >= 0 ? rounded : fallback;
}

export function clampTheaterTrailerCount(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_THEATER_TRAILER_COUNT;
  const rounded = Math.round(parsed);
  const min = THEATER_TRAILER_COUNT_OPTIONS[0];
  const max = THEATER_TRAILER_COUNT_OPTIONS[THEATER_TRAILER_COUNT_OPTIONS.length - 1];
  return Math.min(max, Math.max(min, rounded));
}

// Ratings are a range on the ladder, so whatever was saved is read as the span
// it covers. The draw, the TV and the sheet then all agree on what it means.
function normalizeSelectedRatings(value) {
  if (!Array.isArray(value)) return DEFAULT_DRAW_SETTINGS.selectedRatings;
  const { low, high } = getRatingRange(value);
  return getRatingsInRange(low, high);
}

function normalizeSelectedGenres(value) {
  if (value === null) return null;
  if (!Array.isArray(value)) return DEFAULT_DRAW_SETTINGS.selectedGenres;
  const normalized = value
    .map((genre) => String(genre || "").trim())
    .filter(Boolean);
  return normalized.length > 0 ? [...new Set(normalized)] : [];
}

// Genres a draw leaves out. "Only" and "skip" are two ways to narrow and never
// both at once: an "only" list wins, so a skip list beside it is dropped.
function normalizeSkippedGenres(value, selectedGenres) {
  if (Array.isArray(selectedGenres) || !Array.isArray(value)) return [];
  return [...new Set(value.map((genre) => String(genre || "").trim()).filter(Boolean))];
}

export function normalizeDefaultDrawSettings(value) {
  const source = value && typeof value === "object" ? value : {};
  const legacyPreferLongMovies = Boolean(source.preferLongMovies);
  const normalizedRuntimeMin = legacyPreferLongMovies
    ? normalizePositiveInteger(source.longMovieMinMinutes, 150)
    : normalizeNonNegativeInteger(source.runtimeMinMinutes, DEFAULT_DRAW_SETTINGS.runtimeMinMinutes);
  const normalizedRuntimeMax = legacyPreferLongMovies
    ? RUNTIME_FILTER_MAX_MINUTES
    : normalizeNonNegativeInteger(
        source.runtimeMaxMinutes ?? source.maxRuntimeMinutes,
        DEFAULT_DRAW_SETTINGS.runtimeMaxMinutes
      );
  const runtimeMinMinutes = Math.min(normalizedRuntimeMin, normalizedRuntimeMax);
  const runtimeMaxMinutes = Math.max(normalizedRuntimeMin, normalizedRuntimeMax);

  return {
    prioritizeStreaming: Boolean(source.prioritizeStreaming),
    useStreamingRank:
      source.useStreamingRank === undefined
        ? DEFAULT_DRAW_SETTINGS.useStreamingRank
        : Boolean(source.useStreamingRank),
    enablePreferredWebLaunch:
      source.enablePreferredWebLaunch === undefined
        ? DEFAULT_DRAW_SETTINGS.enablePreferredWebLaunch
        : Boolean(source.enablePreferredWebLaunch),
    rentFrom: normalizeRentFrom(source.rentFrom),
    theaterModeEnabled: Boolean(source.theaterModeEnabled),
    prerollCaptionsEnabled: Boolean(source.prerollCaptionsEnabled),
    selectedRatings: normalizeSelectedRatings(source.selectedRatings),
    includeUnknownRatings:
      source.includeUnknownRatings === undefined
        ? DEFAULT_DRAW_SETTINGS.includeUnknownRatings
        : Boolean(source.includeUnknownRatings),
    selectedGenres: normalizeSelectedGenres(source.selectedGenres),
    skippedGenres: normalizeSkippedGenres(source.skippedGenres, normalizeSelectedGenres(source.selectedGenres)),
    includeUnknownGenres:
      source.includeUnknownGenres === undefined
        ? DEFAULT_DRAW_SETTINGS.includeUnknownGenres
        : Boolean(source.includeUnknownGenres),
    runtimeMinMinutes,
    runtimeMaxMinutes,
    includeUnknownRuntime:
      source.includeUnknownRuntime === undefined
        ? DEFAULT_DRAW_SETTINGS.includeUnknownRuntime
        : Boolean(source.includeUnknownRuntime),
  };
}

/**
 * Turns saved draw settings into the filter object the draw and its readouts
 * take. Surfaces that edit filters in place (the dashboard's panel) build the
 * same object from their own local state; this is for surfaces that only read
 * the settings, so the two cannot disagree about what a saved setting means.
 *
 * `availableGenres` stands in for "all genres" when nothing is selected, since
 * the genre stage matches against a list rather than a wildcard.
 */
export function buildDrawFiltersFromSettings(
  settings,
  { userStreamingServices = [], availableGenres = DRAW_GENRE_OPTIONS } = {}
) {
  const normalized = normalizeDefaultDrawSettings(settings);
  const allowedGenres = Array.isArray(normalized.selectedGenres)
    ? normalized.selectedGenres
    : availableGenres;

  return {
    prioritizeByServices:
      normalized.prioritizeStreaming && (userStreamingServices || []).length > 0,
    prioritizeByServiceRank: normalized.useStreamingRank,
    userStreamingServices: userStreamingServices || [],
    ratingFilter: {
      allowedRatings: normalized.selectedRatings,
      includeUnknown: normalized.includeUnknownRatings,
    },
    genreFilter: {
      allowedGenres,
      excludedGenres: normalized.skippedGenres,
      includeUnknown: normalized.includeUnknownGenres,
    },
    runtimeFilter: {
      minMinutes: normalized.runtimeMinMinutes,
      maxMinutes: normalized.runtimeMaxMinutes,
      includeUnknown: normalized.includeUnknownRuntime,
    },
  };
}
