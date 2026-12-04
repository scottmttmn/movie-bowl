import { describe, expect, it, vi } from "vitest";
import { getStreamingPriorityPool, selectDrawCandidate } from "../selectDrawCandidate";
import { withOwnedService } from "../ownedMovies";

const REMAINING = [
  { id: "m1", tmdb_id: 101, title: "Movie A" },
  { id: "m2", tmdb_id: 202, title: "Movie B" },
  { id: "m3", tmdb_id: 303, title: "Movie C" },
];

describe("selectDrawCandidate", () => {
  it("draws contributor buckets with equal first-stage odds", async () => {
    const userOneMovies = Array.from({ length: 25 }, (_, index) => ({
      id: `u1-${index + 1}`,
      tmdb_id: 1000 + index,
      title: `User One Movie ${index + 1}`,
      added_by: "user-1",
    }));
    const userTwoMovies = Array.from({ length: 10 }, (_, index) => ({
      id: `u2-${index + 1}`,
      tmdb_id: 2000 + index,
      title: `User Two Movie ${index + 1}`,
      added_by: "user-2",
    }));
    const randomValues = [0.75, 0];
    const fetchProviders = vi.fn(async () => ({ providers: [], region: "US", fetchedAt: null }));

    const selected = await selectDrawCandidate([...userOneMovies, ...userTwoMovies], {
      prioritizeByServices: false,
      fetchProviders,
      randomFn: () => randomValues.shift() ?? 0,
    });

    expect(selected.movie.id).toBe("u2-1");
    expect(fetchProviders).toHaveBeenCalledWith(2000);
  });

  it("draws uniformly within the selected contributor bucket", async () => {
    const movies = [
      { id: "u1-1", tmdb_id: 101, title: "Movie A", added_by: "user-1" },
      { id: "u2-1", tmdb_id: 201, title: "Movie B", added_by: "user-2" },
      { id: "u2-2", tmdb_id: 202, title: "Movie C", added_by: "user-2" },
      { id: "u2-3", tmdb_id: 203, title: "Movie D", added_by: "user-2" },
    ];
    const randomValues = [0.75, 0.6];
    const fetchProviders = vi.fn(async () => ({ providers: [], region: "US", fetchedAt: null }));

    const selected = await selectDrawCandidate(movies, {
      prioritizeByServices: false,
      fetchProviders,
      randomFn: () => randomValues.shift() ?? 0,
    });

    expect(selected.movie.id).toBe("u2-2");
    expect(fetchProviders).toHaveBeenCalledWith(202);
  });

  it("puts guest-link rows in the inviter bucket", async () => {
    const movies = [
      {
        id: "inviter-guest",
        tmdb_id: 101,
        title: "Guest Pick",
        added_by: "inviter",
        added_by_name: "Dad",
      },
      {
        id: "other-member",
        tmdb_id: 202,
        title: "Other Pick",
        added_by: "other",
      },
    ];
    const randomValues = [0, 0];
    const fetchProviders = vi.fn(async () => ({ providers: [], region: "US", fetchedAt: null }));

    const selected = await selectDrawCandidate(movies, {
      prioritizeByServices: false,
      fetchProviders,
      randomFn: () => randomValues.shift() ?? 0,
    });

    expect(selected.movie.id).toBe("inviter-guest");
  });

  it("draws randomly from all titles when prioritize is off", async () => {
    const fetchProviders = vi.fn(async () => ({
      providers: ["Netflix"],
      region: "US",
      fetchedAt: "2026-02-23T00:00:00.000Z",
    }));

    const selected = await selectDrawCandidate(REMAINING, {
      prioritizeByServices: false,
      userStreamingServices: ["Netflix"],
      fetchProviders,
      randomFn: () => 0.7,
    });

    expect(selected.movie.id).toBe("m3");
    expect(fetchProviders).toHaveBeenCalledTimes(1);
    expect(fetchProviders).toHaveBeenCalledWith(303);
  });

  it("draws from matching titles when prioritize is on and matches exist", async () => {
    const fetchProviders = vi.fn(async (tmdbId) => {
      if (tmdbId === 101) return { providers: ["Netflix"], region: "US", fetchedAt: null };
      if (tmdbId === 202) return { providers: ["Hulu"], region: "US", fetchedAt: null };
      return { providers: ["Max"], region: "US", fetchedAt: null };
    });

    const selected = await selectDrawCandidate(REMAINING, {
      prioritizeByServices: true,
      userStreamingServices: ["hulu", "disney+"],
      fetchProviders,
      randomFn: () => 0.2,
    });

    expect(selected.movie.id).toBe("m2");
    expect(selected.providers).toEqual(["Hulu"]);
    expect(fetchProviders).toHaveBeenCalledTimes(3);
  });

  it("prioritizes by service rank before randomizing", async () => {
    const fetchProviders = vi.fn(async (tmdbId) => {
      if (tmdbId === 101) return { providers: ["Netflix"], region: "US", fetchedAt: null };
      if (tmdbId === 202) return { providers: ["Hulu"], region: "US", fetchedAt: null };
      return { providers: ["Netflix", "Hulu"], region: "US", fetchedAt: null };
    });

    const selected = await selectDrawCandidate(REMAINING, {
      prioritizeByServices: true,
      userStreamingServices: ["Hulu", "Netflix"],
      fetchProviders,
      randomFn: () => 0.9,
    });

    expect(["m2", "m3"]).toContain(selected.movie.id);
  });

  it("uses highest-ranked matching service when movie has multiple providers", async () => {
    const fetchProviders = vi.fn(async (tmdbId) => {
      if (tmdbId === 101) return { providers: ["Netflix", "Hulu"], region: "US", fetchedAt: null };
      if (tmdbId === 202) return { providers: ["Netflix"], region: "US", fetchedAt: null };
      return { providers: ["Max"], region: "US", fetchedAt: null };
    });

    const selected = await selectDrawCandidate(REMAINING, {
      prioritizeByServices: true,
      userStreamingServices: ["Hulu", "Netflix"],
      fetchProviders,
      randomFn: () => 0,
    });

    expect(selected.movie.id).toBe("m1");
  });

  it("falls back to all titles when prioritize is on but no matches exist", async () => {
    const fetchProviders = vi.fn(async (tmdbId) => {
      if (tmdbId === 101) return { providers: ["Max"], region: "US", fetchedAt: null };
      if (tmdbId === 202) return { providers: ["Peacock"], region: "US", fetchedAt: null };
      return { providers: ["Paramount+"], region: "US", fetchedAt: null };
    });

    const selected = await selectDrawCandidate(REMAINING, {
      prioritizeByServices: true,
      userStreamingServices: ["Netflix"],
      fetchProviders,
      randomFn: () => 0.34,
    });

    expect(selected.movie.id).toBe("m2");
    expect(fetchProviders).toHaveBeenCalledTimes(3);
  });

  it("can ignore ranking and draw from any matched service when configured", async () => {
    const fetchProviders = vi.fn(async (tmdbId) => {
      if (tmdbId === 101) return { providers: ["Netflix"], region: "US", fetchedAt: null };
      if (tmdbId === 202) return { providers: ["Hulu"], region: "US", fetchedAt: null };
      return { providers: ["Max"], region: "US", fetchedAt: null };
    });

    const selected = await selectDrawCandidate(REMAINING, {
      prioritizeByServices: true,
      prioritizeByServiceRank: false,
      userStreamingServices: ["Hulu", "Netflix"],
      fetchProviders,
      randomFn: () => 0,
    });

    expect(["m1", "m2"]).toContain(selected.movie.id);
  });

  it("falls back to all titles when prioritize is on but user has no services", async () => {
    const fetchProviders = vi.fn(async () => ({
      providers: ["Netflix"],
      region: "US",
      fetchedAt: null,
    }));

    const selected = await selectDrawCandidate(REMAINING, {
      prioritizeByServices: true,
      userStreamingServices: [],
      fetchProviders,
      randomFn: () => 0,
    });

    expect(selected.movie.id).toBe("m1");
    expect(fetchProviders).toHaveBeenCalledTimes(1);
    expect(fetchProviders).toHaveBeenCalledWith(101);
  });

  it("does not call provider API for custom entries with non-positive tmdb id", async () => {
    const fetchProviders = vi.fn(async () => ({
      providers: ["Netflix"],
      region: "US",
      fetchedAt: null,
    }));

    const selected = await selectDrawCandidate(
      [{ id: "m-custom", tmdb_id: -42, title: "Wildcard" }],
      {
        prioritizeByServices: false,
        userStreamingServices: ["Netflix"],
        fetchProviders,
        randomFn: () => 0,
      }
    );

    expect(selected.movie.id).toBe("m-custom");
    expect(selected.providers).toEqual([]);
    expect(fetchProviders).not.toHaveBeenCalled();
  });

  it("keeps manual titles out of a prioritized pool when a service match exists", async () => {
    const fetchProviders = vi.fn(async () => ({
      providers: ["Netflix"],
      region: "US",
      fetchedAt: null,
    }));

    const selected = await selectDrawCandidate(
      [
        { id: "matched", tmdb_id: 101, title: "Matched" },
        { id: "manual", tmdb_id: -42, title: "Manual" },
      ],
      {
        prioritizeByServices: true,
        userStreamingServices: ["Netflix"],
        fetchProviders,
        randomFn: () => 0.99,
        drawMethod: "title_first",
      }
    );

    expect(selected.movie.id).toBe("matched");
    expect(fetchProviders).toHaveBeenCalledTimes(1);
  });

  it("restores manual titles when streaming priority has no matches", async () => {
    const fetchProviders = vi.fn(async () => ({
      providers: ["Paramount+"],
      region: "US",
      fetchedAt: null,
    }));

    const selected = await selectDrawCandidate(
      [
        { id: "unmatched", tmdb_id: 101, title: "Unmatched" },
        { id: "manual", tmdb_id: -42, title: "Manual" },
      ],
      {
        prioritizeByServices: true,
        userStreamingServices: ["Netflix"],
        fetchProviders,
        randomFn: () => 0.99,
        drawMethod: "title_first",
      }
    );

    expect(selected.movie.id).toBe("manual");
    expect(selected.providers).toEqual([]);
    expect(fetchProviders).toHaveBeenCalledTimes(1);
  });

  it("draws by the bowl's method instead of contributor buckets when asked", async () => {
    const movies = [
      { id: "u1-1", tmdb_id: 101, title: "Movie A", added_by: "user-1" },
      { id: "u1-2", tmdb_id: 102, title: "Movie B", added_by: "user-1" },
      { id: "u1-3", tmdb_id: 103, title: "Movie C", added_by: "user-1" },
      { id: "u2-1", tmdb_id: 201, title: "Movie D", added_by: "user-2" },
    ];
    const fetchProviders = vi.fn(async () => ({ providers: [], region: "US", fetchedAt: null }));

    // Person-first would read 0.5 as "the second of two contributors"; title-first
    // reads it as "the third of four titles".
    const selected = await selectDrawCandidate(movies, {
      prioritizeByServices: false,
      fetchProviders,
      randomFn: () => 0.5,
      drawMethod: "title_first",
    });

    expect(selected.movie.id).toBe("u1-3");
  });

  it("applies the method to the streaming-narrowed pool, not the full one", async () => {
    const movies = [
      { id: "u1-1", tmdb_id: 101, title: "Movie A", added_by: "user-1" },
      { id: "u1-2", tmdb_id: 102, title: "Movie B", added_by: "user-1" },
      { id: "u2-1", tmdb_id: 201, title: "Movie C", added_by: "user-2" },
    ];
    const fetchProviders = vi.fn(async (tmdbId) => {
      if (tmdbId === 101) return { providers: ["Netflix"], region: "US", fetchedAt: null };
      return { providers: ["Max"], region: "US", fetchedAt: null };
    });

    // Only Movie A is on Netflix, so a title-first draw over the narrowed pool
    // has exactly one title to choose from however the random lands.
    const selected = await selectDrawCandidate(movies, {
      prioritizeByServices: true,
      userStreamingServices: ["Netflix"],
      fetchProviders,
      randomFn: () => 0.9,
      drawMethod: "title_first",
    });

    expect(selected.movie.id).toBe("u1-1");
  });

  it("ignores an unknown method rather than failing the draw", async () => {
    const movies = [
      { id: "u1-1", tmdb_id: 101, title: "Movie A", added_by: "user-1" },
      { id: "u2-1", tmdb_id: 201, title: "Movie B", added_by: "user-2" },
    ];
    const fetchProviders = vi.fn(async () => ({ providers: [], region: "US", fetchedAt: null }));

    const selected = await selectDrawCandidate(movies, {
      prioritizeByServices: false,
      fetchProviders,
      randomFn: () => 0,
      drawMethod: "future_method",
    });

    expect(selected.movie.id).toBe("u1-1");
  });

  it("requires the atomic RPC for rotation instead of silently picking in the client", async () => {
    const fetchProviders = vi.fn(async () => ({ providers: [], region: "US", fetchedAt: null }));

    await expect(
      selectDrawCandidate(REMAINING, {
        prioritizeByServices: false,
        fetchProviders,
        drawMethod: "rotation",
      })
    ).rejects.toThrow(/atomic draw rpc/i);
  });

  // A marked movie is carried by "I have it", which ranks like any service.
  describe("movies you have", () => {
    const owned = new Set([101]);
    const fetchProviders = async (tmdbId) => withOwnedService(
      { providers: tmdbId === 202 ? ["Netflix"] : [], availability: {}, region: "US" },
      owned.has(tmdbId)
    );

    it("stay in a draw that favors your services, which would otherwise drop them", async () => {
      const { candidates, matchCount } = await getStreamingPriorityPool(REMAINING, {
        prioritizeByServiceRank: false,
        userStreamingServices: ["Netflix", "I have it"],
        fetchProviders,
      });
      expect(matchCount).toBe(2);
      expect(candidates.map((candidate) => candidate.movie.id)).toEqual(["m1", "m2"]);
    });

    it("lead or follow by where you ranked \"I have it\"", async () => {
      const last = await getStreamingPriorityPool(REMAINING, {
        userStreamingServices: ["Netflix", "I have it"],
        fetchProviders,
      });
      expect(last.topService).toBe("Netflix");
      expect(last.candidates.map((candidate) => candidate.movie.id)).toEqual(["m2"]);

      const first = await getStreamingPriorityPool(REMAINING, {
        userStreamingServices: ["I have it", "Netflix"],
        fetchProviders,
      });
      expect(first.topService).toBe("I have it");
      expect(first.candidates.map((candidate) => candidate.movie.id)).toEqual(["m1"]);
    });

    it("count for nothing once \"I have it\" is out of your services", async () => {
      const { matchCount } = await getStreamingPriorityPool(REMAINING, {
        userStreamingServices: ["Netflix"],
        fetchProviders,
      });
      expect(matchCount).toBe(1);
    });
  });
});
