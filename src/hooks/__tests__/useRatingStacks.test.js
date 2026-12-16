import { describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import useRatingStacks from "../useRatingStacks";

const details = (certification) => ({
  release_dates: { results: [{ iso_3166_1: "US", release_dates: [{ certification }] }] },
});

function metadata(cached) {
  return {
    isMetadataPending: false,
    isMetadataCached: (tmdbId) => tmdbId in cached,
    fetchMovieDetails: vi.fn(async (tmdbId) => details(cached[tmdbId])),
  };
}

const MOVIES = [
  { id: "a", tmdb_id: 1 },
  { id: "b", tmdb_id: 2 },
  { id: "c", tmdb_id: 3 },
  { id: "d", tmdb_id: -1 },
  { id: "e", tmdb_id: 4 },
  { id: "f", tmdb_id: 5, local_status: "syncing" },
];

describe("useRatingStacks", () => {
  it("counts each step from the bowl's cache alone, with hand-added titles unrated", async () => {
    const source = metadata({ 1: "PG", 2: "NC-17", 3: "", 5: "G" });
    const { result } = renderHook(() => useRatingStacks(MOVIES, source, true));
    await waitFor(() => expect(result.current).not.toBeNull());
    // Movie 4 is not cached yet, so it sits out rather than being guessed.
    expect(result.current).toEqual({ G: 0, PG: 1, "PG-13": 0, R: 1, unknown: 2 });
    expect(source.fetchMovieDetails).not.toHaveBeenCalledWith(4);
  });

  it("reads nothing while the filter is closed or the cache is still loading", async () => {
    const closed = metadata({ 1: "PG" });
    renderHook(() => useRatingStacks(MOVIES, closed, false));
    const pending = { ...metadata({ 1: "PG" }), isMetadataPending: true };
    const { result } = renderHook(() => useRatingStacks(MOVIES, pending, true));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(closed.fetchMovieDetails).not.toHaveBeenCalled();
    expect(pending.fetchMovieDetails).not.toHaveBeenCalled();
    expect(result.current).toBeNull();
  });
});
