import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  pool: { rows: [], isLoading: false, errorMessage: "" },
  poolOptions: [],
  reload: vi.fn(),
  removeRows: vi.fn(),
  draw: vi.fn(),
  retrySave: vi.fn(),
  canRetrySave: false,
}));

vi.mock("../useSoloDrawPool", () => ({
  default: (userId, options) => {
    mocks.poolOptions.push(options);
    return { ...mocks.pool, reload: mocks.reload, removeRows: mocks.removeRows };
  },
}));
vi.mock("../useSoloDraw", () => ({
  default: () => ({
    draw: mocks.draw,
    retrySave: mocks.retrySave,
    dismissResult: vi.fn(),
    clearError: vi.fn(),
    isDrawing: false,
    errorMessage: "",
    canRetrySave: mocks.canRetrySave,
  }),
}));
// The reveal's schedule is its own hook's business: here it runs the draw and
// hands the movie straight to prepareMovie.
vi.mock("../useSoloDrawReveal", () => ({
  default: () => ({
    revealRun: null,
    isRevealing: false,
    revealCommittedDraw: async (action, { prepareMovie }) => {
      const movie = await action({ onPoolResolved: () => {} });
      return movie ? prepareMovie(movie) : null;
    },
  }),
}));

import useDrawForMyself from "../useDrawForMyself";

const row = (id, bowlId, tmdbId) => ({ id, bowl_id: bowlId, tmdb_id: tmdbId, title: id });

describe("useDrawForMyself", () => {
  beforeEach(() => {
    mocks.pool = {
      rows: [row("a", "here", 1), row("b", "here", 2), row("c", "other", 3), row("d", "other", 1)],
      isLoading: false,
      errorMessage: "",
    };
    mocks.poolOptions = [];
    mocks.reload.mockReset();
    mocks.removeRows.mockReset();
    mocks.draw.mockReset().mockImplementation(async (movies) => ({ ...movies[0], removedCopies: [{ id: "d" }] }));
    mocks.retrySave.mockReset().mockResolvedValue({ ...row("a", "here", 1), removedCopies: [] });
    mocks.canRetrySave = false;
  });

  it("starts on this bowl and counts one title per movie across your bowls", () => {
    const { result } = renderHook(() => useDrawForMyself({ userId: "u1", bowlId: "here" }));
    expect(result.current.scope).toBe("bowl");
    // "d" is the same movie as "a", in another bowl: one chance, one count.
    expect(result.current.counts).toEqual({ bowl: 2, all: 3 });
    expect(result.current.scopedRows.map((movie) => movie.id)).toEqual(["a", "b"]);

    act(() => result.current.setScope("all"));
    expect(result.current.scopedRows.map((movie) => movie.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("draws from your other bowls when none of yours are in this one", () => {
    const { result } = renderHook(() => useDrawForMyself({ userId: "u1", bowlId: "empty" }));
    expect(result.current.counts.bowl).toBe(0);
    expect(result.current.scope).toBe("all");
  });

  it("forgets the choice on another bowl", () => {
    const { result, rerender } = renderHook(({ bowlId }) => useDrawForMyself({ userId: "u1", bowlId }), {
      initialProps: { bowlId: "here" },
    });
    act(() => result.current.setScope("all"));
    rerender({ bowlId: "other" });
    expect(result.current.scope).toBe("bowl");
  });

  it("reads the pool only while it can be used, and again when your titles here change", () => {
    const { rerender } = renderHook(
      ({ enabled, refreshKey }) => useDrawForMyself({ userId: "u1", bowlId: "here", enabled, refreshKey }),
      { initialProps: { enabled: false, refreshKey: "a" } }
    );
    expect(mocks.poolOptions.at(-1)).toEqual({ enabled: false });
    rerender({ enabled: true, refreshKey: "a" });
    expect(mocks.poolOptions.at(-1)).toEqual({ enabled: true });
    expect(mocks.reload).not.toHaveBeenCalled();
    rerender({ enabled: true, refreshKey: "a,b" });
    expect(mocks.reload).toHaveBeenCalledTimes(1);
  });

  it("draws the chosen scope with the screen's filters and drops the copies it removed", async () => {
    const { result } = renderHook(() => useDrawForMyself({ userId: "u1", bowlId: "here" }));
    act(() => result.current.setScope("all"));
    const filters = { ratingFilter: { allowedRatings: ["PG"], includeUnknown: true } };
    const prepareMovie = vi.fn(async (movie) => ({ ...movie, detailed: true }));

    let drawn;
    await act(async () => {
      drawn = await result.current.run(filters, { prepareMovie });
    });

    expect(mocks.draw.mock.calls[0][0].map((movie) => movie.id)).toEqual(["a", "b", "c", "d"]);
    expect(mocks.draw.mock.calls[0][1]).toEqual(filters);
    expect(mocks.removeRows).toHaveBeenCalledWith(["d"]);
    expect(drawn.movie).toMatchObject({ id: "a", detailed: true });
    expect(drawn.pool.map((movie) => movie.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("finishes a failed save with its original pick rather than drawing again", async () => {
    mocks.canRetrySave = true;
    const { result } = renderHook(() => useDrawForMyself({ userId: "u1", bowlId: "here" }));
    await act(async () => {
      await result.current.retry();
    });
    expect(mocks.retrySave).toHaveBeenCalledTimes(1);
    expect(mocks.draw).not.toHaveBeenCalled();
  });
});
