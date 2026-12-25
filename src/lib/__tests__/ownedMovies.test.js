import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { state, supabaseMock } = vi.hoisted(() => {
  const state = {
    userId: "user-1",
    rows: [],
    readError: null,
    rpcResult: { data: ["Netflix", "I have it"], error: null },
    rpcCalls: [],
    authListener: null,
  };
  const supabaseMock = {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: state.userId ? { user: { id: state.userId } } : null } })),
      onAuthStateChange: vi.fn((listener) => {
        state.authListener = listener;
        return { data: { subscription: { unsubscribe() {} } } };
      }),
    },
    from: vi.fn(() => {
      const query = {
        select: () => query,
        order: () => query,
        range: async () => (state.readError
          ? { data: null, error: state.readError }
          : { data: state.rows, error: null }),
      };
      return query;
    }),
    rpc: vi.fn(async (name, args) => {
      state.rpcCalls.push([name, args]);
      return state.rpcResult;
    }),
  };
  return { state, supabaseMock };
});

vi.mock("../supabase", () => ({ supabase: supabaseMock }));

import {
  getCopyPlace,
  isMovieOwned,
  loadOwnedMovies,
  resetOwnedMovies,
  setCopyPlace,
  setMovieOwned,
  subscribeOwnedMovies,
  subscribeOwnedServicesSaved,
  withOwnedMovie,
} from "../ownedMovies";

