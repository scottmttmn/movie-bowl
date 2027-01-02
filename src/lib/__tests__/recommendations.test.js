import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("../supabase", () => ({ supabase: { rpc: mocks.rpc } }));

import { createRecommendation, fetchRecommendation } from "../recommendations";
import { buildRecommendedNote } from "../../utils/recommendations";
import { MAX_MOVIE_NOTE_LENGTH } from "../../utils/movieNote";

beforeEach(() => {
  mocks.rpc.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("recommendations", () => {
  it("makes a link from the movie and the trimmed note", async () => {
    mocks.rpc.mockResolvedValue({ data: "abc", error: null });
    await expect(createRecommendation({ tmdbId: 655, note: "  Watch it.  " })).resolves.toEqual({
      ok: true,
      url: `${window.location.origin}/r/abc`,
    });
    expect(mocks.rpc).toHaveBeenCalledWith("create_movie_recommendation", { p_tmdb_id: 655, p_note: "Watch it." });
  });

  it("says the daily limit in the database's words, and anything else in its own", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "Try again tomorrow." } });
    await expect(createRecommendation({ tmdbId: 655, note: "" })).resolves.toEqual({ ok: false, message: "Try again tomorrow." });
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "XX000", message: "internal" } });
    const failed = await createRecommendation({ tmdbId: 655, note: "" });
    expect(failed).toEqual({ ok: false, message: "Could not make the link. Please try again." });
  });

  it("reads a link, and tells an unknown one from a failed read", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { tmdb_id: 655, note: null, from_name: null }, error: null });
    await expect(fetchRecommendation("t")).resolves.toEqual({ status: "ready", tmdbId: 655, note: null, fromName: "" });
    mocks.rpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(fetchRecommendation("t")).resolves.toEqual({ status: "off" });
    mocks.rpc.mockRejectedValueOnce(new Error("down"));
    await expect(fetchRecommendation("t")).resolves.toEqual({ status: "error" });
  });
});

describe("buildRecommendedNote", () => {
  it("puts the sender's name in front of their words, and always fits a slip", () => {
    expect(buildRecommendedNote({ note: "Watch it.", fromName: "Scott" })).toBe("Scott: Watch it.");
    expect(buildRecommendedNote({ note: null, fromName: "Scott" })).toBe("Recommended by Scott");
    expect(buildRecommendedNote({ note: "Watch it.", fromName: "" })).toBe("Watch it.");
    expect(buildRecommendedNote({ note: "", fromName: "" })).toBeNull();
    expect(buildRecommendedNote({ note: "a".repeat(600), fromName: "Scott" })).toHaveLength(MAX_MOVIE_NOTE_LENGTH);
  });
});
