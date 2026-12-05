import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const state = {
    bowlId: "bowl-1",
    navigate: vi.fn(),
    authUserId: "u1",
    bowlRow: { name: "Friday Night", owner_id: "u1", draw_access_mode: "all_members" },
    bowls: [],
    defaultBowlId: "bowl-2",
    contextLoading: false,
    contextError: null,
    savingDefault: false,
    refresh: vi.fn(async () => null),
    setDefaultBowl: vi.fn(async () => ({ bowls: [], defaultBowlId: "bowl-1" })),
    openBowlAdd: vi.fn(),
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
        single: vi.fn(async () => (table === "bowls"
          ? { data: state.bowlRow, error: null }
          : { data: null, error: null })),
        then: (resolve, reject) => {
          if (table === "bowl_members") {
            return Promise.resolve({ data: [{ user_id: "u1" }], error: null }).then(resolve, reject);
          }
          return Promise.resolve({ data: [], error: null }).then(resolve, reject);
        },
      };
      return query;
    }),
  };

  return { state, supabase };
});

vi.mock("../../hooks/useUserBowls", () => ({
  default: () => ({
    bowls: mocks.state.bowls,
    defaultBowlId: mocks.state.defaultBowlId,
    loading: mocks.state.contextLoading,
    error: mocks.state.contextError,
    refresh: mocks.state.refresh,
    setDefaultBowl: mocks.state.setDefaultBowl,
    savingDefault: mocks.state.savingDefault,
  }),
}));

vi.mock("../../hooks/useBowlAdd", () => ({ default: () => ({ openBowlAdd: mocks.state.openBowlAdd }) }));

vi.mock("../../hooks/useBowl", () => ({
  default: (bowlId) => ({
    bowl: { remaining: [], watched: [] },
    isLoading: false,
    loadedBowlId: bowlId,
    errorMessage: null,
    handleDraw: vi.fn(async () => null),
    handleAddMovie: vi.fn(async () => true),
    handleUpdateMovieNote: vi.fn(async () => ({ ok: true })),
    handleSetMoviePin: vi.fn(async () => ({ ok: true })),
    handleDeleteMovie: vi.fn(async () => true),
    handleReaddMovie: vi.fn(async () => true),
  }),
}));

