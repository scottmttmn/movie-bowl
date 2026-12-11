import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  bowlData: {
    remaining: [
      { id: "movie-1", tmdb_id: 101, title: "Arrival", added_by: "user-1" },
      { id: "movie-2", tmdb_id: 202, title: "Dune", added_by: "user-1" },
    ],
    watched: [],
  },
  handleDraw: vi.fn(),
  reload: vi.fn(),
  getTmdbMovieDetails: vi.fn(async () => ({})),
  live: { props: null, announceDraw: vi.fn() },
  preferencesLoading: false,
  streamingServices: [],
  fetchProviders: vi.fn(),
  providerLinks: [],
}));

vi.mock("../hooks/useTvBowls", () => ({
  useTvBowlAccess: () => ({
    bowlMeta: { name: "Family Night", ownerId: "user-1", canDraw: true },
    isLoading: false,
    errorMessage: null,
  }),
}));

vi.mock("../../hooks/useBowl", () => ({
  default: () => ({
    bowl: mocks.bowlData,
    isLoading: false,
    errorMessage: null,
    reload: mocks.reload,
    handleDraw: mocks.handleDraw,
    handleReaddMovie: vi.fn(),
    filterMetadataFetchers: {
      fetchMovieDetails: (tmdbId) => mocks.getTmdbMovieDetails(tmdbId),
      fetchProviders: (tmdbId) => mocks.fetchProviders(tmdbId),
      fetchFilterMetadata: async () => null,
    },
  }),
}));

vi.mock("../../hooks/useUserStreamingServices", () => ({
  default: () => ({
    streamingServices: mocks.streamingServices,
    displayName: "Owner",
    defaultDrawSettings: {
      prioritizeStreaming: false,
      includeUnknownRatings: true,
      includeUnknownGenres: true,
      includeUnknownRuntime: true,
      theaterModeEnabled: false,
    },
    loading: mocks.preferencesLoading,
  }),
}));

vi.mock("../../hooks/useBowlLiveDraw", () => ({
  default: (props) => {
    mocks.live.props = props;
    return { televisionPresent: false, announceDraw: mocks.live.announceDraw };
  },
}));

vi.mock("../../lib/tmdbApi", () => ({ getTmdbMovieDetails: mocks.getTmdbMovieDetails }));
vi.mock("../../lib/streamingProviders", () => ({
  fetchStreamingProviders: async () => ({ providers: [], region: "US", fetchedAt: null }),
}));
vi.mock("../../lib/providerLinks", () => ({ fetchProviderLinks: async () => ({ links: mocks.providerLinks }) }));

import { clearDrawSelectionCache } from "../../utils/drawSelection";
import TvTonightScreen from "../screens/TvTonightScreen";

function renderTonight() {
  return render(
    <MemoryRouter initialEntries={["/tv/bowl/family"]}>
      <Routes>
        <Route path="/tv/bowl/:bowlId" element={<TvTonightScreen userId="user-1" />} />
      </Routes>
      <NavigateProbe />
    </MemoryRouter>
  );
}

function NavigateProbe() {
  const navigate = useNavigate();
  return <button type="button" hidden onClick={() => navigate("/tv/bowl/other")}>Other bowl</button>;
}

const announced = (overrides = {}) => ({
  bowlMovieId: "movie-1",
  title: "Arrival",
  methodId: "person_first",
  preview: null,
  reveal: null,
  drawnBy: "Robin",
  ...overrides,
});

