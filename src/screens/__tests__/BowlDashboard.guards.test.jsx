import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const state = {
    bowlId: "bowl-1",
    navigate: vi.fn(),
    authUserId: "u1",
    bowlRow: { name: "Bowl 1", owner_id: "u1", draw_access_mode: "all_members" },
    // Flipped off to stand in for a deploy that reaches users before the
    // draw_method migration is applied.
    hasDrawMethodColumn: true,
    // Set to a pending promise to hold the bowl read open mid-load.
    heldBowlRow: null,
    bowlIsLoading: false,
    useBowlOptions: null,
    memberRows: [{ user_id: "u1" }, { user_id: "u2" }],
    drawPermissionRows: [],
    bowlData: {
      remaining: [
        { id: "m1", added_by: "u1" },
        { id: "m2", added_by: "u1" },
        { id: "m3", added_by: "u1" },
        { id: "m4", added_by: "u1" },
      ],
      watched: [],
    },
    handleDraw: vi.fn(async () => null),
    openBowlAdd: vi.fn(),
    handleAddMovie: vi.fn(async () => true),
    handleUpdateMovieNote: vi.fn(async (_movieId, note) => ({
      ok: true,
      movie: { note: String(note).trim() || null },
    })),
    handleSetMoviePin: vi.fn(async (_movieId, isPinned) => ({
      ok: true,
      movie: { is_pinned: isPinned },
    })),
    handleDeleteMovie: vi.fn(async () => true),
    handleReaddMovie: vi.fn(async () => true),
    streamingServices: [],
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
      let selectedColumns = "";
      const query = {
        select: vi.fn((columns) => {
          selectedColumns = String(columns || "");
          return query;
        }),
        eq: vi.fn(() => query),
        is: vi.fn(() => query),
        order: vi.fn(() => query),
        range: vi.fn(() => query),
        maybeSingle: vi.fn(async () => ({ data: { user_id: state.authUserId }, error: null })),
        single: vi.fn(async () => {
          if (table === "bowls") {
            if (state.heldBowlRow) return state.heldBowlRow;
            if (!state.hasDrawMethodColumn && selectedColumns.includes("draw_method")) {
              return {
                data: null,
                error: { message: 'column bowls.draw_method does not exist' },
              };
            }
            return { data: state.bowlRow, error: null };
          }
          return { data: null, error: null };
        }),
        then: (resolve, reject) => {
          if (table === "bowl_members") {
            return Promise.resolve({ data: state.memberRows, error: null }).then(resolve, reject);
          }
          if (table === "bowl_draw_permissions") {
            return Promise.resolve({ data: state.drawPermissionRows, error: null }).then(resolve, reject);
          }
          return Promise.resolve({ data: [], error: null }).then(resolve, reject);
        },
      };
      return query;
    }),
  };

  return {
    state,
    supabase,
    getTmdbMovieDetails: vi.fn(async () => ({})),
  };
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

vi.mock("../../hooks/useBowlAdd", () => ({ default: () => ({ openBowlAdd: mocks.state.openBowlAdd }) }));
vi.mock("../../hooks/useBowl", () => ({
  default: (bowlId, options) => {
    // The screen owns the bowl row, so what it hands the hook is the wiring
    // that decides how the bowl actually draws.
    mocks.state.useBowlOptions = options;
    return {
      bowl: mocks.state.bowlData,
      isLoading: mocks.state.bowlIsLoading,
      loadedBowlId: mocks.state.bowlIsLoading ? null : (mocks.state.bowlRowsBowlId ?? bowlId),
      errorMessage: mocks.state.bowlErrorMessage ?? null,
      handleDraw: mocks.state.handleDraw,
      handleAddMovie: mocks.state.handleAddMovie,
      handleUpdateMovieNote: mocks.state.handleUpdateMovieNote,
      handleSetMoviePin: mocks.state.handleSetMoviePin,
      handleDeleteMovie: mocks.state.handleDeleteMovie,
      handleReaddMovie: mocks.state.handleReaddMovie,
      reload: mocks.state.reloadBowl,
    };
  },
}));

