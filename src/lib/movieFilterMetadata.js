import { getTmdbMovieFilterMetadata } from "./tmdbApi";
import { primeStreamingProvidersCache } from "./streamingProviders";
import { createEmptyStreamingProviderData } from "../utils/tmdbWatchProviders";
import { withOwnedMovie } from "./ownedMovies";

const FILTER_METADATA_CACHE_TTL_MS = 10 * 60 * 1000;
const filterMetadataCache = new Map();
const inflightRequests = new Map();

export function clearMovieFilterMetadataCache() {
  filterMetadataCache.clear();
  inflightRequests.clear();
}

// The cache holds TMDB's answer alone; your marks go over it on the way out,
// so a mark made since still counts and an account switch leaves none behind.
export async function fetchMovieFilterMetadata(tmdbId) {
  const metadata = await readMovieFilterMetadata(tmdbId);
  const numericId = Number(tmdbId);
  return Number.isInteger(numericId) && numericId > 0 ? withOwnedMovie(numericId, metadata) : metadata;
}

async function readMovieFilterMetadata(tmdbId) {
  const numericId = Number(tmdbId);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return {
      details: {},
      ...createEmptyStreamingProviderData("US"),
    };
  }

  const now = Date.now();
  const cached = filterMetadataCache.get(numericId);
  if (cached && cached.expiresAt > now) return cached.value;

  const inflight = inflightRequests.get(numericId);
  if (inflight) return inflight;

  const requestPromise = getTmdbMovieFilterMetadata(numericId)
    .then((metadata) => {
      const value = {
        details: metadata?.details || {},
        providers: metadata?.providers || [],
        providerLogos: metadata?.providerLogos || {},
        availability: metadata?.availability || {},
        watchUrl: metadata?.watchUrl || null,
        status: metadata?.status || "ready",
        region: metadata?.region || "US",
        fetchedAt: metadata?.fetchedAt || null,
      };
      filterMetadataCache.set(numericId, {
        value,
        expiresAt: Date.now() + FILTER_METADATA_CACHE_TTL_MS,
      });
      primeStreamingProvidersCache(numericId, value);
      return value;
    })
    .finally(() => {
      inflightRequests.delete(numericId);
    });

  inflightRequests.set(numericId, requestPromise);
  return requestPromise;
}