describe("TV live draw", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    clearDrawSelectionCache();
    mocks.handleDraw.mockReset();
    mocks.reload.mockReset();
    mocks.live = { props: null, announceDraw: vi.fn() };
    mocks.preferencesLoading = false;
    mocks.streamingServices = [];
    mocks.providerLinks = [];
    mocks.fetchProviders.mockReset();
    mocks.fetchProviders.mockResolvedValue({ providers: [], region: "US", fetchedAt: null });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("listens on its bowl as a television while it sits on the draw screen", () => {
    renderTonight();
    expect(mocks.live.props).toMatchObject({ bowlId: "family", surface: "tv", available: true });

    fireEvent.click(screen.getByRole("button", { name: /draw a movie/i }));
    expect(mocks.live.props.available).toBe(false);
  });

  it("plays a phone's draw without naming the drawer, then lands on the movie", async () => {
    mocks.reload.mockResolvedValue({
      watched: [{ id: "event-1", drawEventId: "event-1", bowlMovieId: "movie-1", tmdb_id: 101, title: "Arrival", added_by: "user-1", drawn_at: new Date().toISOString() }],
    });
    renderTonight();

    vi.useFakeTimers();
    await act(async () => {
      mocks.live.props.onDraw(announced());
      await Promise.resolve();
    });
    expect(mocks.reload).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".tv-draw-reveal-stage")).not.toBeNull();
    // The drawer's name on a slip read as a second person among the piles.
    expect(document.querySelector("[data-testid='draw-reveal-drawn-by']")).toBeNull();
    expect(mocks.live.props.available).toBe(false);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    vi.useRealTimers();
    await waitFor(() => expect(document.querySelector(".draw-reveal-stage")).toBeNull());
    expect(screen.getAllByText("Arrival").length).toBeGreaterThan(0);
    expect(mocks.live.announceDraw).not.toHaveBeenCalled();
  });

  it("offers the watch button on a phone's draw, which arrives with no services of its own", async () => {
    mocks.streamingServices = ["Max"];
    mocks.fetchProviders.mockResolvedValue({ providers: ["Max"], status: "ready", region: "US", fetchedAt: null });
    mocks.providerLinks = [{ service: "Max", type: "sub", webUrl: "https://play.max.com/movie/kings" }];
    mocks.reload.mockResolvedValue({
      watched: [{ id: "event-1", drawEventId: "event-1", bowlMovieId: "movie-1", tmdb_id: 101, title: "Arrival", added_by: "user-1", drawn_at: new Date().toISOString() }],
    });
    renderTonight();

    vi.useFakeTimers();
    await act(async () => {
      mocks.live.props.onDraw(announced());
      await vi.advanceTimersByTimeAsync(3000);
    });
    vi.useRealTimers();
    await waitFor(() => expect(document.querySelector(".draw-reveal-stage")).toBeNull());
    expect(mocks.fetchProviders).toHaveBeenCalledWith(101);
    expect(await screen.findByLabelText("Watch on Max")).toBeInTheDocument();
  });

  it("ignores an announcement the reloaded bowl does not show", async () => {
    mocks.reload.mockResolvedValue({ watched: [] });
    renderTonight();

    vi.useFakeTimers();
    await act(async () => {
      mocks.live.props.onDraw(announced({ bowlMovieId: "nope" }));
      await vi.advanceTimersByTimeAsync(3000);
    });
    vi.useRealTimers();
    expect(document.querySelector(".draw-reveal-stage")).toBeNull();
    expect(mocks.live.props.available).toBe(true);
  });

  it("announces its own draw without naming anyone", async () => {
    mocks.handleDraw.mockResolvedValue({ id: "movie-1", tmdb_id: 101, title: "Arrival", streamingProviders: [] });
    renderTonight();

    fireEvent.click(screen.getByRole("button", { name: /draw a movie/i }));
    fireEvent.click(screen.getByRole("button", { name: /^draw$/i }));
    await waitFor(() => expect(mocks.live.announceDraw).toHaveBeenCalledTimes(1));
    expect(mocks.live.announceDraw).toHaveBeenCalledWith(expect.objectContaining({
      bowlMovieId: "movie-1",
      title: "Arrival",
      drawnBy: "",
    }), "family");
  });

  it("takes an announced replay down at once when the TV moves to another bowl", async () => {
    // The reload never answers, so only the bowl change can end the replay.
    mocks.reload.mockReturnValue(new Promise(() => {}));
    renderTonight();

    await act(async () => {
      mocks.live.props.onDraw(announced());
      await Promise.resolve();
    });
    expect(document.querySelector(".draw-reveal-stage")).not.toBeNull();

    fireEvent.click(screen.getByText("Other bowl"));
    expect(document.querySelector(".draw-reveal-stage")).toBeNull();
    expect(mocks.live.props).toMatchObject({ bowlId: "other", available: true });
  });

  it("does not say it is listening until its saved preferences have loaded", () => {
    mocks.preferencesLoading = true;
    renderTonight();
    expect(mocks.live.props.available).toBe(false);
  });
});
