import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const state = {
    bowlId: "bowl-1",
    navigate: vi.fn(),
    authUserId: "u1",
    bowlRow: { name: "Bowl 1", owner_id: "u1" },
    memberRows: [{ user_id: "u1" }],
    bowlData: { remaining: [], watched: [] },
    streamingServices: [],
    locationHash: "",
    handleRemoveFromWatched: vi.fn(async () => ({ ok: true })),
  };

  const supabase = {
    auth: {
      getSession: vi.fn(async () => ({
        data: { session: { user: { id: state.authUserId } } },
        error: null,
      })),
    },
    // The page's shared readers (people, ratings) call RPCs this suite does not
    // script; an empty answer keeps them quiet instead of logging a TypeError.
    rpc: vi.fn(async () => ({ data: [], error: null })),
    from: vi.fn((table) => {
      const query = {
        select: vi.fn(() => query),
        eq: vi.fn(() => query),
        order: vi.fn(() => query),
        range: vi.fn(() => query),
        is: vi.fn(() => query),
        maybeSingle: vi.fn(async () => ({ data: { user_id: state.authUserId }, error: null })),
        single: vi.fn(async () => {
          if (table === "bowls") return { data: state.bowlRow, error: null };
          return { data: null, error: null };
        }),
        then: (resolve, reject) => {
          if (table === "bowl_members") {
            return Promise.resolve({ data: state.memberRows, error: null }).then(resolve, reject);
          }
          return Promise.resolve({ data: [], error: null }).then(resolve, reject);
        },
      };
      return query;
    }),
  };

  return { state, supabase };
});

const userBowlsMock = vi.hoisted(() => ({
  bowls: [],
  defaultBowlId: null,
  loading: false,
  error: null,
  refresh: vi.fn(async () => null),
  setDefaultBowl: vi.fn(async () => null),
  savingDefault: false,
}));
vi.mock("../../hooks/useUserBowls", () => ({ default: () => userBowlsMock }));

vi.mock("../../hooks/useBowlAdd", () => ({ default: () => ({ openBowlAdd: vi.fn() }) }));
vi.mock("../../hooks/useBowl", () => ({
  default: (bowlId) => ({
    bowl: mocks.state.bowlData,
    isLoading: false,
    loadedBowlId: bowlId,
    errorMessage: null,
    handleDraw: vi.fn(),
    handleDeleteMovie: vi.fn(),
    handleReaddMovie: vi.fn(),
    handleRemoveFromWatched: mocks.state.handleRemoveFromWatched,
    handleAddMovie: vi.fn(),
  }),
}));

vi.mock("../../hooks/useUserStreamingServices", () => ({
  default: () => ({
    streamingServices: mocks.state.streamingServices,
    defaultDrawSettings: {
      prioritizeStreaming: false,
      useStreamingRank: true,
      selectedRatings: ["G", "PG", "PG-13", "R", "NC-17"],
      includeUnknownRatings: true,
      selectedGenres: null,
      includeUnknownGenres: true,
      runtimeMinMinutes: 0,
      runtimeMaxMinutes: 500,
      includeUnknownRuntime: true,
    },
    loading: false,
    saveDefaultDrawSettings: vi.fn(async () => ({ error: null })),
  }),
}));

vi.mock("../../lib/supabase", () => ({ supabase: mocks.supabase }));
// An empty bowl offers its owner a starter pack, whose section asks a
// serverless route for its people's photos; this suite has no reason to
// exercise that, and without this every render logs a failed fetch.
vi.mock("../../lib/starterPacks", async () => ({
  ...(await vi.importActual("../../lib/starterPacks")),
  fetchStarterPackPeople: vi.fn(async () => ({})),
}));

const fetchStreamingProviders = vi.fn(async () => ({
  providers: ["Netflix"],
  region: "US",
  fetchedAt: null,
}));

vi.mock("../../lib/streamingProviders", () => ({
  fetchStreamingProviders: (...args) => fetchStreamingProviders(...args),
}));

const getTmdbMovieDetails = vi.fn(async () => ({ runtime: 120 }));

vi.mock("../../lib/tmdbApi", () => ({
  getTmdbMovieDetails: (...args) => getTmdbMovieDetails(...args),
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mocks.state.navigate,
    useParams: () => ({ bowlId: mocks.state.bowlId }),
    useLocation: () => ({ hash: mocks.state.locationHash }),
  };
});

const watchComments = vi.hoisted(() => ({
  fetchOwnDrawWatchEntry: vi.fn(),
  updateOwnWatchComment: vi.fn(),
}));
vi.mock("../../lib/watchComments", () => watchComments);

import BowlDashboard from "../BowlDashboard";

async function openWatchedDetail() {
  render(<BowlDashboard />);
  await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

  fireEvent.click(screen.getByRole("button", { name: /^Watched\s+\d+ watched/ }));
  fireEvent.click(screen.getByRole("button", { name: /^Movie A/ }));

  return screen.findByRole("dialog", { name: "Movie A" });
}

