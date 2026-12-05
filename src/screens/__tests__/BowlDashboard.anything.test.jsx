import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const state = {
    bowlId: "bowl-1",
    navigate: vi.fn(),
    authUserId: "u1",
    bowlRow: { name: "Bowl 1", owner_id: "u1" },
    memberRows: [{ user_id: "u1" }],
    bowlData: {
      remaining: [],
      watched: [],
    },
    handleDraw: vi.fn(),
    handleDeleteMovie: vi.fn(async () => true),
    handleReaddMovie: vi.fn(async () => true),
    streamingServices: [],
    preferencesLoading: false,
    preferencesLoadError: null,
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
  };

  return {
    state,
    supabase: {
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
        is: vi.fn(() => query),
        order: vi.fn(() => query),
        range: vi.fn(() => query),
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
    },
    getTmdbMovieDetails: vi.fn(async () => ({})),
    fetchStreamingProviders: vi.fn(async () => ({ providers: [], region: "US", fetchedAt: null })),
    fetchProviderLinks: vi.fn(),
    saveStreamingServices: vi.fn(async () => ({ error: null })),
  };
});

const userBowlsMock = vi.hoisted(() => ({
  bowls: [{ id: "bowl-1", name: "Date Ideas", ownerId: "u1", role: "Owner", memberCount: 1, remainingCount: 2, kind: "anything", emoji: "\u{1F4A1}" }],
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
    handleDraw: mocks.state.handleDraw,
    handleDeleteMovie: mocks.state.handleDeleteMovie,
    handleReaddMovie: mocks.state.handleReaddMovie,
    handleAddMovie: vi.fn(),
  }),
}));

vi.mock("../../hooks/useUserStreamingServices", () => ({
  default: () => ({
    streamingServices: mocks.state.streamingServices,
    saveStreamingServices: mocks.saveStreamingServices,
    defaultDrawSettings: mocks.state.defaultDrawSettings,
    loading: mocks.state.preferencesLoading,
    loadError: mocks.state.preferencesLoadError,
    saveDefaultDrawSettings: vi.fn(async () => ({ error: null })),
  }),
}));

vi.mock("../../lib/supabase", () => ({ supabase: mocks.supabase }));
vi.mock("../../lib/providerLinks", () => ({ fetchProviderLinks: mocks.fetchProviderLinks }));

vi.mock("../../lib/streamingProviders", () => ({
  fetchStreamingProviders: mocks.fetchStreamingProviders,
}));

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

import BowlDashboard from "../BowlDashboard";
import { writeSkipAsk } from "../../utils/whoIsHere";

function renderDashboard() {
  return render(<BowlDashboard />);
}

// The list's open state is remembered per device, so open it only if shut.
function openDrawn() {
  const toggle = screen.getByRole("button", { name: /Drawn/ });
  if (toggle.getAttribute("aria-expanded") !== "true") fireEvent.click(toggle);
}

const slips = () => [
  { id: "s1", added_by: "u1", tmdb_id: -1, title: "Pottery class", cuisine: "Out", link: "https://www.claywork.example/night", note: "Saw it at the library", profiles: { display_name: "Owner" } },
  { id: "s2", added_by: "u2", tmdb_id: -2, title: "Fondue night", cuisine: "At home", profiles: { display_name: "Friend" } },
];

