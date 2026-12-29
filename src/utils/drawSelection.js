import {
  resolveStreamingDrawPool,
  selectFromResolvedDrawPool,
} from "./selectDrawCandidate.js";
import { extractUsMovieRating, MPAA_RATING_OPTIONS, normalizeMpaaRating } from "./movieRatings.js";
import { createFilterMetadataFetchers } from "./filterMetadataFetchers.js";
import { filterSlipsByTag } from "./slips.js";
import { filterSeenMovies } from "./skipSeen.js";

const MOVIE_RATING_CACHE_TTL_MS = 60 * 60 * 1000;
const movieRatingCache = new Map();

export function clearDrawSelectionCache() {
  movieRatingCache.clear();
}

async function getCachedMovieRating(tmdbId, fetchMovieDetails) {
  const now = Date.now();
  const cached = movieRatingCache.get(tmdbId);
  if (cached && cached.expiresAt > now) return cached.rating;

  try {
    const details = await fetchMovieDetails(tmdbId);
    const rating = extractUsMovieRating(details);
    movieRatingCache.set(tmdbId, {
      rating,
      expiresAt: now + MOVIE_RATING_CACHE_TTL_MS,
    });
    return rating;
  } catch (error) {
    console.error("[drawSelection] Failed to fetch movie rating", error);
    movieRatingCache.set(tmdbId, {
      rating: null,
      expiresAt: now + 5 * 60 * 1000,
    });
    return null;
  }
}

async function filterCandidatesByRating(movies, ratingFilter, fetchMovieDetails) {
  const normalizedAllowedRatings = new Set(
    (ratingFilter.allowedRatings || [])
      .map((rating) => normalizeMpaaRating(rating))
      .filter(Boolean)
  );
  const includeUnknownRatings = ratingFilter.includeUnknown !== false;

  const ratedCandidates = await Promise.all(
    movies.map(async (movie) => {
      const tmdbId = Number(movie?.tmdb_id);
      if (!Number.isFinite(tmdbId) || tmdbId <= 0) {
        return { movie, rating: null };
      }
      return {
        movie,
        rating: await getCachedMovieRating(tmdbId, fetchMovieDetails),
      };
    })
  );

  return ratedCandidates
    .filter(({ rating }) => {
      if (!rating) return includeUnknownRatings;
      return normalizedAllowedRatings.has(rating);
    })
    .map(({ movie }) => movie);
}

function filterCandidatesByRuntime(movies, runtimeFilter) {
  const minRuntime = Number(runtimeFilter.minMinutes);
  const maxRuntime = Number(runtimeFilter.maxMinutes);
  const includeUnknownRuntime = runtimeFilter.includeUnknown !== false;
  if (!Number.isFinite(minRuntime) || !Number.isFinite(maxRuntime) || minRuntime < 0 || maxRuntime <= 0) {
    return movies;
  }
  const lowerBound = Math.min(minRuntime, maxRuntime);
  const upperBound = Math.max(minRuntime, maxRuntime);

  return movies.filter((movie) => {
    const runtime = Number(movie?.runtime);
    if (!Number.isFinite(runtime) || runtime <= 0) {
      return includeUnknownRuntime;
    }
    return runtime >= lowerBound && runtime <= upperBound;
  });
}

function normalizeGenresFromMovie(movie) {
  if (!Array.isArray(movie?.genres)) return [];
  return movie.genres
    .map((genre) => {
      if (typeof genre === "string") return genre.trim().toLowerCase();
      if (genre?.name) return String(genre.name).trim().toLowerCase();
      return "";
    })
    .filter(Boolean);
}

function filterCandidatesByGenre(movies, genreFilter) {
  const normalizedAllowedGenres = new Set(
    (genreFilter.allowedGenres || [])
      .map((genre) => String(genre).trim().toLowerCase())
      .filter(Boolean)
  );
  const normalizedExcludedGenres = new Set(
    (genreFilter.excludedGenres || [])
      .map((genre) => String(genre).trim().toLowerCase())
      .filter(Boolean)
  );
  const includeUnknownGenres = genreFilter.includeUnknown !== false;

  return movies.filter((movie) => {
    const genres = normalizeGenresFromMovie(movie);
    if (genres.length === 0) return includeUnknownGenres;
    // A skipped genre takes the movie out whatever else it is: "no horror"
    // means no horror-comedy either.
    if (genres.some((genre) => normalizedExcludedGenres.has(genre))) return false;
    if (normalizedAllowedGenres.size === 0) return false;
    return genres.some((genre) => normalizedAllowedGenres.has(genre));
  });
}

// Genre and runtime live on bowl_movies, so callers that need a lookup budget
// can shrink the pool synchronously before deciding whether any network work is
// necessary. Keep this helper on the same private filters the draw uses so a
// presentation readout cannot drift from selection behavior.
export function getLocallyFilteredCandidates(
  movies,
  { genreFilter = null, runtimeFilter = null, tagFilter = null, seenFilter = null } = {}
) {
  let candidates = Array.isArray(movies) ? movies : [];
  if (seenFilter) candidates = filterSeenMovies(candidates, seenFilter);
  if (tagFilter) candidates = filterSlipsByTag(candidates, tagFilter);
  if (genreFilter) candidates = filterCandidatesByGenre(candidates, genreFilter);
  if (runtimeFilter) candidates = filterCandidatesByRuntime(candidates, runtimeFilter);
  return candidates;
}

// A rating filter that allows every rating and keeps unknowns cannot remove
// anything, so callers can skip the stage entirely — and with it one TMDB
// lookup per title. This is the default state of the draw filters, which is
// why the pool count is free for most bowls.
export function isRatingFilterExhaustive(ratingFilter) {
  if (!ratingFilter) return true;
  if (ratingFilter.includeUnknown === false) return false;

  const allowed = new Set(
    (ratingFilter.allowedRatings || [])
      .map((rating) => normalizeMpaaRating(rating))
      .filter(Boolean)
  );
  return MPAA_RATING_OPTIONS.every((rating) => allowed.has(rating));
}

