import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getTmdbMovieFilterMetadata: vi.fn(),
  primeStreamingProvidersCache: vi.fn(),
  ownedIds: new Set(),
}));

vi.mock("../ownedMovies", async () => {
  const { withOwnedService } = await import("../../utils/ownedMovies");
  return {
    withOwnedMovie: async (tmdbId, data) => withOwnedService(data, mocks.ownedIds.has(Number(tmdbId))),
  };
});

vi.mock("../tmdbApi", () => ({
  getTmdbMovieFilterMetadata: mocks.getTmdbMovieFilterMetadata,
}));

vi.mock("../streamingProviders", () => ({
  primeStreamingProvidersCache: mocks.primeStreamingProvidersCache,
}));

import {
  clearMovieFilterMetadataCache,
  fetchMovieFilterMetadata,
} from "../movieFilterMetadata";

describe("movieFilterMetadata", () => {
  beforeEach(() => {
    clearMovieFilterMetadataCache();
    mocks.getTmdbMovieFilterMetadata.mockReset();
    mocks.primeStreamingProvidersCache.mockReset();
    mocks.ownedIds = new Set();
  });

  it("lays your mark over the combined read without caching it", async () => {
    mocks.getTmdbMovieFilterMetadata.mockResolvedValue({
      details: { runtime: 100 },
      providers: ["Netflix"],
      availability: { subscription: [{ name: "Netflix" }] },
    });
    mocks.ownedIds = new Set([42]);
    const marked = await fetchMovieFilterMetadata(42);
    expect(marked.providers).toEqual(["I have it", "Netflix"]);
    expect(marked.details).toEqual({ runtime: 100 });
    expect(mocks.primeStreamingProvidersCache.mock.calls[0][1].providers).toEqual(["Netflix"]);

    mocks.ownedIds = new Set();
    expect((await fetchMovieFilterMetadata(42)).providers).toEqual(["Netflix"]);
  });

  it("returns a no-lookup fallback for custom ids", async () => {
    await expect(fetchMovieFilterMetadata(-1)).resolves.toEqual({
      details: {},
      providers: [],
      providerLogos: {},
      availability: {
        subscription: [],
        free: [],
        ads: [],
        rent: [],
        buy: [],
      },
      watchUrl: null,
      region: "US",
      fetchedAt: null,
      status: "unavailable",
    });
    expect(mocks.getTmdbMovieFilterMetadata).not.toHaveBeenCalled();
  });

  it("deduplicates, caches, and primes combined provider metadata", async () => {
    let resolveRequest;
    mocks.getTmdbMovieFilterMetadata.mockImplementation(
      () => new Promise((resolve) => {
        resolveRequest = resolve;
      })
    );

    const first = fetchMovieFilterMetadata(77);
    const second = fetchMovieFilterMetadata(77);
    expect(mocks.getTmdbMovieFilterMetadata).toHaveBeenCalledTimes(1);

    resolveRequest({
      details: { id: 77 },
      providers: ["Netflix"],
      region: "US",
      fetchedAt: "2026-08-27T00:00:00.000Z",
    });

    const [firstResult, secondResult] = await Promise.all([first, second]);
    const warmResult = await fetchMovieFilterMetadata(77);
    expect(secondResult).toEqual(firstResult);
    expect(warmResult).toEqual(firstResult);
    expect(mocks.getTmdbMovieFilterMetadata).toHaveBeenCalledTimes(1);
    expect(mocks.primeStreamingProvidersCache).toHaveBeenCalledWith(77, firstResult);
  });
});