describe("BowlDashboard in an anything bowl", () => {
  beforeEach(() => {
    // These cover the hold path, so the draw is set not to ask who's here:
    // the asking is BowlDashboard.whoIsHere.test.jsx's.
    for (const userId of ["u1", "u2"]) {
      for (const id of ["bowl-1", "bowl-2"]) writeSkipAsk(userId, id, true);
    }
    mocks.state.navigate.mockReset();
    mocks.state.bowlRow = { name: "Date Ideas", owner_id: "u1", kind: "anything", emoji: "\u{1F4A1}" };
    userBowlsMock.bowls = [{ id: "bowl-1", name: "Date Ideas", ownerId: "u1", role: "Owner", memberCount: 1, remainingCount: 2, kind: "anything", emoji: "\u{1F4A1}" }];
    userBowlsMock.loading = false;
    userBowlsMock.error = null;
    mocks.state.memberRows = [{ user_id: "u1" }, { user_id: "u2" }];
    mocks.state.bowlData = { remaining: slips(), watched: [] };
    mocks.state.handleDraw.mockReset();
    mocks.fetchProviderLinks.mockReset().mockResolvedValue({ links: [] });
    mocks.getTmdbMovieDetails.mockReset().mockResolvedValue({});
    mocks.fetchStreamingProviders.mockReset().mockResolvedValue({ providers: [], region: "US", fetchedAt: null });
    vi.useRealTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("speaks of slips and leaves out what only movies have", async () => {
    renderDashboard();
    await waitFor(() => expect(screen.getByText("Date Ideas")).toBeInTheDocument());

    expect(screen.getByRole("button", { name: "Add a slip to this bowl" })).toBeInTheDocument();
    expect(screen.getByText("My Slips")).toBeInTheDocument();
    expect(screen.getByText("Drawn")).toBeInTheDocument();
    expect(screen.queryByText("My Movies")).not.toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: /theater/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Draw for myself/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Drawing from 2 slips. Open draw filters." })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Draw slip from bowl. Press and hold to draw." })).toBeInTheDocument();
    expect(screen.queryByText(/movie/i)).not.toBeInTheDocument();
    expect(mocks.getTmdbMovieDetails).not.toHaveBeenCalled();
  });

  it("draws from every slip and opens it with its link", async () => {
    mocks.state.handleDraw.mockResolvedValue({ ...slips()[0], drawn_at: "2026-11-08T19:00:00Z" });

    renderDashboard();
    await waitFor(() => expect(screen.getByText("Date Ideas")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /draw slip/i }));
    expect(screen.getByText("Reveal a slip?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reveal" }));

    await waitFor(() => expect(mocks.state.handleDraw).toHaveBeenCalledTimes(1));
    expect(mocks.state.handleDraw.mock.calls[0][0]).toMatchObject({
      prioritizeByServices: false,
      tagFilter: null,
      ratingFilter: null,
      genreFilter: null,
      runtimeFilter: null,
    });

    const heading = await screen.findByRole("heading", { name: "Pottery class", level: 2 }, { timeout: 4000 });
    expect(heading).toBeInTheDocument();
    expect(screen.getByText("Saw it at the library")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "claywork.example" })).toHaveAttribute("href", "https://www.claywork.example/night");
    expect(screen.queryByText(/where to watch/i)).not.toBeInTheDocument();
    expect(mocks.getTmdbMovieDetails).not.toHaveBeenCalled();
  });

  it("takes the kind from the bowl itself when the account's bowl list has not answered", async () => {
    userBowlsMock.bowls = [];
    userBowlsMock.error = new Error("context failed");
    mocks.state.handleDraw.mockResolvedValue({ ...slips()[0], drawn_at: "2026-11-08T19:00:00Z" });

    renderDashboard();
    await waitFor(() => expect(screen.getByText("My Slips")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /draw slip/i }));
    fireEvent.click(screen.getByRole("button", { name: "Reveal" }));
    await waitFor(() => expect(mocks.state.handleDraw).toHaveBeenCalledTimes(1));
    expect(mocks.state.handleDraw.mock.calls[0][0]).toMatchObject({
      ratingFilter: null,
      genreFilter: null,
      runtimeFilter: null,
    });
  });

  it("narrows the draw by tag, and keeps the narrowing for next time", async () => {
    mocks.state.handleDraw.mockResolvedValue({ ...slips()[1], drawn_at: "2026-11-08T19:00:00Z" });

    const view = renderDashboard();
    await waitFor(() => expect(screen.getByText("Date Ideas")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    const sheet = screen.getByRole("dialog", { name: "Narrow the draw" });
    expect(within(sheet).getByRole("button", { name: "At home", pressed: true })).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "Out", pressed: true })).toBeInTheDocument();
    expect(within(sheet).queryByRole("radio", { name: "Now" })).not.toBeInTheDocument();
    expect(within(sheet).queryByText(/movie|genre|rating|runtime/i)).not.toBeInTheDocument();

    fireEvent.click(within(sheet).getByRole("button", { name: "Only At home" }));
    expect(within(sheet).getByRole("button", { name: "Out", pressed: false })).toBeInTheDocument();
    expect(await within(sheet).findByText("1 of 2 slips in the draw")).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole("button", { name: "Done" }));

    fireEvent.click(screen.getByRole("button", { name: /draw slip/i }));
    fireEvent.click(screen.getByRole("button", { name: "Reveal" }));
    await waitFor(() => expect(mocks.state.handleDraw).toHaveBeenCalledTimes(1));
    expect(mocks.state.handleDraw.mock.calls[0][0]).toMatchObject({
      tagFilter: { excluded: ["Out"] },
      genreFilter: null,
    });

    view.unmount();
    renderDashboard();
    await waitFor(() => expect(screen.getByText("Date Ideas")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    expect(screen.getByRole("button", { name: "Out", pressed: false })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(screen.getByRole("button", { name: "Out", pressed: true })).toBeInTheDocument();
  });

  it("moves a pick back inside the two hours", async () => {
    const drawnAt = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    mocks.state.bowlData = {
      remaining: [slips()[1]],
      watched: [{ ...slips()[0], drawn_at: drawnAt, drawn_by: "u1" }],
    };

    renderDashboard();
    await waitFor(() => expect(screen.getByText("Date Ideas")).toBeInTheDocument());
    openDrawn();
    fireEvent.click(await screen.findByRole("button", { name: /Pottery class/ }));

    fireEvent.click(await screen.findByRole("button", { name: "Move to Bowl" }));
    const confirm = screen.getByRole("dialog", { name: "Put it back in the bowl?" });
    fireEvent.click(within(confirm).getAllByRole("button").at(-1));
    await waitFor(() => expect(mocks.state.handleReaddMovie).toHaveBeenCalled());
  });

  it("explains the two hours have passed once a pick can no longer go back", async () => {
    const drawnAt = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
    mocks.state.bowlData = {
      remaining: [slips()[1]],
      watched: [{ ...slips()[0], drawn_at: drawnAt, drawn_by: "u1" }],
    };

    renderDashboard();
    await waitFor(() => expect(screen.getByText("Date Ideas")).toBeInTheDocument());
    openDrawn();
    fireEvent.click(await screen.findByRole("button", { name: /Pottery class/ }));

    expect(
      await screen.findByText("Moving a pick back is available for two hours after the draw. Add it again to draw it another time.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Move to Bowl" })).not.toBeInTheDocument();
  });
});