vi.mock("../../hooks/useUserStreamingServices", () => ({
  default: () => ({
    streamingServices: mocks.state.streamingServices,
    defaultDrawSettings: {
      prioritizeStreaming: false,
      useStreamingRank: true,
      enablePreferredWebLaunch: false,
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

vi.mock("../../lib/streamingProviders", () => ({
  fetchStreamingProviders: vi.fn(async () => ({ providers: [], region: "US", fetchedAt: null })),
}));

vi.mock("../../lib/starterPacks", async () => {
  const actual = await vi.importActual("../../lib/starterPacks");
  return { ...actual, fetchStarterPackPeople: vi.fn(async () => ({ "Christopher Nolan": "/nolan.jpg" })) };
});

vi.mock("../../lib/tmdbApi", () => ({
  getTmdbMovieDetails: mocks.getTmdbMovieDetails,
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mocks.state.navigate,
    useParams: () => ({ bowlId: mocks.state.bowlId }),
  };
});

// The offer has its own tests; here it only has to appear, or not.
vi.mock("../../components/StarterPackOffer", () => ({
  default: ({ onSeeAll, onInstalled }) => (
    <>
      <button type="button" onClick={onSeeAll}>Start with a starter pack</button>
      <button type="button" onClick={() => onInstalled("nolan-2000s")}>Pour the Nolan pack</button>
    </>
  ),
}));

import BowlDashboard from "../BowlDashboard";
import { writeSkipAsk } from "../../utils/whoIsHere";
import { MAX_UNDRAWN_MOVIES_PER_BOWL } from "../../utils/appLimits";
import { readRememberedReadout, rememberReadout } from "../../utils/rememberedReadouts";

function renderDashboard() {
  return render(<BowlDashboard />);
}

describe("BowlDashboard guards", () => {
  beforeEach(() => {
    // These cover the hold path, so the draw is set not to ask who's here:
    // the asking is BowlDashboard.whoIsHere.test.jsx's.
    for (const userId of ["u1", "u2"]) {
      for (const id of ["bowl-1", "bowl-2"]) writeSkipAsk(userId, id, true);
    }
    mocks.state.navigate.mockReset();
    mocks.state.bowlRowsBowlId = null;
    mocks.state.bowlId = "bowl-1";
    mocks.state.authUserId = "u1";
    mocks.state.bowlRow = { name: "Bowl 1", owner_id: "u1", draw_access_mode: "all_members" };
    mocks.state.hasDrawMethodColumn = true;
    mocks.state.heldBowlRow = null;
    mocks.state.bowlIsLoading = false;
    mocks.state.useBowlOptions = null;
    mocks.state.bowlErrorMessage = null;
    mocks.state.memberRows = [{ user_id: "u1" }, { user_id: "u2" }];
    mocks.state.drawPermissionRows = [];
    mocks.state.bowlData = {
      remaining: [
        { id: "m1", added_by: "u1" },
        { id: "m2", added_by: "u1" },
        { id: "m3", added_by: "u1" },
        { id: "m4", added_by: "u1" },
      ],
      watched: [],
    };
    mocks.state.handleReaddMovie.mockClear();
    mocks.state.reloadBowl = vi.fn(async () => {});
    mocks.state.handleDeleteMovie.mockClear();
    mocks.state.handleAddMovie.mockClear();
    mocks.state.handleUpdateMovieNote.mockClear();
    mocks.state.handleSetMoviePin.mockClear();
    mocks.state.streamingServices = [];
    mocks.getTmdbMovieDetails.mockReset();
    mocks.getTmdbMovieDetails.mockResolvedValue({});
    // My Movies starts closed on a new device; most cases here work with its
    // posters, so they start from a device where both accounts left it open.
    ["u1", "u2"].forEach((userId) => {
      window.localStorage.setItem(`movieBowl.sections.v1:${userId}`, JSON.stringify({ myMovies: true }));
    });
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  // The access read is the slowest part of opening a bowl. Until it answers,
  // nobody is known to be unable to draw, so the owner must not be told so.
  it("claims no permission problem and keeps the ticket's place before access answers", async () => {
    let answerBowlRow;
    mocks.state.heldBowlRow = new Promise((resolve) => { answerBowlRow = resolve; });
    renderDashboard();

    await waitFor(() => expect(mocks.supabase.from).toHaveBeenCalledWith("bowls"));
    expect(screen.queryByText(/permission to draw/i)).not.toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Previews first" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /nothing is eligible/i })).not.toBeInTheDocument();

    answerBowlRow({ data: mocks.state.bowlRow, error: null });
    await waitFor(() => expect(screen.getByRole("button", { name: /drawing from 4 titles/i })).toBeInTheDocument());
    expect(screen.queryByText(/permission to draw/i)).not.toBeInTheDocument();
  });

  // A refresh opens on what the bowl said last time rather than walking
  // through every interim answer, then settles on the live one.
  it("opens on the remembered readout and replaces it with the settled one", async () => {
    rememberReadout("bowl:bowl-1", "u1", {
      statLine: { pool: { kind: "count", count: 7, service: null, tone: "idle" }, reach: null },
      myMovieCount: 7,
      watchedCount: 2,
      canDraw: true,
    });
    let answerBowlRow;
    mocks.state.heldBowlRow = new Promise((resolve) => { answerBowlRow = resolve; });
    mocks.state.bowlIsLoading = true;
    renderDashboard();

    expect(screen.getByRole("button", { name: /drawing from 7 titles/i })).toBeInTheDocument();
    expect(screen.getByText("7 movies")).toBeInTheDocument();
    expect(screen.getByText("2 watched")).toBeInTheDocument();

    mocks.state.bowlIsLoading = false;
    answerBowlRow({ data: mocks.state.bowlRow, error: null });
    await waitFor(() => expect(screen.getByRole("button", { name: /drawing from 4 titles/i })).toBeInTheDocument());
    expect(screen.getByText("4 movies")).toBeInTheDocument();
    await waitFor(() =>
      expect(readRememberedReadout("bowl:bowl-1").value).toMatchObject({
        statLine: { pool: { count: 4 } },
        myMovieCount: 4,
        watchedCount: 0,
      })
    );
  });

  it("does not open one account's bowl on another account's remembered numbers", async () => {
    rememberReadout("bowl:bowl-1", "someone-else", {
      statLine: { pool: { kind: "count", count: 7, service: null, tone: "idle" }, reach: null },
      myMovieCount: 7,
      watchedCount: 2,
      canDraw: true,
    });
    mocks.state.heldBowlRow = new Promise(() => {});
    renderDashboard();

    await waitFor(() => expect(mocks.supabase.from).toHaveBeenCalledWith("bowls"));
    expect(screen.queryByRole("button", { name: /drawing from 7 titles/i })).not.toBeInTheDocument();
  });

  // The picker reuses the dashboard, so the first render for the next bowl
  // still holds the last bowl's rows with its settled isLoading.
  it("holds the next bowl's placeholders, not the last bowl's counts, while its read is open", async () => {
    const { rerender } = renderDashboard();
    await waitFor(() => expect(screen.getByRole("button", { name: /drawing from 4 titles/i })).toBeInTheDocument());
    expect(screen.getByText("4 movies")).toBeInTheDocument();

    const bowl2View = {
      statLine: { pool: { kind: "count", count: 7, service: null, tone: "idle" }, reach: null },
      myMovieCount: 7,
      watchedCount: 2,
      canDraw: true,
    };
    rememberReadout("bowl:bowl-2", "u1", bowl2View);
    let answerBowlRow;
    mocks.state.heldBowlRow = new Promise((resolve) => { answerBowlRow = resolve; });
    mocks.state.bowlRowsBowlId = "bowl-1";
    mocks.state.bowlId = "bowl-2";
    rerender(<BowlDashboard />);

    expect(screen.getByRole("button", { name: /drawing from 7 titles/i })).toBeInTheDocument();
    expect(screen.getByText("7 movies")).toBeInTheDocument();
    expect(screen.getByText("2 watched")).toBeInTheDocument();
    expect(screen.queryByText("4 movies")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /press and hold to draw/i })).toBeDisabled();
    expect(readRememberedReadout("bowl:bowl-2").value).toEqual(bowl2View);

    mocks.state.bowlData = { remaining: [{ id: "b2-m1", added_by: "u1" }, { id: "b2-m2", added_by: "u1" }], watched: [] };
    mocks.state.bowlRowsBowlId = null;
    rerender(<BowlDashboard />);
    answerBowlRow({ data: { ...mocks.state.bowlRow, name: "Bowl 2" }, error: null });
    await waitFor(() => expect(screen.getByRole("button", { name: /drawing from 2 titles/i })).toBeInTheDocument());
    expect(screen.getByText("2 movies")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /press and hold to draw/i })).toBeEnabled();
  });

  it("keeps Add Movie enabled and explains the current person-first draw method", async () => {
    renderDashboard();

    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    expect(screen.getByRole("button", { name: "Add a movie to this bowl" })).toBeEnabled();
    expect(screen.queryByText(/lowest active member/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/draw odds/i)).not.toBeInTheDocument();

    expect(screen.queryByText("Random person")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^how this bowl picks:/i }));

    expect(screen.getByText("Random person")).toBeInTheDocument();
    expect(mocks.state.useBowlOptions).toEqual({ drawMethod: "person_first" });

    // The owner can go straight to the setting from here.
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    expect(mocks.state.navigate).toHaveBeenCalledWith("/bowl/bowl-1/settings#drawing");
  });

  it("explains a title-first bowl with title-first copy and draws that way", async () => {
    mocks.state.bowlRow = {
      name: "Bowl 1",
      owner_id: "someone-else",
      draw_access_mode: "all_members",
      draw_method: "title_first",
    };

    renderDashboard();

    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());
    await waitFor(() =>
      expect(mocks.state.useBowlOptions).toEqual({ drawMethod: "title_first" })
    );

    fireEvent.click(screen.getByRole("button", { name: /^how this bowl picks:/i }));

    expect(screen.getByText("Random movie")).toBeInTheDocument();
    expect(screen.queryByText("Random person")).not.toBeInTheDocument();
    // Only the owner can change the method, so a member is not offered it.
    expect(screen.queryByRole("button", { name: "Change" })).not.toBeInTheDocument();
  });

  it("passes rotation into the shared draw hook and explains the turns", async () => {
    mocks.state.bowlRow = {
      name: "Bowl 1",
      owner_id: "u1",
      draw_access_mode: "all_members",
      draw_method: "rotation",
    };

    renderDashboard();

    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());
    await waitFor(() =>
      expect(mocks.state.useBowlOptions).toEqual({ drawMethod: "rotation" })
    );

    fireEvent.click(screen.getByRole("button", { name: /^how this bowl picks:/i }));

    expect(screen.getByText("People take turns")).toBeInTheDocument();
  });

  it("falls back to person-first when the draw_method column is missing", async () => {
    mocks.state.hasDrawMethodColumn = false;

    renderDashboard();

    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    // The bowl still loads, still draws, and still describes itself correctly.
    expect(screen.getByRole("button", { name: /draw movie/i })).toBeEnabled();
    expect(mocks.state.navigate).not.toHaveBeenCalled();
    expect(mocks.state.useBowlOptions).toEqual({ drawMethod: "person_first" });

    fireEvent.click(screen.getByRole("button", { name: /^how this bowl picks:/i }));

    expect(screen.getByText("Random person")).toBeInTheDocument();
  });

  it("opens the shared add session for the viewed bowl", async () => {
    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Add a movie to this bowl" }));
    expect(mocks.state.openBowlAdd).toHaveBeenCalledWith("bowl-1");
  });

  it("shows only current user's undrawn picks in My Movies", async () => {
    mocks.state.memberRows = [{ user_id: "u1" }];
    mocks.state.bowlData = {
      remaining: [
        { id: "m1", title: "My Movie", added_by: "u1", added_at: "2026-03-06T12:00:00.000Z" },
        { id: "m2", title: "Friend Movie", added_by: "u2", added_at: "2026-03-06T12:10:00.000Z" },
      ],
      watched: [],
    };

    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    const myMoviesSection = screen.getByRole("heading", { name: /my movies/i }).closest("section");
    expect(myMoviesSection).toBeTruthy();
    expect(within(myMoviesSection).getByText("1 movie")).toBeInTheDocument();
    expect(screen.getAllByText(/^My Movie$/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/friend movie/i)).not.toBeInTheDocument();
  });

  // Watching alone draws from exactly the titles this section lists, and the
  // two buttons above are what people came to press: a third control under
  // them read as a third way to spend the bowl's turn.
  it("offers a solo draw from My Movies rather than beside the draw button", async () => {
    mocks.state.memberRows = [{ user_id: "u1" }];
    mocks.state.bowlData = {
      remaining: [
        { id: "m1", title: "My Movie", added_by: "u1", added_at: "2026-03-06T12:00:00.000Z" },
      ],
      watched: [],
    };

    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    const myMoviesSection = screen.getByRole("heading", { name: /my movies/i }).closest("section");
    const soloButton = within(myMoviesSection).getByRole("button", { name: "Draw for myself" });
    expect(screen.getAllByRole("button", { name: "Draw for myself" })).toHaveLength(1);

    fireEvent.click(soloButton);
    // The bowl rides along as the starting scope.
    expect(mocks.state.navigate).toHaveBeenCalledWith("/solo-draw?bowl=bowl-1");
  });

  it("offers no solo draw when this bowl holds none of your movies", async () => {
    mocks.state.memberRows = [{ user_id: "u1" }];
    mocks.state.bowlData = {
      remaining: [
        { id: "m1", title: "Friend Movie", added_by: "u2", added_at: "2026-03-06T12:00:00.000Z" },
      ],
      watched: [],
    };

    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    expect(screen.queryByRole("button", { name: "Draw for myself" })).not.toBeInTheDocument();
  });

  it("shows My Movies above a collapsed Watched strip", async () => {
    mocks.state.memberRows = [{ user_id: "u1" }];
    mocks.state.bowlData = {
      remaining: [
        { id: "m1", title: "My Movie", added_by: "u1", added_at: "2026-03-06T12:00:00.000Z" },
      ],
      watched: [
        { id: "w1", title: "Watched Movie", drawn_at: "2026-03-05T12:00:00.000Z" },
      ],
    };

    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    const myMoviesHeading = screen.getByRole("heading", { name: /my movies/i });
    const watchedHeading = screen.getByRole("heading", { name: /^watched/i });
    const myMoviesSection = myMoviesHeading.closest("section");
    const watchedSection = watchedHeading.closest("section");

    expect(
      myMoviesHeading.compareDocumentPosition(watchedHeading) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(within(myMoviesSection).getAllByText(/^My Movie$/i).length).toBeGreaterThan(0);
    expect(within(watchedSection).getByText("1 watched")).toBeInTheDocument();
    expect(within(watchedSection).queryByText("Watched Movie")).not.toBeInTheDocument();

    const watchedToggle = within(watchedSection).getByRole("button", { name: /^Watched\s+\d+ watched/ });
    expect(watchedToggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(watchedToggle);
    expect(within(watchedSection).getAllByText("Watched Movie").length).toBeGreaterThan(0);
    expect(watchedToggle).toHaveAttribute("aria-expanded", "true");
  });

  // The bowl is usually drawn with people around, so a device that has never
  // chosen keeps your titles folded away; whatever it is left at, it keeps.
  it("starts My Movies closed and remembers each section on this device", async () => {
    window.localStorage.clear();
    mocks.state.memberRows = [{ user_id: "u1" }];
    mocks.state.bowlData = {
      remaining: [
        { id: "m1", title: "My Movie", added_by: "u1", added_at: "2026-03-06T12:00:00.000Z" },
      ],
      watched: [
        { id: "w1", title: "Watched Movie", drawn_at: "2026-03-05T12:00:00.000Z" },
      ],
    };

    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    const myMoviesToggle = screen.getByRole("button", { name: /^My Movies\s+1/ });
    expect(myMoviesToggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("My Movie")).not.toBeInTheDocument();
    // Closed still lets you watch alone.
    expect(screen.getByRole("button", { name: "Draw for myself" })).toBeInTheDocument();

    fireEvent.click(myMoviesToggle);
    expect(myMoviesToggle).toHaveAttribute("aria-expanded", "true");
    const myMoviesBody = document.getElementById(myMoviesToggle.getAttribute("aria-controls"));
    expect(within(myMoviesBody).getAllByText("My Movie").length).toBeGreaterThan(0);
    expect(screen.getAllByText("My Movie").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: /^Watched\s+1 watched/ }));
    expect(screen.getAllByText("Watched Movie").length).toBeGreaterThan(0);

    cleanup();
    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: /^My Movies\s+1/ })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: /^Watched\s+1 watched/ })).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(screen.getByRole("button", { name: /^My Movies\s+1/ }));
    cleanup();
    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: /^My Movies\s+1/ })).toHaveAttribute("aria-expanded", "false");
  });

  // A shared browser: one account leaving My Movies open must not open the
  // next account's titles.
  it("keeps another account's open sections to that account", async () => {
    window.localStorage.clear();
    window.localStorage.setItem("movieBowl.sections.v1:someone-else", JSON.stringify({ myMovies: true, watched: true }));
    mocks.state.bowlData = {
      remaining: [
        { id: "m1", title: "My Movie", added_by: "u1", added_at: "2026-03-06T12:00:00.000Z" },
      ],
      watched: [
        { id: "w1", title: "Watched Movie", drawn_at: "2026-03-05T12:00:00.000Z" },
      ],
    };

    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    expect(screen.getByRole("button", { name: /^My Movies\s+1/ })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: /^Watched\s+1 watched/ })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("My Movie")).not.toBeInTheDocument();
  });

  // Closed means no body in any state: a placeholder while the bowl loads, or
  // the empty line, would show a section its own toggle calls closed.
  it("renders no My Movies body while it is closed, loading or empty", async () => {
    window.localStorage.clear();
    let answerBowlRow;
    mocks.state.heldBowlRow = new Promise((resolve) => { answerBowlRow = resolve; });
    mocks.state.bowlIsLoading = true;
    renderDashboard();

    expect(screen.queryByText("Loading your movies…")).not.toBeInTheDocument();

    mocks.state.bowlIsLoading = false;
    mocks.state.bowlData = { remaining: [], watched: [] };
    answerBowlRow({ data: mocks.state.bowlRow, error: null });
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());
    expect(screen.queryByText("You have no movies in this section.")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^My Movies/ }));
    expect(screen.getByText("You have no movies in this section.")).toBeInTheDocument();
  });

  it("reorders and greys My Movies when the current filters change", async () => {
    mocks.state.memberRows = [{ user_id: "u1" }];
    mocks.state.bowlData = {
      remaining: [
        {
          id: "m-long",
          tmdb_id: 101,
          title: "Long Movie",
          added_by: "u1",
          added_at: "2026-03-06T12:00:00.000Z",
          runtime: 180,
          genres: ["Drama"],
        },
        {
          id: "m-short",
          tmdb_id: 102,
          title: "Short Movie",
          added_by: "u1",
          added_at: "2026-03-06T12:10:00.000Z",
          runtime: 95,
          genres: ["Drama"],
        },
      ],
      watched: [],
    };

    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    const myMoviesSection = screen.getByRole("heading", { name: /my movies/i }).closest("section");
    await waitFor(() => expect(myMoviesSection.querySelectorAll("article")).toHaveLength(2));

    fireEvent.click(screen.getByRole("button", { name: /^filters$/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Length\b/ }));
    fireEvent.change(screen.getByRole("slider", { name: "Longest length" }), { target: { value: "120" } });

    await waitFor(() => {
      const cards = [...myMoviesSection.querySelectorAll("article")];
      expect(cards[0]).toHaveTextContent("Short Movie");
      expect(cards[1]).toHaveTextContent("Long Movie");
      expect(cards[1]).toHaveAttribute("data-filter-excluded", "true");
    });

    expect(within(myMoviesSection).getAllByRole("button", { name: /^details for/i })[1]).toBeEnabled();
    fireEvent.click(within(myMoviesSection).getAllByRole("button", { name: /^details for/i })[1]);
    const pinGroup = await screen.findByRole("group", { name: "Favorite" });
    expect(within(pinGroup).getByRole("button", { name: "Make this your favorite" })).toBeDisabled();
    expect(within(pinGroup).getByRole("button", { name: "Make this your favorite" })).toHaveAccessibleDescription(/This movie is outside tonight's filters/);
  });

  it("routes a My Movies pin through the bowl mutation handler", async () => {
    mocks.state.memberRows = [{ user_id: "u1" }];
    mocks.state.bowlData = {
      remaining: [
        {
          id: "m-pin",
          title: "Pin Me",
          added_by: "u1",
          added_at: "2026-03-06T12:30:00.000Z",
          is_pinned: false,
        },
      ],
      watched: [],
    };

    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    const myMoviesSection = screen.getByRole("heading", { name: /my movies/i }).closest("section");
    fireEvent.click(
      within(myMoviesSection).getByRole("button", {
        name: /favorite "pin me" so it comes up first/i,
      })
    );

    await waitFor(() => {
      expect(mocks.state.handleSetMoviePin).toHaveBeenCalledWith("m-pin", true);
    });
  });

  it("offers comment editing from an owned undrawn My Movies detail", async () => {
    mocks.state.memberRows = [{ user_id: "u1" }];
    mocks.state.bowlData = {
      remaining: [
        {
          id: "m-added-1",
          title: "Added Movie",
          added_by: "u1",
          added_at: "2026-03-06T12:30:00.000Z",
          note: "Original comment",
        },
      ],
      watched: [],
    };

    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    const myMoviesSection = screen.getByRole("heading", { name: /my movies/i }).closest("section");
    fireEvent.click(within(myMoviesSection).getByRole("button", { name: /details/i }));

    await screen.findByRole("button", { name: /edit comment/i });
    fireEvent.click(screen.getByRole("button", { name: /edit comment/i }));
    fireEvent.change(await screen.findByLabelText(/comment \(optional\)/i), {
      target: { value: "  Updated comment  " },
    });
    fireEvent.click(screen.getByRole("button", { name: /save comment/i }));

    await waitFor(() => {
      expect(mocks.state.handleUpdateMovieNote).toHaveBeenCalledWith(
        "m-added-1",
        "  Updated comment  "
      );
    });
  });

  it("pins and unpins an owned movie from details through the existing mutation", async () => {
    mocks.state.bowlData = {
      remaining: [{ id: "detail-pin", title: "Pin Me", added_by: "u1", is_pinned: false }],
      watched: [],
    };
    renderDashboard();
    fireEvent.click(await screen.findByRole("button", { name: "Details for Pin Me" }));
    fireEvent.click(await screen.findByRole("button", { name: "Make this your favorite" }));
    await waitFor(() => expect(mocks.state.handleSetMoviePin).toHaveBeenCalledWith("detail-pin", true));
    expect(await screen.findByRole("button", { name: "Remove from favorites" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Remove from favorites" }));
    await waitFor(() => expect(mocks.state.handleSetMoviePin).toHaveBeenLastCalledWith("detail-pin", false));
    expect(await screen.findByRole("button", { name: "Make this your favorite" })).toHaveAttribute("aria-pressed", "false");
  });

  // The card shortcut can hide because this exists. If it stops existing, a
  // touch device loses the only way to remove a movie it can see.
  it("deletes an owned movie from its details and closes what it described", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    mocks.state.bowlData = {
      remaining: [{ id: "detail-delete", title: "Delete Me", added_by: "u1" }],
      watched: [],
    };
    renderDashboard();
    fireEvent.click(await screen.findByRole("button", { name: "Details for Delete Me" }));

    const remove = await screen.findByRole("button", {
      name: 'Delete "Delete Me" from this bowl',
    });
    fireEvent.click(remove);

    expect(confirmSpy).toHaveBeenCalledWith('Delete "Delete Me" from this bowl?');
    await waitFor(() =>
      expect(mocks.state.handleDeleteMovie).toHaveBeenCalledWith("detail-delete")
    );
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Delete Me" })).not.toBeInTheDocument()
    );
    confirmSpy.mockRestore();
  });

  it("asks to put a claimed pack title back in the pack while that pack is installed", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    mocks.state.bowlRow = { ...mocks.state.bowlRow, starter_pack: "nolan-2000s" };
    mocks.state.bowlData = {
      remaining: [
        { id: "claimed", title: "Memento", added_by: "u1", claimed_from_starter_pack: "nolan-2000s", claimed_from_starter_pack_name: "Nolan: The '00s" },
        { id: "claimed-elsewhere", title: "Heat", added_by: "u1", claimed_from_starter_pack: "mann-1990s", claimed_from_starter_pack_name: "Mann: The '90s" },
      ],
      watched: [],
    };
    renderDashboard();

    fireEvent.click(await screen.findByRole("button", { name: "Details for Memento" }));
    fireEvent.click(await screen.findByRole("button", { name: 'Delete "Memento" from this bowl' }));
    expect(confirmSpy).toHaveBeenLastCalledWith(
      'Put "Memento" back in the Nolan: The \'00s pack? Anyone can claim it again.'
    );
    await waitFor(() => expect(mocks.state.handleDeleteMovie).toHaveBeenCalledWith("claimed"));

    // Claimed from a pack the bowl no longer has: deleting really deletes.
    fireEvent.click(await screen.findByRole("button", { name: "Details for Heat" }));
    fireEvent.click(await screen.findByRole("button", { name: 'Delete "Heat" from this bowl' }));
    expect(confirmSpy).toHaveBeenLastCalledWith('Delete "Heat" from this bowl?');
    confirmSpy.mockRestore();
  });

  it("leaves the details open and says so when the delete does not land", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    mocks.state.handleDeleteMovie.mockResolvedValueOnce(false);
    mocks.state.bowlData = {
      remaining: [{ id: "detail-delete", title: "Delete Me", added_by: "u1" }],
      watched: [],
    };
    renderDashboard();
    fireEvent.click(await screen.findByRole("button", { name: "Details for Delete Me" }));
    fireEvent.click(
      await screen.findByRole("button", { name: 'Delete "Delete Me" from this bowl' })
    );

    expect(await screen.findByText(/could not delete this movie/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Delete Me" })).toBeInTheDocument();
    confirmSpy.mockRestore();
  });

  it("declining the confirmation deletes nothing", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    mocks.state.bowlData = {
      remaining: [{ id: "detail-delete", title: "Delete Me", added_by: "u1" }],
      watched: [],
    };
    renderDashboard();
    fireEvent.click(await screen.findByRole("button", { name: "Details for Delete Me" }));
    fireEvent.click(
      await screen.findByRole("button", { name: 'Delete "Delete Me" from this bowl' })
    );

    expect(mocks.state.handleDeleteMovie).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Delete Me" })).toBeInTheDocument();
    confirmSpy.mockRestore();
  });

  // A watched entry describes a draw that happened. Deleting the bowl row it
  // came from would not undo that, so the action is not offered there.
  it("does not offer delete from a watched movie's details", async () => {
    mocks.state.bowlData = {
      remaining: [],
      watched: [{ id: "w1", title: "Watched Movie", drawn_at: "2026-03-05T12:00:00.000Z" }],
    };
    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    const watchedSection = screen.getByRole("heading", { name: /^watched/i }).closest("section");
    fireEvent.click(within(watchedSection).getByRole("button", { name: /^Watched\s+\d+ watched/ }));
    fireEvent.click(within(watchedSection).getAllByRole("button")[1]);

    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Watched Movie" })).toBeInTheDocument()
    );
    expect(screen.queryByRole("button", { name: /^Delete "/ })).not.toBeInTheDocument();
  });

  it("keeps saved pins inactive in title-first movie details", async () => {
    mocks.state.bowlRow.draw_method = "title_first";
    mocks.state.bowlData = {
      remaining: [{ id: "detail-pin", title: "Pin Me", added_by: "u1", is_pinned: true }],
      watched: [],
    };
    renderDashboard();
    fireEvent.click(await screen.findByRole("button", { name: "Details for Pin Me" }));
    const pinGroup = await screen.findByRole("group", { name: "Favorite" });
    expect(within(pinGroup).getByRole("button", { name: "Remove from favorites" })).toBeDisabled();
    expect(within(pinGroup).getByRole("button", { name: "Remove from favorites" })).toHaveAccessibleDescription("This bowl draws title-first, so favorites don't change anything here.");
    expect(mocks.state.handleSetMoviePin).not.toHaveBeenCalled();
  });

  it("keeps Add Movie enabled when only one active member exists", async () => {
    mocks.state.memberRows = [{ user_id: "u1" }];
    mocks.state.bowlData = { remaining: [], watched: [] };
    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    expect(screen.getByRole("button", { name: "Add a movie to this bowl" })).toBeEnabled();
  });

  it("keeps Add Movie open at the limit while a starter pack title can still be claimed", async () => {
    mocks.state.memberRows = [{ user_id: "u1" }];
    mocks.state.bowlData = {
      remaining: [
        ...Array.from({ length: MAX_UNDRAWN_MOVIES_PER_BOWL - 1 }, (_, index) => ({ id: `m-${index + 1}`, added_by: "u2" })),
        { id: "slip", added_by: null, added_by_name: "Nolan: The '00s", starter_pack: "nolan-2000s" },
      ],
      watched: [],
    };
    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Add a movie to this bowl" })).toBeEnabled();
  });

  // The pack's titles are in every person's pile, so My Movies lists them for
  // owner and member alike: after the person's own, marked by the pack, with
  // no favorite ribbon (output/designs/starter-packs.md).
  it.each([
    ["the owner", "u1"],
    ["a member", "u2"],
  ])("lists the pack's titles after %s's own, marked by the pack", async (_who, currentUserId) => {
    mocks.state.authUserId = currentUserId;
    mocks.state.memberRows = [{ user_id: "u1" }, { user_id: "u2" }];
    mocks.state.bowlData = {
      remaining: [
        { id: "slip", title: "Memento", tmdb_id: 77, added_by: null, added_by_name: "Nolan: The '00s", starter_pack: "nolan-2000s", added_at: "2026-03-06T11:00:00.000Z" },
        { id: "own", title: "Own Movie", tmdb_id: 12, added_by: currentUserId, added_at: "2026-03-06T12:00:00.000Z" },
        { id: "drawn-slip", title: "Insomnia", tmdb_id: 320, added_by: null, added_by_name: "Nolan: The '00s", starter_pack: "nolan-2000s", drawn_at: "2026-03-07T12:00:00.000Z" },
      ],
      watched: [],
    };

    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    const myMoviesSection = screen.getByRole("heading", { name: /my movies/i }).closest("section");
    const cards = within(myMoviesSection).getAllByRole("article");
    expect(cards.map((card) => card.textContent)).toEqual([
      expect.stringContaining("Own Movie"),
      expect.stringContaining("Memento"),
    ]);
    expect(within(myMoviesSection).getByText("2 movies")).toBeInTheDocument();
    expect(within(cards[1]).getByRole("img", { name: "From the Nolan: The '00s pack" })).toBeInTheDocument();
    expect(within(cards[1]).queryByRole("button", { name: /favorite/i })).not.toBeInTheDocument();
    expect(within(cards[0]).getByRole("button", { name: /favorite/i })).toBeInTheDocument();
    expect(screen.queryByText("Your undrawn picks in this bowl.")).not.toBeInTheDocument();
  });

  // Solo draw reads only titles added by you, so a person holding nothing but
  // pack titles would be offered a draw with nothing in it.
  it("shows pack titles instead of the empty line, with no solo draw, to someone with none of their own", async () => {
    mocks.state.memberRows = [{ user_id: "u1" }];
    mocks.state.bowlData = {
      remaining: [
        { id: "slip", title: "Memento", tmdb_id: 77, added_by: null, added_by_name: "Nolan: The '00s", starter_pack: "nolan-2000s" },
      ],
      watched: [],
    };

    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    expect(await screen.findByRole("button", { name: "Details for Memento" })).toBeInTheDocument();
    expect(screen.queryByText("You have no movies in this section.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Draw for myself" })).not.toBeInTheDocument();
  });

  it("claims a pack title from its details and turns it into the person's own", async () => {
    mocks.state.memberRows = [{ user_id: "u1" }];
    const slip = { id: "slip", title: "Memento", tmdb_id: 77, poster_path: "/m.jpg", added_by: null, added_by_name: "Nolan: The '00s", starter_pack: "nolan-2000s" };
    mocks.state.bowlData = { remaining: [slip], watched: [] };
    mocks.state.handleAddMovie.mockResolvedValueOnce({
      ok: true,
      movie: { ...slip, added_by: "u1", added_by_name: null, starter_pack: null, claimed_from_starter_pack: "nolan-2000s", claimed_from_starter_pack_name: "Nolan: The '00s" },
    });

    renderDashboard();
    fireEvent.click(await screen.findByRole("button", { name: "Details for Memento" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Nolan: The '00s")).toBeInTheDocument();
    // No delete: removing a pack stays with the owner in Bowl Settings.
    expect(within(dialog).queryByRole("button", { name: /delete/i })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /comment/i })).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Claim" }));

    await waitFor(() => expect(mocks.state.handleAddMovie).toHaveBeenCalledWith(
      expect.objectContaining({ tmdb_id: 77, title: "Memento", note: null })
    ));
    expect(await within(dialog).findByRole("button", { name: /delete/i })).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Claim" })).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /add a comment/i })).toBeInTheDocument();
  });

  // The answer can land after the details have moved on: it must not turn
  // the title now open into an owned one.
  it("applies a claim that lands late only to the title it was for", async () => {
    mocks.state.memberRows = [{ user_id: "u1" }];
    const slip = { id: "slip", title: "Memento", tmdb_id: 77, added_by: null, added_by_name: "Nolan: The '00s", starter_pack: "nolan-2000s" };
    const other = { id: "other", title: "Insomnia", tmdb_id: 320, added_by: null, added_by_name: "Nolan: The '00s", starter_pack: "nolan-2000s" };
    mocks.state.bowlData = { remaining: [slip, other], watched: [] };
    let finishClaim;
    mocks.state.handleAddMovie.mockImplementationOnce(() => new Promise((resolve) => { finishClaim = resolve; }));

    renderDashboard();
    fireEvent.click(await screen.findByRole("button", { name: "Details for Memento" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Claim" }));
    fireEvent.click(within(screen.getByRole("dialog")).getAllByRole("button", { name: "Close" })[0]);
    fireEvent.click(await screen.findByRole("button", { name: "Details for Insomnia" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Claim" })).toBeEnabled();

    await act(async () => {
      finishClaim({ ok: true, movie: { ...slip, added_by: "u1", added_by_name: null, starter_pack: null } });
    });

    expect(within(dialog).getByRole("heading", { name: "Insomnia" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Claim" })).toBeEnabled();
    expect(within(dialog).queryByRole("button", { name: /delete/i })).not.toBeInTheDocument();
  });

  // Two claims can be in flight at once; each title stays busy until its own
  // answer lands, so neither can be claimed a second time meanwhile.
  it("keeps every pending claim busy until its own answer lands", async () => {
    mocks.state.memberRows = [{ user_id: "u1" }];
    const slip = { id: "slip", title: "Memento", tmdb_id: 77, added_by: null, added_by_name: "Nolan: The '00s", starter_pack: "nolan-2000s" };
    const other = { id: "other", title: "Insomnia", tmdb_id: 320, added_by: null, added_by_name: "Nolan: The '00s", starter_pack: "nolan-2000s" };
    mocks.state.bowlData = { remaining: [slip, other], watched: [] };
    const finish = [];
    const pendingClaim = () => new Promise((resolve) => { finish.push(resolve); });
    mocks.state.handleAddMovie.mockImplementationOnce(pendingClaim).mockImplementationOnce(pendingClaim);
    const openDetails = async (title) => {
      fireEvent.click(await screen.findByRole("button", { name: `Details for ${title}` }));
      return screen.findByRole("dialog");
    };
    const close = () => fireEvent.click(within(screen.getByRole("dialog")).getAllByRole("button", { name: "Close" })[0]);

    renderDashboard();
    fireEvent.click(within(await openDetails("Memento")).getByRole("button", { name: "Claim" }));
    close();
    fireEvent.click(within(await openDetails("Insomnia")).getByRole("button", { name: "Claim" }));
    close();

    expect(within(await openDetails("Memento")).getByRole("button", { name: "Adding..." })).toBeDisabled();
    expect(mocks.state.handleAddMovie).toHaveBeenCalledTimes(2);

    await act(async () => {
      finish[1]({ ok: false, code: "claim_lost", message: "Insomnia was just drawn or claimed by someone else." });
    });
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Adding..." })).toBeDisabled();
  });

  it("keeps the details open with the reason when a claim is refused", async () => {
    mocks.state.memberRows = [{ user_id: "u1" }];
    mocks.state.bowlData = {
      remaining: [{ id: "slip", title: "Memento", tmdb_id: 77, added_by: null, added_by_name: "Nolan: The '00s", starter_pack: "nolan-2000s" }],
      watched: [],
    };
    mocks.state.handleAddMovie.mockResolvedValueOnce({
      ok: false, code: "claim_lost", message: "Memento was just drawn or claimed by someone else. Try adding it again.",
    });

    renderDashboard();
    fireEvent.click(await screen.findByRole("button", { name: "Details for Memento" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Claim" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("just drawn or claimed by someone else");
    expect(within(dialog).getByRole("button", { name: "Claim" })).toBeEnabled();
  });

  it("offers the owner of an empty bowl a starter pack", async () => {
    mocks.state.memberRows = [{ user_id: "u1" }];
    mocks.state.bowlData = { remaining: [], watched: [] };
    renderDashboard();
    fireEvent.click(await screen.findByRole("button", { name: "Start with a starter pack" }));
    expect(mocks.state.navigate).toHaveBeenCalledWith(`/bowl/${mocks.state.bowlId}/settings#starter-pack-all`);
  });

  it("knows the pack it just poured, so a claim from it goes back there", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    mocks.state.memberRows = [{ user_id: "u1" }];
    mocks.state.bowlData = { remaining: [], watched: [] };
    mocks.state.reloadBowl = vi.fn(async () => {
      mocks.state.bowlData = {
        remaining: [{ id: "claimed", title: "Memento", added_by: "u1", claimed_from_starter_pack: "nolan-2000s", claimed_from_starter_pack_name: "Nolan: The '00s" }],
        watched: [],
      };
    });
    renderDashboard();

    fireEvent.click(await screen.findByRole("button", { name: "Pour the Nolan pack" }));
    await waitFor(() => expect(mocks.state.reloadBowl).toHaveBeenCalledTimes(1));
    fireEvent.click(await screen.findByRole("button", { name: "Details for Memento" }));
    fireEvent.click(await screen.findByRole("button", { name: 'Delete "Memento" from this bowl' }));
    expect(confirmSpy).toHaveBeenLastCalledWith(
      'Put "Memento" back in the Nolan: The \'00s pack? Anyone can claim it again.'
    );
    confirmSpy.mockRestore();
  });

  it("does not offer a pack on the strength of the previous bowl's empty list", async () => {
    mocks.state.memberRows = [{ user_id: "u1" }];
    mocks.state.bowlData = { remaining: [], watched: [] };
    // The rows still showing were read for the bowl the picker just left.
    mocks.state.bowlRowsBowlId = "another-bowl";
    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Start with a starter pack" })).not.toBeInTheDocument();
  });

  it("does not offer a pack on the strength of the previous bowl's ownership", async () => {
    mocks.state.memberRows = [{ user_id: "u1" }];
    mocks.state.bowlData = { remaining: [], watched: [] };
    const { rerender } = renderDashboard();
    expect(await screen.findByRole("button", { name: "Start with a starter pack" })).toBeInTheDocument();

    // The picker moves to an empty bowl whose access has not been read yet:
    // being the last bowl's owner says nothing about this one.
    mocks.state.bowlId = "bowl-2";
    mocks.state.heldBowlRow = new Promise(() => {});
    rerender(<BowlDashboard />);
    expect(screen.queryByRole("button", { name: "Start with a starter pack" })).not.toBeInTheDocument();
  });

  it("does not call a bowl empty when its movies failed to load", async () => {
    mocks.state.memberRows = [{ user_id: "u1" }];
    mocks.state.bowlData = { remaining: [], watched: [] };
    mocks.state.bowlErrorMessage = "Unexpected error loading bowl movies.";
    renderDashboard();
    expect(await screen.findByText("Unexpected error loading bowl movies.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start with a starter pack" })).not.toBeInTheDocument();
  });

  it("offers a starter pack to no one else, and not once the bowl has titles", async () => {
    mocks.state.memberRows = [{ user_id: "u1" }, { user_id: "u2" }];
    mocks.state.bowlRow = { name: "Bowl 1", owner_id: "u2", draw_access_mode: "all_members" };
    mocks.state.bowlData = { remaining: [], watched: [] };
    const { unmount } = renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Start with a starter pack" })).not.toBeInTheDocument();
    unmount();

    mocks.state.bowlRow = { name: "Bowl 1", owner_id: "u1", draw_access_mode: "all_members" };
    mocks.state.bowlData = { remaining: [{ id: "m1", title: "Something", added_by: "u1" }], watched: [] };
    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Start with a starter pack" })).not.toBeInTheDocument();
  });

  it("disables Add Movie when undrawn movie limit is reached", async () => {
    mocks.state.memberRows = [{ user_id: "u1" }];
    mocks.state.bowlData = {
      remaining: Array.from({ length: MAX_UNDRAWN_MOVIES_PER_BOWL }, (_, index) => ({
        id: `m-${index + 1}`,
        added_by: "u2",
      })),
      watched: [],
    };
    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    expect(screen.getByRole("button", { name: "Add a movie to this bowl" })).toBeDisabled();
    expect(
      screen.getByText(new RegExp(`undrawn movie limit \\(${MAX_UNDRAWN_MOVIES_PER_BOWL}\\)`, "i"))
    ).toBeInTheDocument();
  });

  it("explains what putting a watched item back removes", async () => {
    mocks.state.memberRows = [{ user_id: "u1" }];
    mocks.state.bowlData = {
      remaining: [],
      watched: [
        {
          id: "w1",
          drawEventId: "draw-1",
          bowlMovieId: "w1",
          tmdb_id: 101,
          title: "Movie A",
          drawn_at: new Date(Date.now() - 60_000).toISOString(),
          added_by: "u1",
        },
      ],
    };
    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    const watchedSection = screen.getByRole("heading", { name: /^watched/i }).closest("section");
    fireEvent.click(within(watchedSection).getByRole("button", { name: /^Watched\s+\d+ watched/ }));
    fireEvent.click(screen.getByRole("button", { name: /movie a/i }));
    await waitFor(() => expect(screen.getByRole("button", { name: /move to bowl/i })).toBeInTheDocument());
    expect(screen.queryByRole("group", { name: "Favorite" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /move to bowl/i }));

    expect(screen.getByText(/put movie back in bowl\?/i)).toBeInTheDocument();
    expect(
      screen.getByText(/puts "movie a" back into the bowl for everyone/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/watch history entries created by that pick are removed/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /put movie back in bowl/i }));

    await waitFor(() => expect(mocks.state.handleReaddMovie).toHaveBeenCalledWith("draw-1"));
  });

  it("withholds the move once the undo window has closed", async () => {
    mocks.state.memberRows = [{ user_id: "u1" }];
    mocks.state.bowlData = {
      remaining: [],
      watched: [
        {
          id: "w1",
          drawEventId: "draw-1",
          bowlMovieId: "w1",
          tmdb_id: 101,
          title: "Movie A",
          drawn_at: "2026-02-23T00:00:00.000Z",
          added_by: "u1",
        },
      ],
    };
    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    const watchedSection = screen.getByRole("heading", { name: /^watched/i }).closest("section");
    fireEvent.click(within(watchedSection).getByRole("button", { name: /^Watched\s+\d+ watched/ }));
    fireEvent.click(screen.getByRole("button", { name: /movie a/i }));

    // The database refuses a late return, so the button must not promise one.
    await waitFor(() => expect(
      screen.getByText(/available for two hours after the draw/i)
    ).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /move to bowl/i })).not.toBeInTheDocument();
  });

  it("enriches watched TMDB details with trailer data before opening the modal", async () => {
    mocks.state.memberRows = [{ user_id: "u1" }];
    mocks.state.bowlData = {
      remaining: [],
      watched: [
        {
          id: "w1",
          tmdb_id: 101,
          title: "Movie A",
          release_date: "2020-01-01",
          drawn_at: "2026-02-23T00:00:00.000Z",
          added_by: "u1",
          profiles: { display_name: "Owner" },
        },
      ],
    };
    mocks.getTmdbMovieDetails.mockResolvedValue({
      runtime: 123,
      trailer: {
        site: "YouTube",
        key: "movie-a-trailer",
        embedUrl: "https://www.youtube.com/embed/movie-a-trailer",
      },
    });

    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    const watchedSection = screen.getByRole("heading", { name: /^watched/i }).closest("section");
    fireEvent.click(within(watchedSection).getByRole("button", { name: /^Watched\s+\d+ watched/ }));
    fireEvent.click(screen.getByRole("button", { name: /movie a/i }));

    await waitFor(() => expect(screen.getByRole("heading", { name: "Movie A", level: 2 })).toBeInTheDocument());
    expect(mocks.getTmdbMovieDetails).toHaveBeenCalledWith(101);
    expect(screen.getByText("Added by")).toBeInTheDocument();
    expect(screen.getByText("Owner")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /watch trailer/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /open on web in/i })).not.toBeInTheDocument();
    expect(screen.queryByTitle("Movie A trailer")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /watch trailer/i }));
    // Re-query rather than asserting on a node captured before the click: the
    // label flips to "Hide trailer", so holding the old reference asserts on
    // whatever that element became rather than on the control itself.
    await waitFor(() => expect(
      screen.getByRole("button", { name: /hide trailer/i })
    ).toHaveAttribute("aria-expanded", "true"));
    expect(await screen.findByTitle("Movie A trailer")).toBeInTheDocument();
  });

  it("preserves the draw event id when moving an enriched watched movie to the bowl", async () => {
    mocks.state.memberRows = [{ user_id: "u1" }];
    mocks.state.bowlData = {
      remaining: [],
      watched: [
        {
          id: "w1",
          drawEventId: "draw-1",
          bowlMovieId: "w1",
          tmdb_id: 238,
          title: "Movie A",
          release_date: "2020-01-01",
          drawn_at: new Date(Date.now() - 60_000).toISOString(),
          added_by: "u1",
        },
      ],
    };
    mocks.getTmdbMovieDetails.mockResolvedValue({
      id: 238,
      runtime: 123,
      trailer: {
        site: "YouTube",
        key: "movie-a-trailer",
        embedUrl: "https://www.youtube.com/embed/movie-a-trailer",
      },
    });

    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    const watchedSection = screen.getByRole("heading", { name: /^watched/i }).closest("section");
    fireEvent.click(within(watchedSection).getByRole("button", { name: /^Watched\s+\d+ watched/ }));
    fireEvent.click(screen.getByRole("button", { name: /movie a/i }));
    await waitFor(() => expect(screen.getByRole("button", { name: /move to bowl/i })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /move to bowl/i }));

    fireEvent.click(screen.getByRole("button", { name: /put movie back in bowl/i }));

    await waitFor(() => expect(mocks.state.handleReaddMovie).toHaveBeenCalledWith("draw-1"));
  });

  it("disables draw for a non-selected member in selected-members mode", async () => {
    mocks.state.authUserId = "u2";
    mocks.state.bowlRow = { name: "Bowl 1", owner_id: "u1", draw_access_mode: "selected_members" };
    mocks.state.memberRows = [{ user_id: "u1" }, { user_id: "u2" }];
    mocks.state.drawPermissionRows = [{ user_id: "u3" }];
    mocks.state.bowlData = { remaining: [{ id: "m1", added_by: "u1" }], watched: [] };
    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    expect(screen.getByRole("button", { name: /draw movie/i })).toBeDisabled();
    expect(screen.getByText(/only selected members can draw in this bowl/i)).toBeInTheDocument();
  });

  it("allows draw for selected member in selected-members mode", async () => {
    mocks.state.authUserId = "u2";
    mocks.state.bowlRow = { name: "Bowl 1", owner_id: "u1", draw_access_mode: "selected_members" };
    mocks.state.memberRows = [{ user_id: "u1" }, { user_id: "u2" }];
    mocks.state.drawPermissionRows = [{ user_id: "u2" }];
    mocks.state.bowlData = { remaining: [{ id: "m1", added_by: "u1" }], watched: [] };
    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    expect(screen.getByRole("button", { name: /draw movie/i })).toBeEnabled();
  });

  it("owner can draw in selected-members mode even if not listed", async () => {
    mocks.state.authUserId = "u1";
    mocks.state.bowlRow = { name: "Bowl 1", owner_id: "u1", draw_access_mode: "selected_members" };
    mocks.state.memberRows = [{ user_id: "u1" }, { user_id: "u2" }];
    mocks.state.drawPermissionRows = [];
    mocks.state.bowlData = { remaining: [{ id: "m1", added_by: "u2" }], watched: [] };
    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    expect(screen.getByRole("button", { name: /draw movie/i })).toBeEnabled();
  });

  it("keeps draw enabled for members in all-members mode", async () => {
    mocks.state.authUserId = "u2";
    mocks.state.bowlRow = { name: "Bowl 1", owner_id: "u1", draw_access_mode: "all_members" };
    mocks.state.memberRows = [{ user_id: "u1" }, { user_id: "u2" }];
    mocks.state.drawPermissionRows = [];
    mocks.state.bowlData = { remaining: [{ id: "m1", added_by: "u1" }], watched: [] };
    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    expect(screen.getByRole("button", { name: /draw movie/i })).toBeEnabled();
  });

  // The ticket is hidden where the draw button is merely disabled, and the
  // difference is deliberate: a greyed draw button explains why this member
  // cannot draw, while a greyed ticket would advertise a ceremony they can
  // never start and explain nothing.
  it("hides the theater ticket from a member who cannot draw, though the draw button stays", async () => {
    mocks.state.authUserId = "u2";
    mocks.state.bowlRow = { name: "Bowl 1", owner_id: "u1", draw_access_mode: "selected_members" };
    mocks.state.memberRows = [{ user_id: "u1" }, { user_id: "u2" }];
    mocks.state.drawPermissionRows = [{ user_id: "u3" }];
    mocks.state.bowlData = { remaining: [{ id: "m1", added_by: "u1" }], watched: [] };
    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    expect(screen.queryByRole("switch", { name: "Previews first" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /draw movie/i })).toBeInTheDocument();
  });

  it("shows the theater ticket once the same member is allowed to draw", async () => {
    mocks.state.authUserId = "u2";
    mocks.state.bowlRow = { name: "Bowl 1", owner_id: "u1", draw_access_mode: "selected_members" };
    mocks.state.memberRows = [{ user_id: "u1" }, { user_id: "u2" }];
    mocks.state.drawPermissionRows = [{ user_id: "u2" }];
    mocks.state.bowlData = { remaining: [{ id: "m1", added_by: "u1" }], watched: [] };
    renderDashboard();
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    expect(screen.getByRole("switch", { name: "Previews first" })).toBeInTheDocument();
  });
});
