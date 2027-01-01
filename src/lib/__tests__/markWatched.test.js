import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("../supabase", () => ({ supabase: { rpc: mocks.rpc } }));

import { markMovieWatched, undoMovieWatched } from "../markWatched";

describe("markWatched", () => {
  beforeEach(() => {
    mocks.rpc.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it("sends the day, the people and the thumb, and hands back the entry", async () => {
    mocks.rpc.mockResolvedValue({ data: { id: "watch-1" }, error: null });
    const result = await markMovieWatched({ movieId: "m1", watchedOn: "2026-12-30", withUserIds: ["u2"], rating: 1, requestId: "r1" });
    expect(result).toMatchObject({ ok: true, entry: { id: "watch-1" } });
    expect(mocks.rpc).toHaveBeenCalledWith("mark_own_bowl_movie_watched", expect.objectContaining({
      p_bowl_movie_id: "m1", p_watched_on: "2026-12-30", p_with_user_ids: ["u2"], p_rating: 1, p_request_id: "r1",
    }));
  });

  it("shows the database's own refusal, and never any other error", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "This movie is no longer available to mark as watched." } });
    expect((await markMovieWatched({ movieId: "m1" })).message).toBe("This movie is no longer available to mark as watched.");
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "XX000", message: "relation secret" } });
    expect((await markMovieWatched({ movieId: "m1" })).message).toBe("Could not mark this as watched. Please try again.");
    mocks.rpc.mockResolvedValueOnce({ data: null, error: null });
    expect((await markMovieWatched({ movieId: "m1" })).ok).toBe(false);
  });

  it("undoes, saying what could not go back", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { restored: 0, skipped: [{ bowl_name: "Friday" }] }, error: null });
    expect(await undoMovieWatched("watch-1")).toMatchObject({ ok: true, skipped: [{ bowl_name: "Friday" }] });
    mocks.rpc.mockRejectedValueOnce(new Error("boom"));
    expect(await undoMovieWatched("watch-1")).toMatchObject({ ok: false, message: "Could not undo this. Please try again." });
  });
});