/**
 * Applies the draw filters and returns the surviving pool.
 *
 * The filters are conjunctive, so the surviving set never depends on the order
 * they run in — only on which message a user sees when one of them empties the
 * pool. `getDrawSelection` keeps rating first so that message stays what it has
 * always been; `ratingLast` exists for the pool count, which has no messages to
 * preserve and wants the free row-local filters to shrink the set before it
 * pays a TMDB lookup per surviving title.
 */
export async function getDrawCandidates({
  remainingMovies,
  ratingFilter = null,
  genreFilter = null,
  runtimeFilter = null,
  tagFilter = null,
  seenFilter = null,
  fetchMovieDetails,
  ratingLast = false,
}) {
  if (!Array.isArray(remainingMovies) || remainingMovies.length === 0) {
    return { candidates: [], errorMessage: null };
  }

  const ratingStage = ratingFilter && {
    errorMessage: "No titles match your selected ratings. Check your filters.",
    run: (movies) => filterCandidatesByRating(movies, ratingFilter, fetchMovieDetails),
  };
  const cheapStages = [
    seenFilter?.skippedIds?.length > 0 && {
      errorMessage: "Someone here has seen everything left in the past year.",
      run: (movies) => filterSeenMovies(movies, seenFilter),
    },
    tagFilter?.excluded?.length > 0 && {
      errorMessage: "Nothing in the bowl matches your filter. Check your filters.",
      run: (movies) => filterSlipsByTag(movies, tagFilter),
    },
    genreFilter && {
      errorMessage: "No titles match your genre filter. Check your filters.",
      run: (movies) => filterCandidatesByGenre(movies, genreFilter),
    },
    runtimeFilter && {
      errorMessage: "No titles match your runtime filter. Check your filters.",
      run: (movies) => filterCandidatesByRuntime(movies, runtimeFilter),
    },
  ].filter(Boolean);

  const stages = (
    ratingLast ? [...cheapStages, ratingStage] : [ratingStage, ...cheapStages]
  ).filter(Boolean);

  let candidates = remainingMovies;
  for (const stage of stages) {
    candidates = await stage.run(candidates);
    if (candidates.length === 0) {
      return { candidates: [], errorMessage: stage.errorMessage };
    }
  }

  return { candidates, errorMessage: null };
}

export async function getDrawSelection({
  remainingMovies,
  prioritizeByServices = false,
  prioritizeByServiceRank = true,
  userStreamingServices = [],
  ratingFilter = null,
  genreFilter = null,
  runtimeFilter = null,
  tagFilter = null,
  seenFilter = null,
  fetchProviders,
  fetchMovieDetails,
  fetchFilterMetadata,
  randomFn,
  drawMethod,
}) {
  if (!Array.isArray(remainingMovies) || remainingMovies.length === 0) {
    return { selected: null, errorMessage: null };
  }

  const { candidates, errorMessage } = await getResolvedDrawPool({
    remainingMovies,
    prioritizeByServices,
    prioritizeByServiceRank,
    userStreamingServices,
    ratingFilter,
    genreFilter,
    runtimeFilter,
    tagFilter,
    seenFilter,
    fetchProviders,
    fetchMovieDetails,
    fetchFilterMetadata,
  });
  if (errorMessage) {
    return { selected: null, errorMessage };
  }

  const selected = await selectFromResolvedDrawPool(candidates, {
    fetchProviders,
    randomFn,
    drawMethod,
  });

  // The pool travels with the pick so the reveal can show what it was drawn from.
  return { selected, candidates, errorMessage: null };
}

/**
 * Resolves the complete pool a draw method may use. Ordinary filters run first,
 * then streaming priority, matching both the persisted draw and its readouts.
 */
export async function getResolvedDrawPool({
  remainingMovies,
  prioritizeByServices = false,
  prioritizeByServiceRank = true,
  userStreamingServices = [],
  ratingFilter = null,
  genreFilter = null,
  runtimeFilter = null,
  tagFilter = null,
  seenFilter = null,
  fetchProviders,
  fetchMovieDetails,
  fetchFilterMetadata,
}) {
  if (!Array.isArray(remainingMovies) || remainingMovies.length === 0) {
    return { candidates: [], errorMessage: null };
  }

  const ratingFilterForSelection = isRatingFilterExhaustive(ratingFilter)
    ? null
    : ratingFilter;
  const canPrioritizeStreaming =
    prioritizeByServices && (userStreamingServices || []).length > 0;
  const { movieDetailsFetcher, providersFetcher } = createFilterMetadataFetchers({
    shouldCombineMetadata: Boolean(
      ratingFilterForSelection &&
        canPrioritizeStreaming &&
        typeof fetchFilterMetadata === "function"
    ),
    fetchMovieDetails,
    fetchProviders,
    fetchFilterMetadata,
  });

  const { candidates: filteredCandidates, errorMessage } = await getDrawCandidates({
    remainingMovies,
    ratingFilter: ratingFilterForSelection,
    genreFilter,
    runtimeFilter,
    tagFilter,
    seenFilter,
    fetchMovieDetails: movieDetailsFetcher,
  });
  if (errorMessage) return { candidates: [], errorMessage };

  const candidates = await resolveStreamingDrawPool(filteredCandidates, {
    prioritizeByServices,
    prioritizeByServiceRank,
    userStreamingServices,
    fetchProviders: providersFetcher,
  });

  return { candidates, errorMessage: null };
}