vi.mock("../../hooks/useUserStreamingServices", () => ({
  default: () => ({
    streamingServices: [],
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
// An empty bowl offers its owner a starter pack, whose section asks a
// serverless route for its people's photos; this suite has no reason to
// exercise that, and without this every render logs a failed fetch.
vi.mock("../../lib/starterPacks", async () => ({
  ...(await vi.importActual("../../lib/starterPacks")),
  fetchStarterPackPeople: vi.fn(async () => ({})),
}));
vi.mock("../../lib/streamingProviders", () => ({
  fetchStreamingProviders: vi.fn(async () => ({ providers: [], region: "US", fetchedAt: null })),
}));
vi.mock("../../lib/tmdbApi", () => ({ getTmdbMovieDetails: vi.fn(async () => ({})) }));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mocks.state.navigate,
    useParams: () => ({ bowlId: mocks.state.bowlId }),
  };
});

import BowlDashboard from "../BowlDashboard";
import { MAX_BOWLS_PER_USER } from "../../utils/appLimits";

const BOWLS = [
  { id: "bowl-1", name: "Friday Night", role: "Owner", remainingCount: 12, memberCount: 3 },
  { id: "bowl-2", name: "Family Movies", role: "Owner", remainingCount: 8, memberCount: 2 },
  { id: "bowl-3", name: "Work Crew", role: "Member", remainingCount: 4, memberCount: 5 },
];

async function renderDashboard() {
  render(<BowlDashboard />);
  await waitFor(() => expect(screen.getByRole("button", { name: /switch bowl/i })).toBeInTheDocument());
}

async function openPicker() {
  fireEvent.click(screen.getByRole("button", { name: /switch bowl/i }));
  return screen.getByRole("dialog", { name: /choose a bowl/i });
}

describe("BowlDashboard bowl picker", () => {
  beforeEach(() => {
    mocks.state.navigate.mockReset();
    mocks.state.setDefaultBowl.mockReset();
    mocks.state.setDefaultBowl.mockImplementation(async () => {
      mocks.state.defaultBowlId = "bowl-1";
      return { bowls: BOWLS, defaultBowlId: "bowl-1" };
    });
    mocks.state.bowlId = "bowl-1";
    mocks.state.bowlRow = { name: "Friday Night", owner_id: "u1", draw_access_mode: "all_members" };
    mocks.state.bowls = BOWLS;
    mocks.state.defaultBowlId = "bowl-2";
    mocks.state.contextLoading = false;
    mocks.state.contextError = null;
    mocks.state.savingDefault = false;
  });

  afterEach(cleanup);

  it("titles the bowl as a picker trigger and shows no home control when it is not home", async () => {
    await renderDashboard();

    expect(screen.getByRole("button", { name: "Switch bowl. Current bowl: Friday Night" })).toBeInTheDocument();
    expect(screen.queryByText("Home bowl")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /my home bowl/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /back/i })).not.toBeInTheDocument();
  });

  it("never shows an invented bowl name while the real one loads", async () => {
    render(<BowlDashboard />);

    // Synchronously, before the bowl row resolves: the account context already
    // knows this bowl, so there is nothing to invent.
    const trigger = screen.getByRole("button", { name: /switch bowl/i });
    expect(trigger).toHaveTextContent("Friday Night");
    expect(screen.queryByText("My Bowl")).not.toBeInTheDocument();

    await waitFor(() => expect(
      screen.getByRole("button", { name: "Switch bowl. Current bowl: Friday Night" })
    ).toBeInTheDocument());
  });

  it("falls back to no name rather than a fake one for an unknown bowl", async () => {
    mocks.state.bowlId = "bowl-unknown";
    mocks.state.bowlRow = { name: "", owner_id: "u1", draw_access_mode: "all_members" };

    render(<BowlDashboard />);

    expect(screen.queryByText("My Bowl")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: /switch bowl/i })).toBeInTheDocument());
    expect(screen.queryByText("My Bowl")).not.toBeInTheDocument();
  });

  it("counts the bowl's members under it with the picker's people mark", async () => {
    await renderDashboard();

    // The same number the picker row shows for this bowl, from the same context.
    const people = await screen.findByRole("button", { name: "3 people in this bowl. See who." });
    expect(people.querySelector("[data-member-count]")).toHaveAttribute("data-member-count", "3");
  });

  it("marks the header with a non-interactive badge on the home bowl", async () => {
    mocks.state.defaultBowlId = "bowl-1";

    await renderDashboard();

    expect(screen.getByText("Home bowl")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /home bowl/i })).not.toBeInTheDocument();
  });

  it("groups owned and shared bowls with undrawn counts and state markers", async () => {
    await renderDashboard();
    const dialog = await openPicker();

    expect(within(dialog).getByText("Owned by you")).toBeInTheDocument();
    expect(within(dialog).getByText("Shared with you")).toBeInTheDocument();
    // The counts show as numbers beside marks; the row's name says them in words.
    expect(within(dialog).getByRole("button", { name: /12 to draw · 3 members$/ })).toHaveTextContent("123");
    expect(within(dialog).getByRole("button", { name: /4 to draw · 5 members$/ })).toHaveTextContent("45");
    expect(within(dialog).queryByText(/12 movies/)).not.toBeInTheDocument();

    expect(within(dialog).getByRole("button", { name: /Friday Night, current bowl/ })).toHaveAttribute("aria-current", "true");
    expect(within(dialog).getByRole("button", { name: /Family Movies, home bowl/ })).toBeInTheDocument();
  });

  it("opens another bowl without changing the home bowl", async () => {
    await renderDashboard();
    const dialog = await openPicker();

    fireEvent.click(within(dialog).getByRole("button", { name: /Work Crew/ }));

    expect(mocks.state.navigate).toHaveBeenCalledWith("/bowl/bowl-3");
    expect(mocks.state.setDefaultBowl).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: /choose a bowl/i })).not.toBeInTheDocument();
  });

  it("only closes when the current bowl is chosen", async () => {
    await renderDashboard();
    const dialog = await openPicker();

    fireEvent.click(within(dialog).getByRole("button", { name: /Friday Night, current bowl/ }));

    expect(mocks.state.navigate).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: /choose a bowl/i })).not.toBeInTheDocument();
  });

  it("moves the home designation from inside the picker without closing it", async () => {
    await renderDashboard();
    const dialog = await openPicker();

    fireEvent.click(within(dialog).getByRole("button", { name: "Make Friday Night my home bowl" }));

    await waitFor(() => expect(mocks.state.setDefaultBowl).toHaveBeenCalledWith("bowl-1"));
    expect(screen.getByRole("dialog", { name: /choose a bowl/i })).toBeInTheDocument();
    expect(mocks.state.navigate).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByText("Friday Night is now your home bowl.")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /my home bowl/i })).not.toBeInTheDocument();
    expect(screen.getByText("Home bowl")).toBeInTheDocument();
  });

  it("keeps the previous home bowl when the save fails", async () => {
    mocks.state.setDefaultBowl.mockImplementation(async () => null);

    await renderDashboard();
    const dialog = await openPicker();
    fireEvent.click(within(dialog).getByRole("button", { name: "Make Friday Night my home bowl" }));

    await waitFor(() => expect(
      within(screen.getByRole("dialog", { name: /choose a bowl/i }))
        .getByText("Could not change your home bowl. Please try again.")
    ).toBeInTheDocument());
    expect(screen.getByRole("dialog", { name: /choose a bowl/i })).toBeInTheDocument();
    expect(within(screen.getByRole("dialog", { name: /choose a bowl/i }))
      .getByRole("button", { name: /Family Movies, home bowl/ })).toBeInTheDocument();
  });

  it("closes on Escape and returns focus to the trigger", async () => {
    await renderDashboard();
    await openPicker();

    fireEvent.keyDown(document, { key: "Escape" });

    await waitFor(() => expect(screen.queryByRole("dialog", { name: /choose a bowl/i })).not.toBeInTheDocument());
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /switch bowl/i }));
  });

  // Unlike the header on account pages, the bowl page keeps its picker with a
  // single bowl: it is where a second bowl gets created.
  it("still opens the picker with only one bowl, to offer a new one", async () => {
    mocks.state.bowls = [BOWLS[0]];
    mocks.state.defaultBowlId = "bowl-1";

    await renderDashboard();
    const dialog = await openPicker();

    expect(within(dialog).getByRole("button", { name: /Friday Night, current bowl/ })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Create new bowl" })).toBeEnabled();
  });

  it("disables creation at the owned-bowl limit and explains why", async () => {
    mocks.state.bowls = Array.from({ length: MAX_BOWLS_PER_USER }, (_unused, index) => ({
      id: index === 0 ? "bowl-1" : `owned-${index}`,
      name: index === 0 ? "Friday Night" : `Bowl ${index}`,
      role: "Owner",
      remainingCount: 1,
      memberCount: 1,
    }));

    await renderDashboard();
    const dialog = await openPicker();

    expect(within(dialog).getByRole("button", { name: /create new bowl/i })).toBeDisabled();
    expect(within(dialog).getByText(`You can create up to ${MAX_BOWLS_PER_USER} bowls.`)).toBeInTheDocument();
  });

  it("offers a retry inside the picker when the bowl context could not load", async () => {
    mocks.state.bowls = [];
    mocks.state.contextError = "Could not load your bowls. Please try again.";

    await renderDashboard();
    const dialog = await openPicker();

    expect(within(dialog).getByText("Could not load your bowls. Please try again.")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: /try again/i }));
    expect(mocks.state.refresh).toHaveBeenCalledWith({ force: true });
  });
});