beforeEach(() => {
  state.userId = "user-1";
  state.rows = [{ tmdb_id: 1793 }];
  state.readError = null;
  state.rpcResult = { data: ["Netflix", "I have it"], error: null };
  state.rpcCalls = [];
  resetOwnedMovies();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("ownedMovies", () => {
  it("reads your marks once and answers for every movie", async () => {
    await loadOwnedMovies();
    expect(isMovieOwned(1793)).toBe(true);
    expect(isMovieOwned("1793")).toBe(true);
    expect(isMovieOwned(655)).toBe(false);
    expect(isMovieOwned(-7)).toBe(false);
  });

  it("lays \"I have it\" over a marked movie's providers only", async () => {
    const answer = { providers: ["Netflix"], availability: { subscription: [{ name: "Netflix" }] } };
    expect((await withOwnedMovie(1793, answer)).providers).toEqual(["I have it", "Netflix"]);
    expect(await withOwnedMovie(655, answer)).toBe(answer);
  });

  it("treats a failed read as nothing marked rather than blocking the page", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.readError = new Error("offline");
    await loadOwnedMovies();
    expect(isMovieOwned(1793)).toBe(false);
    expect(console.error).toHaveBeenCalledWith("[ownedMovies] Failed to load your marked movies", state.readError);
  });

  it("does not hold the page for a read that never answers", async () => {
    vi.useFakeTimers();
    supabaseMock.auth.getSession.mockImplementationOnce(() => new Promise(() => {}));
    const load = loadOwnedMovies();
    await vi.advanceTimersByTimeAsync(4000);
    await expect(load).resolves.toBeUndefined();
    expect(isMovieOwned(1793)).toBe(false);
  });

  it("knows no marks while nobody is signed in", async () => {
    state.userId = null;
    await loadOwnedMovies();
    expect(isMovieOwned(1793)).toBe(false);
    expect(supabaseMock.from).not.toHaveBeenCalledWith("user_owned_movies");
  });

  it("marks a movie at once, saves it, and passes on the services the save returned", async () => {
    const heard = vi.fn();
    const stop = subscribeOwnedServicesSaved(heard);
    const saving = setMovieOwned(655, true);
    await loadOwnedMovies();
    const result = await saving;
    stop();

    expect(result).toEqual({ ok: true, services: ["Netflix", "I have it"] });
    expect(isMovieOwned(655)).toBe(true);
    expect(state.rpcCalls).toEqual([["set_my_movie_owned", { p_tmdb_id: 655, p_owned: true }]]);
    expect(heard).toHaveBeenCalledWith(["Netflix", "I have it"]);
  });

  it("puts a mark back when the save fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.rpcResult = { data: null, error: { code: "42501" } };
    const result = await setMovieOwned(1793, false);
    expect(result.ok).toBe(false);
    expect(result.message).toBe("Could not save that. Please try again.");
    expect(isMovieOwned(1793)).toBe(true);
  });

  it("reads where each copy is, and keeps it when the movie is marked again", async () => {
    state.rows = [{ tmdb_id: 1793, place: "disc" }, { tmdb_id: 655, place: null }];
    await loadOwnedMovies();
    expect([getCopyPlace(1793), getCopyPlace(655), getCopyPlace(42)]).toEqual(["disc", null, null]);
    await setMovieOwned(1793, true);
    expect(getCopyPlace(1793)).toBe("disc");
  });

  it("saves where a copy is, marking the movie too, and takes the answer back", async () => {
    expect((await setCopyPlace(655, "apple_tv")).ok).toBe(true);
    expect(isMovieOwned(655)).toBe(true);
    expect(getCopyPlace(655)).toBe("apple_tv");
    await setCopyPlace(655, null);
    expect(isMovieOwned(655)).toBe(true);
    expect(getCopyPlace(655)).toBeNull();
    expect(state.rpcCalls).toEqual([
      ["set_my_movie_copy_place", { p_tmdb_id: 655, p_place: "apple_tv" }],
      ["set_my_movie_copy_place", { p_tmdb_id: 655, p_place: null }],
    ]);
  });

  it("puts the last place back when saving a new one fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.rows = [{ tmdb_id: 1793, place: "disc" }];
    await loadOwnedMovies();
    state.rpcResult = { data: null, error: { code: "500" } };
    expect((await setCopyPlace(1793, "apple_tv")).ok).toBe(false);
    expect(getCopyPlace(1793)).toBe("disc");
    expect((await setMovieOwned(1793, false)).ok).toBe(false);
    expect(getCopyPlace(1793)).toBe("disc");
  });

  it("refuses a custom title without asking the database", async () => {
    expect((await setMovieOwned(-7, true)).ok).toBe(false);
    expect(state.rpcCalls).toEqual([]);
  });

  it("forgets one account's marks when another signs in", async () => {
    await loadOwnedMovies();
    expect(isMovieOwned(1793)).toBe(true);

    state.userId = "user-2";
    state.rows = [{ tmdb_id: 655 }];
    state.authListener("SIGNED_IN", { user: { id: "user-2" } });
    expect(isMovieOwned(1793)).toBe(false);

    await loadOwnedMovies();
    expect(isMovieOwned(655)).toBe(true);
  });

  it("drops a read that was still out when the account changed", async () => {
    let releaseFirst;
    const firstRead = new Promise((resolve) => { releaseFirst = resolve; });
    const original = supabaseMock.from.getMockImplementation();
    supabaseMock.from.mockImplementationOnce(() => {
      const query = {
        select: () => query,
        order: () => query,
        range: async () => { await firstRead; return { data: [{ tmdb_id: 1793 }], error: null }; },
      };
      return query;
    });
    state.authListener("INITIAL_SESSION", { user: { id: "user-1" } });
    const stale = loadOwnedMovies();
    await Promise.resolve();

    state.userId = "user-2";
    state.rows = [{ tmdb_id: 655 }];
    state.authListener("SIGNED_IN", { user: { id: "user-2" } });
    await loadOwnedMovies();
    expect(isMovieOwned(655)).toBe(true);

    releaseFirst();
    await stale;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(isMovieOwned(1793)).toBe(false);
    expect(isMovieOwned(655)).toBe(true);
    supabaseMock.from.mockImplementation(original);
  });

  it("keeps a mark saved while a slow first read was still out", async () => {
    vi.useFakeTimers();
    let releaseRead;
    const slowRead = new Promise((resolve) => { releaseRead = resolve; });
    const original = supabaseMock.from.getMockImplementation();
    supabaseMock.from.mockImplementationOnce(() => {
      const query = {
        select: () => query,
        order: () => query,
        range: async () => { await slowRead; return { data: [{ tmdb_id: 1793 }], error: null }; },
      };
      return query;
    });
    const saving = setMovieOwned(655, true);
    await vi.advanceTimersByTimeAsync(4000);
    expect((await saving).ok).toBe(true);
    expect(isMovieOwned(655)).toBe(true);

    releaseRead();
    await vi.advanceTimersByTimeAsync(0);
    expect(isMovieOwned(655)).toBe(true);
    expect(isMovieOwned(1793)).toBe(true);
    supabaseMock.from.mockImplementation(original);
  });

  it("keeps what a slow read brings back when a save made meanwhile fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.useFakeTimers();
    let releaseRead;
    const slowRead = new Promise((resolve) => { releaseRead = resolve; });
    supabaseMock.from.mockImplementationOnce(() => {
      const query = {
        select: () => query,
        order: () => query,
        range: async () => { await slowRead; return { data: [{ tmdb_id: 1793, place: "disc" }], error: null }; },
      };
      return query;
    });
    state.rpcResult = { data: null, error: { code: "500" } };
    const saving = setCopyPlace(1793, "apple_tv");
    await vi.advanceTimersByTimeAsync(4000);
    expect((await saving).ok).toBe(false);

    releaseRead();
    await vi.advanceTimersByTimeAsync(0);
    expect(getCopyPlace(1793)).toBe("disc");
  });

  it("leaves the next account alone when a save from the last one fails late", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    await loadOwnedMovies();
    let rejectSave;
    supabaseMock.rpc.mockImplementationOnce(() => new Promise((resolve) => {
      rejectSave = () => resolve({ data: null, error: new Error("offline") });
    }));
    const saving = setMovieOwned(1793, false);
    await Promise.resolve();
    await Promise.resolve();

    state.userId = "user-2";
    state.rows = [{ tmdb_id: 655 }];
    state.authListener("SIGNED_IN", { user: { id: "user-2" } });
    await loadOwnedMovies();

    const heard = vi.fn();
    const stop = subscribeOwnedServicesSaved(heard);
    rejectSave();
    expect((await saving).ok).toBe(false);
    stop();
    expect(isMovieOwned(1793)).toBe(false);
    expect(isMovieOwned(655)).toBe(true);
    expect(consoleError).toHaveBeenCalledWith("[ownedMovies] Failed to save a marked movie", expect.anything());
    consoleError.mockRestore();
  });

  it("keeps the first read when the first auth event only names the same account", async () => {
    let releaseRead;
    const slowRead = new Promise((resolve) => { releaseRead = resolve; });
    const original = supabaseMock.from.getMockImplementation();
    supabaseMock.from.mockImplementationOnce(() => {
      const query = {
        select: () => query,
        order: () => query,
        range: async () => { await slowRead; return { data: [{ tmdb_id: 1793 }], error: null }; },
      };
      return query;
    });
    const loading = loadOwnedMovies();
    state.authListener("INITIAL_SESSION", { user: { id: "user-1" } });
    releaseRead();
    await loading;
    expect(isMovieOwned(1793)).toBe(true);
    supabaseMock.from.mockImplementation(original);
  });

  it("reads the next account's marks at once for screens already showing them", async () => {
    await loadOwnedMovies();
    const stop = subscribeOwnedMovies(() => {});
    state.userId = "user-2";
    state.rows = [{ tmdb_id: 655 }];
    state.authListener("SIGNED_IN", { user: { id: "user-2" } });
    await vi.waitFor(() => expect(isMovieOwned(655)).toBe(true));
    stop();
  });

  it("reads again when the first auth event names someone other than the read found", async () => {
    let releaseRead;
    const slowRead = new Promise((resolve) => { releaseRead = resolve; });
    const original = supabaseMock.from.getMockImplementation();
    supabaseMock.from.mockImplementationOnce(() => {
      const query = {
        select: () => query,
        order: () => query,
        range: async () => { await slowRead; return { data: [{ tmdb_id: 1793 }], error: null }; },
      };
      return query;
    });
    const loading = loadOwnedMovies();
    await Promise.resolve();
    state.userId = "user-2";
    state.rows = [{ tmdb_id: 655 }];
    state.authListener("INITIAL_SESSION", { user: { id: "user-2" } });
    releaseRead();
    await loading;
    await vi.waitFor(() => expect(isMovieOwned(655)).toBe(true));
    expect(isMovieOwned(1793)).toBe(false);
    supabaseMock.from.mockImplementation(original);
  });

  it("keeps a mark still saving when a retried read lands first", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    state.readError = new Error("offline");
    state.rows = [];

    let finishSave;
    supabaseMock.rpc.mockImplementationOnce(() => new Promise((resolve) => {
      finishSave = () => resolve({ data: ["Netflix", "I have it"], error: null });
    }));
    const saving = setMovieOwned(655, true);
    await vi.waitFor(() => expect(finishSave).toBeTypeOf("function"));
    expect(isMovieOwned(655)).toBe(true);

    state.readError = null;
    await loadOwnedMovies();
    expect(isMovieOwned(655)).toBe(true);

    finishSave();
    expect((await saving).ok).toBe(true);
    expect(isMovieOwned(655)).toBe(true);
    expect(consoleError).toHaveBeenCalledWith("[ownedMovies] Failed to load your marked movies", expect.anything());
    consoleError.mockRestore();
  });
});