describe("BowlDashboard watched detail", () => {
  beforeEach(() => {
    mocks.state.navigate.mockReset();
    mocks.state.bowlRow = { name: "Bowl 1", owner_id: "u1" };
    mocks.state.memberRows = [{ user_id: "u1" }];
    mocks.state.handleRemoveFromWatched.mockReset();
    mocks.state.handleRemoveFromWatched.mockResolvedValue({ ok: true });
    mocks.state.streamingServices = ["Netflix"];
    mocks.state.bowlData = {
      remaining: [],
      watched: [
        {
          id: "d1",
          added_by: "u1",
          tmdb_id: 101,
          title: "Movie A",
          poster_path: "/a.jpg",
          note: "Sam swears by it.",
          drawn_at: "2026-04-10T00:00:00.000Z",
        },
      ],
    };
    fetchStreamingProviders.mockClear();
    getTmdbMovieDetails.mockClear();
    watchComments.fetchOwnDrawWatchEntry.mockReset();
    watchComments.fetchOwnDrawWatchEntry.mockResolvedValue(null);
    watchComments.updateOwnWatchComment.mockReset();
  });

  afterEach(() => {
    cleanup();
    // Each case opens Watched, and the device remembers that.
    window.localStorage.clear();
  });

  // A movie in the watched list has already been seen, so where it streams is
  // no longer the question the detail answers.
  it("leaves where to watch off the detail for a movie already watched", async () => {
    await openWatchedDetail();

    expect(screen.getByRole("heading", { name: "Movie A", level: 2 })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Where to watch" })).not.toBeInTheDocument();
    expect(screen.queryByText("Netflix")).not.toBeInTheDocument();
    expect(screen.queryByText("No US streaming providers found right now.")).not.toBeInTheDocument();
  });

  it("skips the streaming lookup the watched detail no longer displays", async () => {
    await openWatchedDetail();

    expect(getTmdbMovieDetails).toHaveBeenCalledWith(101);
    expect(fetchStreamingProviders).not.toHaveBeenCalled();
  });

  it("lets the owner remove a watched movie after confirming what it does", async () => {
    await openWatchedDetail();

    fireEvent.click(
      await screen.findByRole("button", {
        name: 'Remove "Movie A" from this bowl\'s watched history',
      })
    );
    const confirm = screen.getByRole("dialog", { name: "Remove from watched history?" });
    expect(confirm).toHaveTextContent("It does not go back in the bowl.");
    expect(confirm).toHaveTextContent("Each person's own Watch History keeps it.");
    expect(mocks.state.handleRemoveFromWatched).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Remove from watched" }));

    await waitFor(() => expect(mocks.state.handleRemoveFromWatched).toHaveBeenCalledWith("d1"));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Remove from watched history?" })).toBeNull()
    );
  });

  it("closes the confirmation without removing anything", async () => {
    await openWatchedDetail();
    fireEvent.click(
      await screen.findByRole("button", {
        name: 'Remove "Movie A" from this bowl\'s watched history',
      })
    );
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(screen.queryByRole("dialog", { name: "Remove from watched history?" })).toBeNull();
    expect(mocks.state.handleRemoveFromWatched).not.toHaveBeenCalled();
  });

  it("shows why a removal failed beside the watched list", async () => {
    mocks.state.handleRemoveFromWatched.mockResolvedValue({
      ok: false,
      message: "Only the bowl owner can remove a movie from its watched history.",
    });
    await openWatchedDetail();
    fireEvent.click(
      await screen.findByRole("button", {
        name: 'Remove "Movie A" from this bowl\'s watched history',
      })
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove from watched" }));

    expect(
      await screen.findByText("Only the bowl owner can remove a movie from its watched history.")
    ).toBeInTheDocument();
  });

  it("offers a member no way to remove a watched movie", async () => {
    mocks.state.bowlRow = { name: "Bowl 1", owner_id: "u2" };
    mocks.state.memberRows = [{ user_id: "u1" }, { user_id: "u2" }];
    await openWatchedDetail();

    expect(screen.getByRole("heading", { name: "Movie A", level: 2 })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /remove/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^delete$/i })).toBeNull();
  });

  it("leads with why it was in the bowl and folds your own comment away", async () => {
    watchComments.fetchOwnDrawWatchEntry.mockResolvedValue({
      id: "history-1",
      personal_note: "Loved the score.",
    });
    await openWatchedDetail();

    expect(watchComments.fetchOwnDrawWatchEntry).toHaveBeenCalledWith("d1");
    expect(screen.getByText("Why it’s in the bowl")).toBeInTheDocument();
    expect(screen.getByText("Sam swears by it.")).toBeInTheDocument();
    expect(screen.queryByText("Loved the score.")).not.toBeInTheDocument();

    const yours = screen.getByRole("button", { name: "Your comment" });
    expect(yours).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(yours);
    expect(screen.getByText("Loved the score.")).toBeInTheDocument();
  });

  it("writes your comment from the bowl page without leaving it", async () => {
    watchComments.fetchOwnDrawWatchEntry.mockResolvedValue({ id: "history-1", personal_note: null });
    watchComments.updateOwnWatchComment.mockResolvedValue({ ok: true, note: "The ending!" });
    await openWatchedDetail();

    fireEvent.click(screen.getByRole("button", { name: "+ Add your comment" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Your comment" }), {
      target: { value: "The ending!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save comment" }));

    await waitFor(() =>
      expect(watchComments.updateOwnWatchComment).toHaveBeenCalledWith("history-1", "The ending!")
    );
    expect(await screen.findByText("The ending!")).toBeInTheDocument();
    expect(screen.getByText("Sam swears by it.")).toBeInTheDocument();
  });

  it("offers no comment to someone who was not part of the draw", async () => {
    watchComments.fetchOwnDrawWatchEntry.mockResolvedValue(null);
    await openWatchedDetail();

    expect(screen.getByText("Sam swears by it.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /your comment/i })).toBeNull();
  });
});

// Opened from the strip, the sheet steps through it: ← → here, a swipe on a
// phone (covered with the sheet itself).
describe("BowlDashboard watched detail stepping", () => {
  const watched = ["Movie A", "Movie B", "Movie C"].map((title, i) => ({
    id: `d${i + 1}`,
    added_by: "u1",
    tmdb_id: 101 + i,
    title,
    poster_path: `/${i}.jpg`,
    drawn_at: `2026-04-1${i}T00:00:00.000Z`,
  }));

  beforeEach(() => {
    mocks.state.bowlRow = { name: "Bowl 1", owner_id: "u1" };
    mocks.state.memberRows = [{ user_id: "u1" }];
    mocks.state.bowlData = { remaining: [], watched };
    getTmdbMovieDetails.mockReset();
    getTmdbMovieDetails.mockImplementation(async () => ({ runtime: 120 }));
    watchComments.fetchOwnDrawWatchEntry.mockReset();
    watchComments.fetchOwnDrawWatchEntry.mockResolvedValue(null);
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  async function openFromStrip(title) {
    render(<BowlDashboard />);
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /^Watched\s+\d+ watched/ }));
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${title}`) }));
    return screen.findByRole("dialog", { name: title });
  }

  it("moves to the movie beside it in the strip, with that movie's own entry", async () => {
    await openFromStrip("Movie B");
    expect(screen.getByRole("img", { name: "2 of 3" })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(await screen.findByRole("dialog", { name: "Movie C" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "3 of 3" })).toBeInTheDocument();
    expect(watchComments.fetchOwnDrawWatchEntry).toHaveBeenCalledWith("d3");

    fireEvent.keyDown(window, { key: "ArrowLeft" });
    await screen.findByRole("dialog", { name: "Movie B" });
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    await screen.findByRole("dialog", { name: "Movie A" });
    expect(screen.getByRole("button", { name: "Previous movie" })).toBeDisabled();
  });

  it("lets neither a late answer nor a closed sheet come back", async () => {
    // Movie B's details are slow; the rest are not.
    let releaseB;
    getTmdbMovieDetails.mockImplementation((id) => (
      id === 102 ? new Promise((resolve) => { releaseB = () => resolve({ runtime: 90 }); }) : Promise.resolve({ runtime: 120 })
    ));
    await openFromStrip("Movie A");
    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(releaseB).toBeTypeOf("function"));
    releaseB();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole("dialog", { name: "Movie B" })).not.toBeInTheDocument();
  });

  it("lets no late step land once the sheet gives way to a question", async () => {
    let releaseB;
    getTmdbMovieDetails.mockImplementation((id) => (
      id === 102 ? new Promise((resolve) => { releaseB = () => resolve({ runtime: 90 }); }) : Promise.resolve({ runtime: 120 })
    ));
    await openFromStrip("Movie A");
    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.click(screen.getByRole("button", { name: 'Remove "Movie A" from this bowl\'s watched history' }));
    expect(screen.getByRole("dialog", { name: "Remove from watched history?" })).toBeInTheDocument();
    await waitFor(() => expect(releaseB).toBeTypeOf("function"));
    releaseB();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole("dialog", { name: "Movie B" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Remove from watched history?" })).toBeInTheDocument();
  });

  it("shows each movie as the bowl has it now when stepping back to it", async () => {
    await openFromStrip("Movie A");
    mocks.state.bowlData = {
      remaining: [],
      watched: [{ ...watched[0], note: "Changed since." }, ...watched.slice(1)],
    };
    fireEvent.keyDown(window, { key: "ArrowRight" });
    await screen.findByRole("dialog", { name: "Movie B" });
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    const sheet = await screen.findByRole("dialog", { name: "Movie A" });
    expect(sheet).toHaveTextContent("Changed since.");
  });
});
