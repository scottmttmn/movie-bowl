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
    providersByTmdbId: {},
    locationHash: "",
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

const fetchStreamingProviders = vi.fn(async (tmdbId) => ({
  providers: mocks.state.providersByTmdbId[tmdbId] || [],
  region: "US",
  fetchedAt: null,
}));

vi.mock("../../lib/streamingProviders", () => ({
  fetchStreamingProviders: (...args) => fetchStreamingProviders(...args),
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

import BowlDashboard from "../BowlDashboard";

describe("BowlDashboard streaming match count", () => {
  beforeEach(() => {
    mocks.state.navigate.mockReset();
    mocks.state.streamingServices = [];
    mocks.state.providersByTmdbId = {};
    mocks.state.bowlData = {
      remaining: [
        { id: "m1", added_by: "u1", tmdb_id: 101, title: "Movie A" },
        { id: "m2", added_by: "u1", tmdb_id: 102, title: "Movie B" },
        { id: "m3", added_by: "u1", tmdb_id: -900, title: "Custom Movie" },
      ],
      watched: [],
    };
    fetchStreamingProviders.mockClear();
  });

  afterEach(() => {
    cleanup();
  });

  it("hides the count when the user has no streaming services saved", async () => {
    render(<BowlDashboard />);
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    expect(screen.getByRole("button", { name: /drawing from 3 titles/i })).toBeInTheDocument();
    expect(screen.queryByText(/service/i)).not.toBeInTheDocument();
    expect(fetchStreamingProviders).not.toHaveBeenCalled();
  });


  it("offers nothing to scan while streaming is not narrowing the draw", async () => {
    mocks.state.streamingServices = ["Netflix", "Max"];
    mocks.state.providersByTmdbId = { 101: ["Netflix"], 102: ["Max"] };

    render(<BowlDashboard />);
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    // With prioritization off, streaming changes nothing about the draw. The
    // old "Check your services" action could only ever appear in this state --
    // the one whose streaming readout this line does not show -- so tapping it
    // scanned, resolved, and then had nothing to display.
    expect(screen.queryByRole("button", { name: /check your services/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /drawing from 3 titles/i })).toBeInTheDocument();
    expect(fetchStreamingProviders).not.toHaveBeenCalled();
  });

  it("says the draw is favoring the top-ranked service once prioritizing is on", async () => {
    mocks.state.streamingServices = ["Netflix", "Max"];
    mocks.state.providersByTmdbId = { 101: ["Netflix"], 102: ["Max"] };

    render(<BowlDashboard />);
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());
    expect(fetchStreamingProviders).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /^filters$/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /favor my services/i }));

    await waitFor(() => expect(screen.getByText(/on Netflix/i)).toBeInTheDocument());
    expect(fetchStreamingProviders).toHaveBeenCalledTimes(2);
    const line = screen.getByRole("button", { name: /drawing from 1 title on Netflix/i });
    expect(line).toHaveAttribute("data-tone", "active");
    // The eligible count and the service tally were the same number twice.
    expect(screen.queryByText(/favoring/i)).not.toBeInTheDocument();
  });

  it("shows the ranked post-filter pool and warns about unreachable manual contributors", async () => {
    mocks.state.streamingServices = ["Netflix", "Max"];
    mocks.state.providersByTmdbId = { 101: ["Netflix"], 102: ["Max"] };
    mocks.state.bowlData = {
      remaining: [
        {
          id: "m1",
          added_by: "u1",
          tmdb_id: 101,
          title: "Movie A",
          profiles: { display_name: "Alex" },
        },
        {
          id: "m2",
          added_by: "u2",
          tmdb_id: 102,
          title: "Movie B",
          profiles: { display_name: "Sam" },
        },
        {
          id: "m3",
          added_by: null,
          added_by_name: "Jo",
          tmdb_id: -900,
          title: "Custom Movie",
        },
      ],
      watched: [],
    };

    render(<BowlDashboard />);
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /^filters$/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /favor my services/i }));

    const poolSegment = await screen.findByRole("button", {
      name: /drawing from 1 title on Netflix/i,
    });
    expect(poolSegment).toHaveAttribute("data-tone", "warning");
    // The people readout is now its own segment, as a ratio behind a glyph.
    const reach = screen.getByRole("button", { name: /1 of 3 people have a movie in the draw/i });
    expect(reach).toHaveTextContent("1/3");

    fireEvent.click(
      screen.getByRole("button", { name: /how this bowl picks: .* — some people are filtered out/i })
    );
    expect(screen.getByText(/Jo and Sam are left out — your filters removed every movie they added\./)).toBeInTheDocument();
    expect(fetchStreamingProviders).not.toHaveBeenCalledWith(-900);
  });

  it("favors every match when service ranking is turned off", async () => {
    mocks.state.streamingServices = ["Netflix", "Max"];
    mocks.state.providersByTmdbId = { 101: ["Netflix"], 102: ["Max"] };

    render(<BowlDashboard />);
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /^filters$/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /favor my services/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /top service first/i }));

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /drawing from 2 titles\./i })).toBeInTheDocument()
    );
  });

  it("warns that streaming falls back to the otherwise eligible pool", async () => {
    mocks.state.streamingServices = ["Netflix"];
    mocks.state.providersByTmdbId = { 101: ["Paramount+"], 102: ["Peacock"] };

    render(<BowlDashboard />);
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /^filters$/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /favor my services/i }));

    // A preference that is on but changing nothing should not look like one
    // that works. The sentence is gone; the tone still says it.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /drawing from/i })).toHaveAttribute(
        "data-tone",
        "warning"
      )
    );
  });

  it("opens the filter panel so the count leads to the control that changes it", async () => {
    mocks.state.streamingServices = ["Netflix"];
    mocks.state.providersByTmdbId = { 101: ["Netflix"] };

    render(<BowlDashboard />);
    await waitFor(() => expect(screen.getByText("Bowl 1")).toBeInTheDocument());

    expect(
      screen.queryByRole("checkbox", { name: /favor my services/i })
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /drawing from/i }));

    expect(
      screen.getByRole("checkbox", { name: /favor my services/i })
    ).toBeInTheDocument();
  });

});
