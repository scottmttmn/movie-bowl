import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const owned = vi.hoisted(() => ({ ids: new Set(), version: 0, listeners: new Set() }));

vi.mock("../../lib/ownedMovies", () => ({
  isMovieOwned: (id) => owned.ids.has(Number(id)),
  loadOwnedMovies: async () => {},
  getOwnedMoviesVersion: () => owned.version,
  subscribeOwnedMovies: (listener) => {
    owned.listeners.add(listener);
    return () => owned.listeners.delete(listener);
  },
  setMovieOwned: async () => ({ ok: true }),
}));

import { useLiveOwnedProviders } from "../useOwnedMovies";

function setOwned(ids) {
  owned.ids = new Set(ids);
  owned.version += 1;
  owned.listeners.forEach((listener) => listener());
}

describe("useLiveOwnedProviders", () => {
  beforeEach(() => {
    owned.ids = new Set();
  });

  it("follows a mark pressed after the providers were fetched", () => {
    const providers = ["Netflix"];
    const { result } = renderHook(() => useLiveOwnedProviders(1793, providers));
    expect(result.current).toEqual(["Netflix"]);

    act(() => setOwned([1793]));
    expect(result.current).toEqual(["I have it", "Netflix"]);

    act(() => setOwned([]));
    expect(result.current).toEqual(["Netflix"]);
  });

  it("drops a stale mark the fetch carried, and ignores custom titles", () => {
    const { result } = renderHook(() => useLiveOwnedProviders(-4, ["I have it", "Hulu"]));
    expect(result.current).toEqual(["Hulu"]);
  });
});
