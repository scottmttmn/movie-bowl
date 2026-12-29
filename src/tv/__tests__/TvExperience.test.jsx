import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  qrToDataUrl: vi.fn(async (text) => `data:image/png;base64,${btoa(text)}`),
  bowls: [
    {
      id: "family",
      name: "Family Night",
      remainingCount: 12,
      memberCount: 4,
      role: "Owner",
      lastActivityAt: "2026-07-27T20:00:00.000Z",
    },
    {
      id: "friends",
      name: "Friday Friends",
      remainingCount: 8,
      memberCount: 6,
      role: "Member",
      lastActivityAt: "2026-07-26T20:00:00.000Z",
    },
  ],
  reloadBowls: vi.fn(),
  signOutThisDevice: vi.fn(async () => ({ error: null })),
  bowlData: {
    remaining: [
      {
        id: "movie-1",
        tmdb_id: 101,
        title: "Arrival",
        genres: ["Science Fiction", "Drama"],
      },
    ],
    watched: [
      {
        id: "draw-1",
        drawEventId: "draw-1",
        bowlMovieId: "movie-1",
        tmdb_id: 101,
        title: "Arrival",
        drawn_at: "2026-08-31T19:00:00.000Z",
        added_by_name: "Alex",
        note: "Smart science fiction for movie night.",
      },
    ],
  },
  bowlError: null,
  bowlLoading: false,
  handleDraw: vi.fn(),
  handleReaddMovie: vi.fn(),
  handleRemoveFromWatched: vi.fn(),
  getTmdbMovieDetails: vi.fn(),
  fetchStreamingProviders: vi.fn(),
  fetchProviderLinks: vi.fn(),
  streamingServices: ["Netflix", "Max"],
  prioritizeStreaming: true,
  theaterModeEnabled: false,
  providersByTmdbId: { 101: ["Netflix"] },
  providerLogosByTmdbId: {},
  drawMethod: "person_first",
  memberCount: null,
  homeBowlId: "family",
  people: null,
}));

vi.mock("../hooks/useTvBowls", () => ({
  useTvBowls: () => ({
    bowls: mocks.bowls,
    homeBowlId: mocks.homeBowlId,
    isLoading: false,
    errorMessage: null,
    reload: mocks.reloadBowls,
  }),
  useTvBowlAccess: () => ({
    bowlMeta: {
      name: "Family Night",
      ownerId: "user-1",
      canDraw: true,
      drawMethod: mocks.drawMethod,
      memberCount: mocks.memberCount,
    },
    isLoading: false,
    errorMessage: null,
  }),
}));

vi.mock("../../hooks/useBowl", () => ({
  default: () => ({
    bowl: mocks.bowlData,
    isLoading: mocks.bowlLoading,
    errorMessage: mocks.bowlError,
    handleDraw: mocks.handleDraw,
    handleReaddMovie: mocks.handleReaddMovie,
    handleRemoveFromWatched: mocks.handleRemoveFromWatched,
  }),
}));

// The roster behind the who's-here panel. Null is a bowl nobody asked about.
vi.mock("../../hooks/useBowlPeople", () => ({
  default: (_bowlId, { enabled = false } = {}) => (
    enabled && mocks.people
      ? { status: "ready", isRefreshing: false, invites: [], ...mocks.people }
      : { status: enabled ? "loading" : "idle", isRefreshing: false, members: [], invites: [], names: {} }
  ),
}));

// The live channel has its own suite (TvLiveDraw); here it would open a real
// Realtime socket to the placeholder project and log a transport failure.
vi.mock("../../hooks/useBowlLiveDraw", () => ({
  default: () => ({ televisionPresent: false, announceDraw: () => {} }),
}));

vi.mock("../../lib/streamingProviders", () => ({
  fetchStreamingProviders: (...args) => mocks.fetchStreamingProviders(...args),
}));
vi.mock("../../lib/providerLinks", () => ({ fetchProviderLinks: mocks.fetchProviderLinks }));

vi.mock("../../hooks/useUserStreamingServices", () => ({
  default: () => ({
    streamingServices: mocks.streamingServices,
    displayName: "Viewer",
    defaultDrawSettings: {
      prioritizeStreaming: mocks.prioritizeStreaming,
      theaterModeEnabled: mocks.theaterModeEnabled,
      useStreamingRank: true,
      selectedRatings: ["PG", "PG-13", "R"],
      includeUnknownRatings: true,
      selectedGenres: null,
      includeUnknownGenres: true,
      runtimeMinMinutes: 80,
      runtimeMaxMinutes: 180,
      includeUnknownRuntime: true,
    },
    loading: false,
  }),
}));

vi.mock("qrcode", () => ({ default: { toDataURL: mocks.qrToDataUrl } }));

// Drawing for yourself is its own hook, tested on its own; here it is the
// panel's wiring: the tiles, the run, and the result screen it lands on.
const forMyself = vi.hoisted(() => ({ scope: "bowl", run: null, setScope: null, loadError: "", reload: null }));
vi.mock("../../hooks/useDrawForMyself", () => ({
  default: () => ({
    scope: forMyself.scope,
    setScope: forMyself.setScope,
    counts: { bowl: 1, all: 4 },
    scopedRows: [{ id: "movie-1" }],
    isLoading: false,
    loadError: forMyself.loadError,
    reload: forMyself.reload,
    revealRun: null,
    isBusy: false,
    errorMessage: "",
    canRetrySave: false,
    run: forMyself.run,
    retry: vi.fn(),
    clearError: vi.fn(),
    dismissResult: vi.fn(),
  }),
}));

vi.mock("../../lib/tmdbApi", () => ({
  getTmdbMovieDetails: mocks.getTmdbMovieDetails,
}));

import { AUTO_LOOKUP_TITLE_LIMIT } from "../../hooks/useDrawPoolCount";
import { getDrawReveal } from "../../utils/drawReveal";
import { getContributorBucketKey } from "../../utils/drawBuckets";
import { AWAY_TTL_MS, writeAwayKeys } from "../../utils/whoIsHere";
import TvBowlPicker from "../screens/TvBowlPicker";
import TvTonightScreen from "../screens/TvTonightScreen";

function renderPicker({ autoOpenLastBowl = false, path = "/tv/bowls" } = {}) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path={path}
          element={
            <TvBowlPicker
              userId="user-1"
              onSignOut={mocks.signOutThisDevice}
              autoOpenLastBowl={autoOpenLastBowl}
            />
          }
        />
        <Route path="/tv/bowl/:bowlId" element={<div>Tonight route</div>} />
      </Routes>
    </MemoryRouter>
  );
}

// Split out so a test can re-render the same tree after the account's settings
// change on the phone, which is how a TV learns about one.
function renderTonightTree() {
  return (
    <MemoryRouter initialEntries={["/tv/bowl/family"]}>
      <Routes>
        <Route
          path="/tv/bowl/:bowlId"
          element={
            <TvTonightScreen userId="user-1" />
          }
        />
        <Route path="/tv/bowls" element={<div>Bowl picker route</div>} />
      </Routes>
    </MemoryRouter>
  );
}

function renderTonight() {
  return render(renderTonightTree());
}

// The readout is one element holding several spans, so it is addressed as a
// whole rather than by any one clause inside it. Its counts settle a tick after
// it first renders, which is why callers wait on the content and not the node.
function getDrawReadout() {
  return screen.getByText((_content, element) =>
    Boolean(element?.classList?.contains("tv-draw-readout"))
  );
}

function setElementRect(element, { left, top, width, height }) {
  element.getBoundingClientRect = () => ({
    x: left,
    y: top,
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    toJSON: () => ({}),
  });
}

describe("Movie Bowl TV experience", () => {
  beforeEach(() => {
    mocks.memberCount = null;
    mocks.people = null;
    mocks.fetchProviderLinks.mockReset().mockResolvedValue({ links: [] });
    window.localStorage.clear();
    window.sessionStorage.clear();
    mocks.handleDraw.mockReset();
    mocks.handleReaddMovie.mockReset();
    mocks.handleRemoveFromWatched.mockReset();
    mocks.getTmdbMovieDetails.mockReset();
    mocks.fetchStreamingProviders.mockReset();
    mocks.fetchStreamingProviders.mockImplementation(async (tmdbId) => ({
      providers: mocks.providersByTmdbId[tmdbId] || [],
      providerLogos: mocks.providerLogosByTmdbId[tmdbId] || {},
      region: "US",
      fetchedAt: null,
    }));
    mocks.providerLogosByTmdbId = {};
    mocks.prioritizeStreaming = true;
    mocks.theaterModeEnabled = false;
    mocks.streamingServices = ["Netflix", "Max"];
    mocks.bowlError = null;
    mocks.bowlLoading = false;
    mocks.bowlData = {
      remaining: [
        {
          id: "movie-1",
          tmdb_id: 101,
          title: "Arrival",
          genres: ["Science Fiction", "Drama"],
        },
      ],
      watched: [
        {
          id: "draw-1",
          drawEventId: "draw-1",
          bowlMovieId: "movie-1",
          tmdb_id: 101,
          title: "Arrival",
          drawn_at: "2026-08-31T19:00:00.000Z",
          added_by_name: "Alex",
          note: "Smart science fiction for movie night.",
        },
      ],
    };
    mocks.streamingServices = ["Netflix", "Max"];
    mocks.prioritizeStreaming = true;
    mocks.providersByTmdbId = { 101: ["Netflix"] };
    mocks.drawMethod = "person_first";
    delete window.YT;
    delete window.onYouTubeIframeAPIReady;
    vi.useRealTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("opens the last bowl directly from the TV launch route", async () => {
    window.localStorage.setItem("movie-bowl:tv:last-bowl:user-1", "friends");

    renderPicker({ autoOpenLastBowl: true, path: "/tv" });

    expect(await screen.findByText("Tonight route")).toBeInTheDocument();
  });

  // Cancelling must hand focus back to the control that opened the dialog, but
  // only that once. Left standing, the marker would make the most destructive
  // control on the screen the default target every time the picker re-scoped.
  it("returns focus to sign-out after cancelling, and only that once", async () => {
    renderPicker();

    const openSignOut = await screen.findByRole("button", { name: /sign out of this tv/i });
    fireEvent.click(openSignOut);

    fireEvent.click(await screen.findByRole("button", { name: /^cancel$/i }));

    await waitFor(() => expect(openSignOut).toHaveFocus());
    await waitFor(() => expect(openSignOut).not.toHaveAttribute("data-tv-autofocus"));
    expect(mocks.signOutThisDevice).not.toHaveBeenCalled();
  });

  // Back is the whole exit, because the Google TV shell reads the web app
  // leaving /tv as a request to close the app. A control that navigated there
  // instead would drop a remote into the phone interface, which consumes every
  // D-pad key and answers none of them. That includes the empty state, whose
  // next step is genuinely on a phone and cannot be offered here.
  it("offers no control that leaves TV mode", async () => {
    renderPicker();

    expect(await screen.findByRole("heading", { name: "Choose a bowl" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /exit tv mode/i })).not.toBeInTheDocument();

    cleanup();
    const populatedBowls = mocks.bowls;
    mocks.bowls = [];
    try {
      renderPicker();

      expect(await screen.findByRole("heading", { name: "No bowls found" })).toBeInTheDocument();
      expect(screen.queryAllByRole("button").map((button) => button.textContent)).toEqual([
        "Sign out of this TV",
        "Feedback",
      ]);
    } finally {
      mocks.bowls = populatedBowls;
    }
  });

  // The television hands feedback to a phone rather than asking for typing.
  it("shows a code that opens feedback about the TV on a phone, and Back closes it", async () => {
    renderPicker();

    fireEvent.click(await screen.findByRole("button", { name: "Feedback" }));
    const dialog = screen.getByRole("dialog", { name: "Feedback" });
    const code = await within(dialog).findByRole("img", { name: /QR code/ });
    expect(atob(code.getAttribute("src").split(",")[1])).toBe(`${window.location.origin}/bowls?feedback=tv`);
    expect(screen.getByRole("main", { hidden: true })).toHaveAttribute("inert");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  // Drawing for yourself lives in a bowl's who's-here panel now, so the
  // picker offers bowls and nothing else to choose between.
  it("names who is watching and offers only the bowls", async () => {
    renderPicker();

    expect(await screen.findByText("Viewer")).toBeInTheDocument();
    expect(screen.queryByText(/viewer@example\.com/i)).not.toBeInTheDocument();
    await screen.findByRole("button", { name: /^Family Night/ });
    expect(screen.queryByRole("button", { name: /draw from my movies/i })).not.toBeInTheDocument();
  });

  it("draws each bowl as My Bowls does: the house on home, then its counts", async () => {
    renderPicker();

    const family = await screen.findByRole("button", {
      name: "Family Night, home bowl, 12 titles to draw, 4 members",
    });
    const friends = screen.getByRole("button", {
      name: "Friday Friends, 8 titles to draw, 6 members",
    });
    expect(family.querySelectorAll("svg")).toHaveLength(3);
    expect(friends.querySelectorAll("svg")).toHaveLength(2);
    expect(screen.queryByText(/owner|member$|open tonight/i)).not.toBeInTheDocument();
  });

  it("remembers the last bowl as a focus preference on the bowl picker", async () => {
    window.localStorage.setItem("movie-bowl:tv:last-bowl:user-1", "friends");

    renderPicker();

    expect(screen.getByRole("heading", { name: "Choose a bowl" })).toBeInTheDocument();

    const familyButton = screen.getByRole("button", { name: /family night/i });
    const friendsButton = screen.getByRole("button", { name: /friday friends/i });
    const signOutButton = screen.getByRole("button", { name: /sign out of this tv/i });

    setElementRect(familyButton, { left: 40, top: 180, width: 360, height: 260 });
    setElementRect(friendsButton, { left: 430, top: 180, width: 360, height: 260 });
    setElementRect(signOutButton, { left: 900, top: 20, width: 160, height: 60 });

    await waitFor(() => expect(friendsButton).toHaveFocus());

    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(friendsButton).toHaveFocus();

    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(familyButton).toHaveFocus();

    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(friendsButton).toHaveFocus();

    fireEvent.keyDown(window, { key: "Enter" });
    expect(screen.getByText("Tonight route")).toBeInTheDocument();
  });

  const getStreamingMode = () =>
    screen.getAllByRole("radio").find((mode) => mode.getAttribute("aria-checked") === "true");

  const clickStreamingMode = (name) =>
    fireEvent.click(screen.getByRole("radio", { name }));

  it("states how much of the bowl the draw is favoring", async () => {
    renderTonight();

    await waitFor(() =>
      expect(getDrawReadout()).toHaveTextContent(/^Drawing from 1 on Netflix$/)
    );
    // The readout is a flex row, which trims an ordinary leading space off the
    // service text: on a television it read "1on Netflix". jsdom has no
    // layout to show that, so hold the space that survives it.
    expect(getDrawReadout().textContent).toContain("1\u00a0on Netflix");
  });

  // The count this television runs itself used to show as "up to" first. Until
  // it answers the line is held: invisible on a first visit, and last visit's
  // answer after that, so a refresh opens on the number it settles on.
  it("holds the readout while the count runs instead of showing an interim one", async () => {
    let answerProviders;
    const heldProviders = new Promise((resolve) => { answerProviders = resolve; });
    const liveProviders = mocks.fetchStreamingProviders.getMockImplementation();
    mocks.fetchStreamingProviders.mockImplementation(async (...args) => {
      await heldProviders;
      return liveProviders(...args);
    });
    renderTonight();

    await waitFor(() => expect(getDrawReadout()).toHaveStyle({ visibility: "hidden" }));
    expect(getDrawReadout()).toHaveAttribute("aria-hidden", "true");

    answerProviders();
    await waitFor(() =>
      expect(getDrawReadout()).toHaveTextContent(/^Drawing from 1 on Netflix$/)
    );
    expect(getDrawReadout()).not.toHaveStyle({ visibility: "hidden" });
    cleanup();

    // The next visit opens on that answer while its own count is still running.
    mocks.fetchStreamingProviders.mockImplementation(() => new Promise(() => {}));
    renderTonight();

    await waitFor(() =>
      expect(getDrawReadout()).toHaveTextContent(/^Drawing from 1 on Netflix$/)
    );
    expect(getDrawReadout()).not.toHaveTextContent(/up to/);
  });

  // The phone answers a bowl this size with "Preview filter matches"; the
  // television has nobody to tap it, so it must resolve the count itself
  // rather than leave the room reading "up to".
  it("resolves an exact count for a bowl too large for the phone's automatic scan", async () => {
    const titleCount = AUTO_LOOKUP_TITLE_LIMIT + 1;
    mocks.providersByTmdbId = {};
    mocks.bowlData = {
      ...mocks.bowlData,
      remaining: Array.from({ length: titleCount }, (unused, index) => {
        const tmdbId = 2000 + index;
        // Half are on Netflix, so the resolved pool is a real subset and the
        // readout has an exact number to state rather than the whole bowl.
        mocks.providersByTmdbId[tmdbId] = index % 2 === 0 ? ["Netflix"] : ["Hulu"];
        return {
          id: `large-${index}`,
          tmdb_id: tmdbId,
          title: `Large ${index}`,
          genres: ["Drama"],
        };
      }),
    };

    renderTonight();

    await waitFor(() =>
      expect(getDrawReadout()).toHaveTextContent(/^Drawing from 51 on Netflix$/)
    );
    expect(getDrawReadout()).not.toHaveTextContent(/up to/);
    expect(mocks.fetchStreamingProviders).toHaveBeenCalledTimes(titleCount);
  });

  // What the remote changes here belongs to this television. Anyone in the room
  // can pick it up, so relaxing a filter tonight must not rewrite what the
  // account owner browses with tomorrow.
  it("keeps a change made with the remote on this television", async () => {
    renderTonight();

    await screen.findByRole("radio", { name: /^favor netflix, then max$/i });
    expect(getStreamingMode()).toHaveAccessibleName(/^favor netflix, then max$/i);

    clickStreamingMode(/ignore streaming services/i);

    await waitFor(() =>
      expect(getStreamingMode()).toHaveAccessibleName(/ignore streaming services/i)
    );
    expect(
      JSON.parse(window.localStorage.getItem("movie-bowl:tv:draw-settings:user-1"))
    ).toEqual({ prioritizeStreaming: false });
    // The account is untouched: the phone still holds what it held.
    expect(mocks.prioritizeStreaming).toBe(true);
  });

  // Ranking keeps only the highest-ranked service that matched, so the draw
  // never spans both at once and the label must not imply it does.
  it("says favoring is an order while ranking is on, and a set once it is off", async () => {
    renderTonight();

    await screen.findByRole("radio", { name: /^favor netflix, then max$/i });
    expect(getStreamingMode()).toHaveAccessibleName(/^favor netflix, then max$/i);

    clickStreamingMode(/^favor netflix, max$/i);

    await waitFor(() =>
      expect(getStreamingMode()).toHaveAccessibleName(/^favor netflix, max$/i)
    );
  });

  // The rail is a list of services rather than a label about them, so each one
  // has to be nameable: "drawing from this service" is meaningless attached to
  // an unnamed logo.
  it("draws the favored services as named logos in priority order", async () => {
    renderTonight();

    const rail = await screen.findByRole("list");
    const logos = within(rail).getAllByRole("img");
    expect(logos.map((logo) => logo.getAttribute("alt"))).toEqual(["Netflix", "Max"]);
    expect(logos.map((logo) => logo.getAttribute("src"))).toEqual([
      "https://image.tmdb.org/t/p/w92/pbpMk2JmcoNnQwx5JGpXngfoWtp.jpg",
      "https://image.tmdb.org/t/p/w92/jbe4gVSfRlbPTdESXhEKpornsfu.jpg",
    ]);
  });

  it("falls back to a service's name when TMDB has no logo for it", async () => {
    mocks.streamingServices = ["Netflix", "Showtime"];

    renderTonight();

    const rail = await screen.findByRole("list");
    expect(within(rail).getByText("Showtime")).toBeInTheDocument();
    expect(within(rail).getAllByRole("img")).toHaveLength(1);
  });

  // Ranking one service against itself is not a choice, so the mode that would
  // offer it is not there to pick.
  it("offers no ranking mode when there is only one service to rank", async () => {
    mocks.streamingServices = ["Netflix"];

    renderTonight();

    expect(await screen.findByRole("radio", { name: /^favor netflix$/i })).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect(screen.queryByRole("radio", { name: /then/i })).toBeNull();
  });

  it("marks the controls this television has an opinion about, and only those", async () => {
    renderTonight();

    clickStreamingMode(/ignore streaming services/i);

    const rail = await screen.findByRole("radiogroup");
    await waitFor(() =>
      expect(within(rail.parentElement).getByText("set on this TV")).toBeInTheDocument()
    );
    const theater = screen.getByRole("switch", { name: /^theater mode$/i });
    expect(within(theater).queryByText("set on this TV")).not.toBeInTheDocument();
  });

  it("puts the television's settings into the draw it runs", async () => {
    renderTonight();

    await waitFor(() => expect(mocks.fetchStreamingProviders).toHaveBeenCalled());
    mocks.fetchStreamingProviders.mockClear();

    await screen.findByRole("radio", { name: /^favor netflix, then max$/i });
    clickStreamingMode(/ignore streaming services/i);

    // Priority off means no service lookups, which is the pool changing shape
    // rather than a label changing.
    await waitFor(() =>
      expect(getStreamingMode()).toHaveAccessibleName(/ignore streaming services/i)
    );
    expect(mocks.fetchStreamingProviders).not.toHaveBeenCalled();
  });

  it("lets a phone change through for anything this television has not touched", async () => {
    const view = renderTonight();
    await screen.findByRole("radio", { name: /^favor netflix, then max$/i });
    clickStreamingMode(/ignore streaming services/i);
    await waitFor(() =>
      expect(getStreamingMode()).toHaveAccessibleName(/ignore streaming services/i)
    );

    // The phone turns both on. Only the untouched one should move.
    mocks.prioritizeStreaming = true;
    mocks.theaterModeEnabled = true;
    view.rerender(renderTonightTree());

    await waitFor(() =>
      expect(screen.getByRole("switch", { name: /theater mode/i })).toHaveAttribute(
        "aria-checked",
        "true"
      )
    );
    expect(getStreamingMode()).toHaveAccessibleName(/ignore streaming services/i);
  });

  it("hands the television back to the phone in one action", async () => {
    renderTonight();
    await screen.findByRole("radio", { name: /^favor netflix, then max$/i });
    clickStreamingMode(/ignore streaming services/i);
    fireEvent.click(await screen.findByRole("switch", { name: /^theater mode$/i }));

    fireEvent.click(await screen.findByRole("button", { name: /use my phone's settings/i }));

    await waitFor(() =>
      expect(getStreamingMode()).toHaveAccessibleName(/^favor netflix, then max$/i)
    );
    expect(screen.getByRole("switch", { name: /^theater mode$/i })).toHaveAttribute(
      "aria-checked",
      "false"
    );
    expect(window.localStorage.getItem("movie-bowl:tv:draw-settings:user-1")).toBeNull();
    expect(screen.queryByRole("button", { name: /use my phone's settings/i })).toBeNull();
  });

  it("reads back what a previous night left on this television", async () => {
    window.localStorage.setItem(
      "movie-bowl:tv:draw-settings:user-1",
      JSON.stringify({ theaterModeEnabled: true })
    );

    renderTonight();

    // Read back from this television's own store, so the name says so: the
    // divergence mark is a dot, and a dot inside a labelled button is silent.
    expect(
      await screen.findByRole("switch", { name: /^theater mode on, set on this tv$/i })
    ).toHaveAttribute("aria-checked", "true");
  });

  // The worst a refused write may cost is the setting, never the screen.
  it("still runs, and says so, when this television cannot remember settings", async () => {
    const setItem = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("QuotaExceededError");
      });

    renderTonight();
    await screen.findByRole("radio", { name: /^favor netflix, then max$/i });
    clickStreamingMode(/ignore streaming services/i);

    await waitFor(() =>
      expect(getStreamingMode()).toHaveAccessibleName(/ignore streaming services/i)
    );
    expect(await screen.findByText(/can.t remember settings/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /draw a movie/i })).toBeInTheDocument();

    setItem.mockRestore();
  });

  // Both of these were invisible without geometry, which is why they are
  // asserted with real rectangles rather than through the rendered layout.
  it("does not let a wide control swallow what sits beneath it", async () => {
    mocks.bowlData.watched = [
      { id: "draw-1", drawEventId: "draw-1", bowlMovieId: "movie-1", tmdb_id: 101,
        title: "Arrival", drawn_at: "2026-08-31T19:00:00.000Z", added_by_name: "Alex" },
    ];
    renderTonight();

    const draw = await screen.findByRole("button", { name: /draw a movie/i });
    const settings = await screen.findByRole("radio", { name: /^favor netflix, then max$/i });
    const card = await screen.findByRole("button", {
      name: /view details for arrival in watch history/i,
    });

    // The draw button spans the stage. The card sits under its right half, so
    // its centre is right of the button's centre while the card itself is not
    // beside the button at all. The panel is the only thing genuinely to the
    // right, and pressing right must reach it.
    setElementRect(draw, { left: 130, top: 820, width: 1108, height: 100 });
    setElementRect(card, { left: 986, top: 1000, width: 210, height: 300 });
    setElementRect(settings, { left: 1368, top: 90, width: 430, height: 80 });

    draw.focus();
    fireEvent.keyDown(window, { key: "ArrowRight" });

    expect(settings).toHaveFocus();
  });

  it("lets a stacked group be left horizontally, while a row still stops at its end", async () => {
    // Two cards, because a lone card is not a row and has no traversal to
    // interrupt -- escaping from it sideways is correct.
    mocks.bowlData.watched = [
      { id: "draw-1", drawEventId: "draw-1", bowlMovieId: "movie-1", tmdb_id: 101,
        title: "Arrival", drawn_at: "2026-08-31T19:00:00.000Z", added_by_name: "Alex" },
      { id: "draw-2", drawEventId: "draw-2", bowlMovieId: "movie-2", tmdb_id: 102,
        title: "Heat", drawn_at: "2026-08-30T19:00:00.000Z", added_by_name: "Alex" },
    ];
    renderTonight();

    const draw = await screen.findByRole("button", { name: /draw a movie/i });
    const settings = await screen.findByRole("radio", { name: /^favor netflix, then max$/i });
    const card = await screen.findByRole("button", {
      name: /view details for arrival in watch history/i,
    });

    const secondCard = await screen.findByRole("button", {
      name: /view details for heat in watch history/i,
    });
    setElementRect(draw, { left: 130, top: 820, width: 1108, height: 100 });
    setElementRect(settings, { left: 1368, top: 780, width: 430, height: 80 });
    setElementRect(card, { left: 130, top: 1000, width: 210, height: 300 });
    setElementRect(secondCard, { left: 350, top: 1000, width: 210, height: 300 });

    // The rail's modes are a row, but deliberately not a nav group: its left
    // end is the only way back to the draw button, so left must return to the
    // control it was entered from rather than being held at the row's edge.
    settings.focus();
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(draw).toHaveFocus();

    // The watched strip is a row that IS a group, so its last card keeps
    // holding the edge rather than escaping sideways to the rail.
    secondCard.focus();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(secondCard).toHaveFocus();
  });

  // The television indicates how the bowl picks without naming it, so the mark
  // is the only thing carrying that meaning -- and it has to carry it for
  // someone who cannot see it too.
  it("marks how the bowl picks, and names the method only to assistive tech", async () => {
    mocks.drawMethod = "rotation";

    renderTonight();

    expect(await screen.findByRole("img", { name: "Contributor rotation" })).toBeInTheDocument();
    // Naming it on screen is what the mark replaces.
    expect(screen.queryByText(/contributor rotation/i)).not.toBeInTheDocument();
  });

  it("marks a person-first bowl differently from a rotation one", async () => {
    const view = renderTonight();
    expect(
      await screen.findByRole("img", { name: "Person-first random draw" })
    ).toBeInTheDocument();

    mocks.drawMethod = "title_first";
    view.rerender(renderTonightTree());
    expect(
      await screen.findByRole("img", { name: "Title-first random draw" })
    ).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /person-first/i })).toBeNull();
  });

  // Regions are compared as rectangles, so a region nested inside another one
  // overlaps it on both axes and is a neighbour in no direction. Making the
  // rail its own region did exactly that: the stage's rectangle contained it,
  // and every horizontal move between the draw control and the rail was
  // filtered out, leaving the rail reachable only from above or below.
  it("keeps the streaming rail in the stage's band so it can be reached sideways", async () => {
    renderTonight();

    const draw = await screen.findByRole("button", { name: /draw a movie/i });
    const off = await screen.findByRole("radio", { name: /ignore streaming services/i });

    expect(off.closest("[data-tv-nav-region]")).toBe(draw.closest("[data-tv-nav-region]"));

    setElementRect(draw, { left: 300, top: 320, width: 780, height: 290 });
    setElementRect(off, { left: 1500, top: 350, width: 80, height: 56 });
    setElementRect(draw.closest("[data-tv-nav-region]"), {
      left: 80, top: 160, width: 1760, height: 700,
    });

    draw.focus();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(off).toHaveFocus();

    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(draw).toHaveFocus();
  });

  // Grouping the rail's modes as a row is the obvious thing to do and it walls
  // off the only exit: a group holds a row at its ends, and this row's left end
  // is the way back to the draw button.
  it("lets the remote back out of the streaming rail the way it came in", async () => {
    renderTonight();

    const draw = await screen.findByRole("button", { name: /draw a movie/i });
    const off = await screen.findByRole("radio", { name: /ignore streaming services/i });
    const top = await screen.findByRole("radio", { name: /^favor netflix, then max$/i });

    setElementRect(draw, { left: 130, top: 700, width: 1108, height: 260 });
    setElementRect(off, { left: 1380, top: 300, width: 120, height: 56 });
    setElementRect(top, { left: 1640, top: 300, width: 120, height: 56 });

    // Right walks the row.
    off.focus();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(top).toHaveFocus();

    // Left walks back along it, and keeps going out of it.
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(off).toHaveFocus();
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(draw).toHaveFocus();
  });

  it("will not pull a card out of the scrolled strip from outside it", async () => {
    mocks.bowlData.watched = [
      { id: "draw-1", drawEventId: "draw-1", bowlMovieId: "movie-1", tmdb_id: 101,
        title: "Arrival", drawn_at: "2026-08-31T19:00:00.000Z", added_by_name: "Alex" },
    ];
    renderTonight();

    const settings = await screen.findByRole("radio", { name: /^favor netflix, then max$/i });
    const card = await screen.findByRole("button", {
      name: /view details for arrival in watch history/i,
    });
    const strip = card.closest(".tv-recent-list");
    strip.style.overflowX = "auto";

    // The card sits scrolled off the right of its own strip. It is to the right
    // of the panel, but reaching it from there would yank a hidden card into
    // view and drop focus into a row nobody was travelling along.
    setElementRect(settings, { left: 1368, top: 780, width: 430, height: 80 });
    setElementRect(strip, { left: 130, top: 1000, width: 1670, height: 300 });
    setElementRect(card, { left: 1900, top: 1000, width: 210, height: 300 });

    settings.focus();
    fireEvent.keyDown(window, { key: "ArrowRight" });

    expect(settings).toHaveFocus();
  });

  // Regions answer what an element's own rectangle cannot: the settings column
  // is beside the stage, the watched strip is under it. Without that, a card
  // below a stage-wide button looks as "right" as the panel beside it.
  it("moves between regions by where the regions are, not where the control is", async () => {
    mocks.bowlData.watched = [
      { id: "draw-1", drawEventId: "draw-1", bowlMovieId: "movie-1", tmdb_id: 101,
        title: "Arrival", drawn_at: "2026-08-31T19:00:00.000Z", added_by_name: "Alex" },
    ];
    renderTonight();

    const draw = await screen.findByRole("button", { name: /draw a movie/i });
    const settings = await screen.findByRole("radio", { name: /^favor netflix, then max$/i });
    const card = await screen.findByRole("button", {
      name: /view details for arrival in watch history/i,
    });

    setElementRect(draw, { left: 130, top: 700, width: 1108, height: 100 });
    setElementRect(draw.closest("[data-tv-nav-region]"), { left: 85, top: 160, width: 1205, height: 700 });
    // The rail sits high, so by its own geometry the card below is the nearer
    // rightward candidate. By region it is not to the right at all.
    setElementRect(settings, { left: 1368, top: 200, width: 430, height: 80 });
    setElementRect(settings.closest("[data-tv-nav-region]"), { left: 1330, top: 160, width: 510, height: 700 });
    setElementRect(card, { left: 986, top: 900, width: 210, height: 300 });
    setElementRect(card.closest("[data-tv-nav-region]"), { left: 85, top: 880, width: 1755, height: 340 });

    draw.focus();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(settings).toHaveFocus();

    draw.focus();
    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(card).toHaveFocus();
  });

  it("shows the final ranked pool and contributors represented, including manual exclusions", async () => {
    mocks.bowlData = {
      remaining: [
        {
          id: "movie-1",
          tmdb_id: 101,
          title: "Arrival",
          added_by: "user-1",
          profiles: { email: "alex@example.com" },
          genres: ["Drama"],
          runtime: 116,
        },
        {
          id: "movie-2",
          tmdb_id: 202,
          title: "The Menu",
          added_by: "user-2",
          profiles: { email: "sam@example.com" },
          genres: ["Drama"],
          runtime: 107,
        },
        {
          id: "movie-manual",
          tmdb_id: -9,
          title: "Family VHS",
          added_by: null,
          added_by_name: "Jo",
          genres: ["Drama"],
          runtime: 95,
        },
      ],
      watched: [],
    };
    mocks.providersByTmdbId = { 101: ["Netflix"], 202: ["Max"] };

    renderTonight();

    await waitFor(() =>
      expect(getDrawReadout()).toHaveTextContent(/Drawing from 1 on Netflix/)
    );
    const readout = getDrawReadout();
    expect(readout).toHaveAttribute("data-tone", "warning");
    expect(readout).toHaveTextContent("1/3");
    expect(readout).toHaveTextContent(
      /only 1 of 3 people have a movie in the draw/i
    );
  });

  it("counts the bowl's members beside the pool, with the phone's marks", async () => {
    mocks.prioritizeStreaming = false;
    mocks.memberCount = 3;

    renderTonight();

    await waitFor(() => expect(getDrawReadout()).toHaveTextContent(/^Drawing from 1\. 3 members$/));
    // The method slip closes the line, as under the phone's bowl, and wears
    // the person badge for person-first.
    const slip = within(getDrawReadout()).getByRole("img", { name: "Person-first random draw" });
    expect(slip.querySelector("[data-person-badge]")).not.toBeNull();
  });

  describe("who's here", () => {
    const seatThree = () => {
      mocks.memberCount = 3;
      mocks.prioritizeStreaming = false;
      mocks.people = {
        members: [
          { userId: "user-1", role: "Owner", displayName: "Viewer" },
          { userId: "jordan", role: "Member", displayName: "Jordan" },
          { userId: "casey", role: "Member", displayName: "Casey" },
        ],
        names: { "user-1": "Viewer", jordan: "Jordan", casey: "Casey" },
      };
      mocks.bowlData = {
        ...mocks.bowlData,
        remaining: [
          { id: "movie-1", tmdb_id: 101, title: "Arrival", added_by: "user-1" },
          { id: "movie-2", tmdb_id: 102, title: "Moonstruck", added_by: "jordan" },
          { id: "movie-3", tmdb_id: 103, title: "Alien", added_by: "casey" },
        ],
      };
    };

    it("asks who's here in place of the old question, and draws without whoever is not", async () => {
      seatThree();
      mocks.handleDraw.mockReturnValue(new Promise(() => {}));
      renderTonight();

      fireEvent.click(screen.getByRole("button", { name: /draw a movie/i }));
      const panel = screen.getByRole("dialog", { name: "Who's here?" });
      expect(screen.queryByRole("dialog", { name: /draw a movie\?/i })).toBeNull();
      const faces = within(panel).getAllByRole("button", { name: / is here$/ });
      expect(faces).toHaveLength(3);
      faces.forEach((face) => expect(face).toHaveAttribute("aria-pressed", "true"));

      const casey = within(panel).getByRole("button", { name: "Casey is here" });
      fireEvent.click(casey);
      expect(casey).toHaveAttribute("aria-pressed", "false");

      fireEvent.click(within(panel).getByRole("button", { name: "Draw", exact: true }));
      await waitFor(() => expect(mocks.handleDraw).toHaveBeenCalledTimes(1));
      expect(mocks.handleDraw.mock.calls[0][0].awayKeys).toEqual(["user:casey"]);
      expect(screen.queryByRole("dialog", { name: "Who's here?" })).toBeNull();
    });

    it("draws for the account alone when only it is checked in, from this bowl or all of them", async () => {
      seatThree();
      forMyself.scope = "bowl";
      forMyself.setScope = vi.fn();
      forMyself.run = vi.fn(async () => ({
        movie: { id: "elsewhere-1", bowl_id: "friends", tmdb_id: 104, title: "Heat", removedCopies: [] },
        pool: [{ id: "movie-1" }, { id: "elsewhere-1" }],
      }));
      renderTonight();

      fireEvent.click(screen.getByRole("button", { name: /draw a movie/i }));
      const panel = screen.getByRole("dialog", { name: "Who's here?" });
      expect(within(panel).queryByRole("radiogroup", { name: "Draw from" })).toBeNull();
      fireEvent.click(within(panel).getByRole("button", { name: "Jordan is here" }));
      fireEvent.click(within(panel).getByRole("button", { name: "Casey is here" }));

      const tiles = within(panel).getByRole("radiogroup", { name: "Draw from" });
      expect(within(tiles).getByRole("radio", { name: "Family Night, 1 of your movies" })).toHaveAttribute("aria-checked", "true");
      fireEvent.click(within(tiles).getByRole("radio", { name: "All my bowls, 4 of your movies" }));
      expect(forMyself.setScope).toHaveBeenCalledWith("all");

      fireEvent.click(within(panel).getByRole("button", { name: "Draw for myself" }));
      await waitFor(() => expect(forMyself.run).toHaveBeenCalledTimes(1));
      expect(mocks.handleDraw).not.toHaveBeenCalled();
      expect(await screen.findByRole("heading", { name: "Heat" })).toBeInTheDocument();
    });

    it("draws from the bowl when the absences ran out while the panel was up", async () => {
      seatThree();
      forMyself.scope = "bowl";
      forMyself.run = vi.fn(async () => null);
      mocks.handleDraw.mockReturnValue(new Promise(() => {}));
      renderTonight();

      fireEvent.click(screen.getByRole("button", { name: /draw a movie/i }));
      const panel = screen.getByRole("dialog", { name: "Who's here?" });
      fireEvent.click(within(panel).getByRole("button", { name: "Jordan is here" }));
      fireEvent.click(within(panel).getByRole("button", { name: "Casey is here" }));
      const draw = within(panel).getByRole("button", { name: "Draw for myself" });

      // The clock alone, before the screen has had a chance to draw itself again.
      const later = Date.now() + AWAY_TTL_MS + 1000;
      const clock = vi.spyOn(Date, "now").mockImplementation(() => later);
      try {
        fireEvent.click(draw);
        await waitFor(() => expect(mocks.handleDraw).toHaveBeenCalledTimes(1));
      } finally {
        clock.mockRestore();
      }
      expect(mocks.handleDraw.mock.calls[0][0].awayKeys).toEqual([]);
      expect(forMyself.run).not.toHaveBeenCalled();
    });

    it("says when the account's movies could not be read, with a way to read them again", async () => {
      seatThree();
      forMyself.loadError = "Could not load your movies. Please try again.";
      forMyself.reload = vi.fn();
      try {
        renderTonight();
        fireEvent.click(screen.getByRole("button", { name: /draw a movie/i }));
        const panel = screen.getByRole("dialog", { name: "Who's here?" });
        fireEvent.click(within(panel).getByRole("button", { name: "Jordan is here" }));
        fireEvent.click(within(panel).getByRole("button", { name: "Casey is here" }));
        expect(within(panel).getByRole("alert")).toHaveTextContent("Could not load your movies.");
        fireEvent.click(within(panel).getByRole("button", { name: "Try again" }));
        expect(forMyself.reload).toHaveBeenCalledTimes(1);
      } finally {
        forMyself.loadError = "";
      }
    });

    it("says who the draw is for once someone sits it out, and Back keeps the choice", async () => {
      seatThree();
      renderTonight();

      fireEvent.click(screen.getByRole("button", { name: /draw a movie/i }));
      fireEvent.click(screen.getByRole("button", { name: "Casey is here" }));
      fireEvent.keyDown(window, { key: "Escape" });
      await waitFor(() => expect(screen.queryByRole("dialog", { name: "Who's here?" })).toBeNull());

      await waitFor(() => expect(getDrawReadout()).toHaveTextContent("2/3"));
      expect(getDrawReadout()).toHaveTextContent(/Drawing for 2 of 3 people/);
      expect(mocks.handleDraw).not.toHaveBeenCalled();
    });

    it("brings back the old question once this television stops asking, with the faces one press away", async () => {
      seatThree();
      renderTonight();

      fireEvent.click(screen.getByRole("button", { name: /draw a movie/i }));
      const skip = screen.getByRole("button", { name: /Don't ask again/ });
      fireEvent.click(skip);
      expect(skip).toHaveAttribute("aria-pressed", "true");
      fireEvent.keyDown(window, { key: "Escape" });
      await waitFor(() => expect(screen.queryByRole("dialog", { name: "Who's here?" })).toBeNull());

      fireEvent.click(screen.getByRole("button", { name: /draw a movie/i }));
      const confirm = screen.getByRole("dialog", { name: /draw a movie\?/i });
      fireEvent.click(within(confirm).getByRole("button", { name: "Who's here" }));
      expect(screen.getByRole("dialog", { name: "Who's here?" })).toBeInTheDocument();
    });

    it("opens on Draw even while the roster is still being read, and draws once it has", async () => {
      seatThree();
      // Casey was checked out earlier tonight, so this draw waits on the roster.
      writeAwayKeys("user-1", "tv:family", ["user:casey"]);
      const roster = mocks.people;
      mocks.people = { status: "loading", members: [], names: {} };
      mocks.handleDraw.mockReturnValue(new Promise(() => {}));
      const view = renderTonight();

      fireEvent.click(screen.getByRole("button", { name: /draw a movie/i }));
      const draw = within(screen.getByRole("dialog", { name: "Who's here?" }))
        .getByRole("button", { name: "Draw", exact: true });
      expect(draw).toHaveAttribute("aria-disabled", "true");
      // Still focusable, so the second OK lands here rather than on "Don't ask again".
      await waitFor(() => expect(draw).toHaveFocus());
      fireEvent.click(draw);
      expect(mocks.handleDraw).not.toHaveBeenCalled();

      mocks.people = roster;
      view.rerender(renderTonightTree());
      fireEvent.click(screen.getByRole("button", { name: "Draw", exact: true }));
      await waitFor(() => expect(mocks.handleDraw).toHaveBeenCalledTimes(1));
      expect(mocks.handleDraw.mock.calls[0][0].awayKeys).toEqual(["user:casey"]);
    });

    it("will not leave anyone out on a roster that is still being read again", async () => {
      seatThree();
      mocks.handleDraw.mockReturnValue(new Promise(() => {}));
      const view = renderTonight();

      fireEvent.click(screen.getByRole("button", { name: /draw a movie/i }));
      fireEvent.click(screen.getByRole("button", { name: "Casey is here" }));
      mocks.people = { ...mocks.people, isRefreshing: true };
      view.rerender(renderTonightTree());

      const draw = screen.getByRole("button", { name: "Draw", exact: true });
      expect(draw).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(draw);
      expect(mocks.handleDraw).not.toHaveBeenCalled();

      mocks.people = { ...mocks.people, isRefreshing: false };
      view.rerender(renderTonightTree());
      fireEvent.click(screen.getByRole("button", { name: "Draw", exact: true }));
      await waitFor(() => expect(mocks.handleDraw).toHaveBeenCalledTimes(1));
    });

    it("still draws, for everyone, when the roster cannot be read", async () => {
      seatThree();
      writeAwayKeys("user-1", "tv:family", ["user:casey"]);
      mocks.people = { status: "error", members: [], names: {} };
      mocks.handleDraw.mockReturnValue(new Promise(() => {}));
      renderTonight();

      fireEvent.click(screen.getByRole("button", { name: /draw a movie/i }));
      const panel = screen.getByRole("dialog", { name: "Who's here?" });
      expect(within(panel).getByText("Couldn't load who's in this bowl.")).toBeInTheDocument();
      fireEvent.click(within(panel).getByRole("button", { name: "Draw", exact: true }));
      await waitFor(() => expect(mocks.handleDraw).toHaveBeenCalledTimes(1));
      expect(mocks.handleDraw.mock.calls[0][0].awayKeys).toEqual([]);
    });

    it("keeps the old question for a bowl of one", async () => {
      mocks.memberCount = 1;
      renderTonight();

      fireEvent.click(screen.getByRole("button", { name: /draw a movie/i }));
      const confirm = screen.getByRole("dialog", { name: /draw a movie\?/i });
      expect(within(confirm).queryByRole("button", { name: "Who's here" })).toBeNull();
      expect(screen.queryByRole("dialog", { name: "Who's here?" })).toBeNull();
    });
  });

  it("does not calculate unused service matches when prioritizing is off", async () => {
    mocks.prioritizeStreaming = false;

    renderTonight();

    await waitFor(() => expect(getDrawReadout()).toHaveTextContent(/^Drawing from 1$/));
    expect(screen.queryByText(/favoring/i)).not.toBeInTheDocument();
    expect(mocks.fetchStreamingProviders).not.toHaveBeenCalled();
  });

  it("warns on TV when streaming priority matches nothing", async () => {
    mocks.providersByTmdbId = { 101: ["Paramount+"] };

    renderTonight();

    // Priority is on and matched nothing, so the draw quietly falls back to the
    // eligible pool. The tone is the only thing that says so.
    await waitFor(() =>
      expect(getDrawReadout()).toHaveAttribute("data-tone", "warning")
    );
    expect(getDrawReadout()).toHaveTextContent(/^Drawing from 1$/);
  });

  describe("the full-screen method reveal", () => {
    const pool = [
      { id: "alex-1", tmdb_id: -11, title: "Alex's pick", added_by_name: "Alex" },
      { id: "alex-2", tmdb_id: -12, title: "Alex's other pick", added_by_name: "Alex" },
      { id: "sam-1", tmdb_id: -13, title: "Sam's pick", added_by_name: "Sam" },
    ];

    async function startDraw({ method = "person_first", pending = false, pinned = false } = {}) {
      mocks.drawMethod = method;
      mocks.streamingServices = [];
      mocks.bowlData = { remaining: pool, watched: [] };
      const drawn = { ...pool[0], is_pinned: pinned };
      const revealPool = pool.map((movie) => movie.id === drawn.id ? drawn : movie);
      const drawReveal = getDrawReveal({
        drawMethod: method, pool: revealPool, drawn,
        turnBucketKey: getContributorBucketKey(drawn),
        rotationQueue: method === "rotation" ? [
          { bucket_key: getContributorBucketKey(pool[0]), never_drawn: true },
          { bucket_key: getContributorBucketKey(pool[2]), never_drawn: false },
        ] : null,
      });
      let resolve;
      mocks.handleDraw.mockImplementation((options) => {
        options.onPoolResolved(revealPool);
        return pending ? new Promise((done) => { resolve = done; }) : Promise.resolve({ ...drawn, drawReveal });
      });
      const view = renderTonight();
      fireEvent.click(screen.getByRole("button", { name: /draw a movie/i }));
      vi.useFakeTimers();
      fireEvent.click(screen.getByRole("button", { name: /^draw$/i }));
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      return { ...view, finish: () => resolve({ ...drawn, drawReveal }) };
    }

    const stage = () => document.querySelector(".tv-draw-reveal-stage");
    const advance = async (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

    it("sweeps the real pool while waiting and only announces the committed person when they land", async () => {
      const { finish } = await startDraw({ pending: true });
      await advance(8000);
      expect(stage()).toHaveAttribute("data-phase", "loop");
      expect(document.querySelector(".draw-reveal-card.is-chosen")).toBeNull();
      expect(screen.getByRole("status")).toHaveTextContent("Drawing tonight's movie");
      fireEvent.keyDown(window, { key: "Escape" });
      expect(stage()).not.toBeNull();

      await act(async () => { finish(); });
      await advance(1299);
      expect(stage()).toHaveAttribute("data-phase", "sweep");
      expect(screen.getByRole("status")).not.toHaveTextContent("Alex, at random");
      await advance(1);
      expect(screen.getByRole("status")).toHaveTextContent("Alex, at random");
      await advance(2599);
      expect(stage()).toHaveAttribute("data-phase", "unfold");
      expect(screen.queryByRole("heading", { name: "Alex's pick" })).toBeNull();
      await advance(1);
      expect(screen.getByRole("heading", { name: "Alex's pick" })).toBeInTheDocument();
      expect(stage()).toBeNull();
      expect(mocks.handleDraw).toHaveBeenCalledTimes(1);
    });

    it("lines rotation up from the returned queue without a random sweep", async () => {
      await startDraw({ method: "rotation" });
      await advance(1600);
      expect(stage()).toHaveAttribute("data-phase", "lineup");
      expect(stage()).toHaveTextContent("Never drawn");
      expect(stage()).toHaveTextContent("2nd in line");
      expect(document.querySelector(".draw-reveal-card.is-active")).toBeNull();
      await advance(600);
      expect(screen.getByRole("status")).toHaveTextContent("Alex's turn");
      await advance(3300);
      expect(screen.getByRole("heading", { name: "Alex's pick" })).toBeInTheDocument();
    });

    it("plucks title-first from one crowd and skips the people", async () => {
      await startDraw({ method: "title_first" });
      await advance(1000);
      expect(document.querySelectorAll(".draw-reveal-card")).toHaveLength(0);
      expect(document.querySelectorAll(".draw-reveal-slip")).toHaveLength(3);
      await advance(1900);
      expect(stage()).toHaveAttribute("data-phase", "pluck");
      expect(screen.getByRole("status")).toHaveTextContent("1 of 3 movies in the bowl");
      await advance(1749);
      expect(stage()).toHaveAttribute("data-phase", "unfold");
      await advance(1);
      expect(screen.getByRole("heading", { name: "Alex's pick" })).toBeInTheDocument();
    });

    it("lifts the favorite without a fan and still completes the unfolded slip", async () => {
      await startDraw({ pinned: true });
      await advance(3350);
      expect(stage()).toHaveAttribute("data-phase", "pinlift");
      expect(screen.getByRole("status")).toHaveTextContent("Alex's favorite");
      await advance(1749);
      expect(stage()).toHaveAttribute("data-phase", "unfold");
      await advance(1);
      expect(screen.getByRole("heading", { name: "Alex's pick" })).toBeInTheDocument();
    });

    it("uses the reduced-motion schedule and returns remote focus after the result", async () => {
      vi.stubGlobal("matchMedia", () => ({ matches: true }));
      await startDraw();
      await advance(1450);
      expect(stage()).toHaveAttribute("data-phase", "unfold");
      await advance(499);
      expect(screen.queryByRole("heading", { name: "Alex's pick" })).toBeNull();
      await advance(1);
      expect(screen.getByRole("heading", { name: "Alex's pick" })).toBeInTheDocument();
      fireEvent.keyDown(window, { key: "Escape" });
      await advance(100);
      expect(screen.getByRole("button", { name: /draw a movie/i })).toHaveFocus();
    });

    it("drops the stage after a failed draw and ignores callbacks after the TV route unmounts", async () => {
      mocks.streamingServices = [];
      mocks.handleDraw.mockResolvedValue(null);
      const view = renderTonight();
      fireEvent.click(screen.getByRole("button", { name: /draw a movie/i }));
      vi.useFakeTimers();
      fireEvent.click(screen.getByRole("button", { name: /^draw$/i }));
      await advance(1800);
      expect(stage()).toBeNull();
      expect(screen.getByRole("button", { name: /draw a movie/i })).toBeEnabled();
      view.unmount();

      const { unmount, finish } = await startDraw({ pending: true });
      unmount();
      await act(async () => { finish(); });
      await advance(5000);
      expect(stage()).toBeNull();
    });
  });

  // A logo is the service name drawn, so the name stays as the alt text: a
  // television on a poor connection ends up back at the row it had before.
  it("shows a provider's logo where TMDB has one and its name where it does not", async () => {
    mocks.streamingServices = [];
    mocks.handleDraw.mockResolvedValue({
      id: "movie-1",
      tmdb_id: 101,
      title: "Arrival",
      streamingProviders: ["Netflix", "Tubi"],
      streamingProviderLogos: { Netflix: "/netflix.jpg" },
    });
    mocks.getTmdbMovieDetails.mockResolvedValue({ title: "Arrival" });

    renderTonight();
    fireEvent.click(screen.getByRole("button", { name: /draw a movie/i }));
    fireEvent.click(screen.getByRole("button", { name: /^draw$/i }));

    // The row is named in full; a service with no logo is counted, not drawn.
    const logos = await screen.findByRole("img", { name: "Also on Netflix, Tubi" });
    expect(logos.querySelector("img")).toHaveAttribute("src", "https://image.tmdb.org/t/p/w92/netflix.jpg");
    expect(logos.querySelectorAll("img")).toHaveLength(1);
    expect(logos).toHaveTextContent("+1");
  });

  it("draws once with saved preferences and offers no immediate return path", async () => {
    mocks.handleDraw.mockResolvedValue({
      id: "movie-1",
      tmdb_id: 101,
      title: "Arrival",
      release_date: "2016-11-11",
      runtime: 116,
      genres: ["Science Fiction", "Drama"],
      overview: "A linguist works with the military to communicate with alien visitors.",
      note: "  Recommended by Tim after dinner.\nHe promised no spoilers.  ",
      streamingProviders: ["Netflix"],
    });
    mocks.getTmdbMovieDetails.mockResolvedValue({
      title: "Arrival",
      release_date: "2016-11-11",
      runtime: 116,
      genres: ["Science Fiction", "Drama"],
      overview: "A linguist works with the military to communicate with alien visitors.",
      trailer: {
        embedUrl: "https://www.youtube.com/embed/arrival",
      },
    });
    const view = renderTonight();

    expect(
      screen.getByRole("heading", { level: 1, name: "Family Night" })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /draw a movie/i }));

    expect(screen.getByRole("dialog", { name: /draw a movie\?/i })).toBeInTheDocument();

    vi.useFakeTimers();
    const revealButton = screen.getByRole("button", { name: /^draw$/i });
    act(() => {
      revealButton.click();
      revealButton.click();
    });

    expect(screen.getByText(/drawing tonight's movie/i)).toBeInTheDocument();

    mocks.bowlLoading = true;
    view.rerender(
      <MemoryRouter initialEntries={["/tv/bowl/family"]}>
        <Routes>
          <Route
            path="/tv/bowl/:bowlId"
            element={
              <TvTonightScreen userId="user-1" />
            }
          />
          <Route path="/tv/bowls" element={<div>Bowl picker route</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(
      screen.queryByText(/getting tonight's bowl ready/i)
    ).not.toBeInTheDocument();
    expect(screen.getByText(/drawing tonight's movie/i)).toBeInTheDocument();

    mocks.bowlLoading = false;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1800);
    });
    vi.useRealTimers();

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /arrival/i })).toBeInTheDocument();
    });
    expect(mocks.handleDraw).toHaveBeenCalledWith(
      expect.objectContaining({
        prioritizeByServices: true,
        prioritizeByServiceRank: true,
        userStreamingServices: ["Netflix", "Max"],
        runtimeFilter: {
          minMinutes: 80,
          maxMinutes: 180,
          includeUnknown: true,
        },
      })
    );
    expect(mocks.handleDraw).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Recommended by Tim after dinner/).closest(".tv-tonight-slip"))
      .toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /^watch on netflix$/i })
    ).toHaveAttribute(
      "href",
      "https://www.netflix.com/search?q=Arrival"
    );
    let youtubePlayerOptions;
    window.YT = {
      Player: vi.fn((_playerId, options) => {
        youtubePlayerOptions = options;
        return { destroy: vi.fn() };
      }),
      PlayerState: { ENDED: 0 },
    };

    fireEvent.click(screen.getByRole("button", { name: /^trailer$/i }));

    const trailerDialog = screen.getByRole("dialog", {
      name: /arrival trailer/i,
    });
    expect(trailerDialog).toBeInTheDocument();
    expect(screen.getByTitle(/arrival trailer/i)).toHaveAttribute(
      "src",
      expect.stringContaining("autoplay=1")
    );
    await waitFor(() => expect(window.YT.Player).toHaveBeenCalledTimes(1));

    act(() => {
      youtubePlayerOptions.events.onStateChange({ data: 0 });
    });

    expect(
      screen.queryByRole("dialog", { name: /arrival trailer/i })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /arrival/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /we're not watching this/i })
    ).not.toBeInTheDocument();
    expect(mocks.handleReaddMovie).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });

    expect(
      screen.getByRole("heading", { level: 1, name: "Family Night" })
    ).toBeInTheDocument();
    expect(screen.queryByText("Bowl picker route")).not.toBeInTheDocument();
    expect(mocks.handleReaddMovie).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByText("Bowl picker route")).toBeInTheDocument();
  });

  it("opens a watched movie as its slip, with the trailer first and Move to Bowl beside it", async () => {
    mocks.bowlData.watched[0].drawn_at = new Date(
      Date.now() - 60 * 60 * 1000
    ).toISOString();
    mocks.handleReaddMovie.mockResolvedValue({ ok: true });
    mocks.getTmdbMovieDetails.mockResolvedValue({
      title: "Arrival",
      release_date: "2016-11-11",
      runtime: 116,
      genres: ["Science Fiction", "Drama"],
      overview: "A linguist works to communicate with alien visitors.",
      trailer: { embedUrl: "https://www.youtube.com/embed/arrival" },
    });

    renderTonight();

    expect(
      screen.getByRole("heading", { name: "Watched" })
    ).toBeInTheDocument();
    const drawButton = screen.getByRole("button", { name: /draw a movie/i });
    const historyButton = screen.getByRole("button", {
      name: /view details for arrival in watch history/i,
    });
    const changeBowlButton = screen.getByRole("button", { name: /change bowl/i });

    setElementRect(drawButton, { left: 120, top: 180, width: 620, height: 90 });
    setElementRect(historyButton, { left: 140, top: 420, width: 220, height: 90 });
    setElementRect(changeBowlButton, { left: 900, top: 20, width: 160, height: 60 });

    await waitFor(() => expect(drawButton).toHaveFocus());

    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(historyButton).toHaveFocus();

    // The draw pool warms its own provider cache, so only lookups from here on
    // could belong to the detail page.
    mocks.fetchStreamingProviders.mockClear();
    mocks.fetchProviderLinks.mockClear();

    fireEvent.keyDown(window, { key: "Enter" });
    expect(screen.getByRole("heading", { name: /arrival/i })).toBeInTheDocument();
    // The drawn movie's sheet a night later: the slip, and when it was watched.
    const slip = screen.getByText("Smart science fiction for movie night.").closest("figure");
    expect(slip).toHaveTextContent("A");
    expect(screen.getByText("From Alex")).toBeInTheDocument();
    expect(document.querySelector(".tv-watched-on")).toHaveTextContent(/^Watched /);
    expect(screen.queryByText(/previously picked/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/didn.t watch it/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^close$/i })).not.toBeInTheDocument();
    // Undoing the night for everyone is never where the remote starts: the
    // trailer is, once the details bring it.
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^trailer$/i })).toHaveFocus();
    });
    expect(mocks.getTmdbMovieDetails).toHaveBeenCalledWith(101);
    // A movie in Watch History has been watched, so the page neither shows nor
    // looks up where to stream it.
    expect(document.querySelector(".tv-history-detail-page .tv-tonight-logos")).toBeNull();
    expect(screen.queryByRole("link", { name: /watch on netflix/i })).not.toBeInTheDocument();
    expect(mocks.fetchStreamingProviders).not.toHaveBeenCalled();
    expect(mocks.fetchProviderLinks).not.toHaveBeenCalled();
    expect(mocks.handleReaddMovie).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /^move to bowl$/i }));
    expect(
      screen.getByRole("dialog", { name: /put arrival back/i })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/comes off everyone.s watch history/i)
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^not yet$/i })).toHaveFocus();
    });
    expect(mocks.handleReaddMovie).not.toHaveBeenCalled();

    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: /^move to bowl$/i })
    );

    await waitFor(() => {
      expect(mocks.handleReaddMovie).toHaveBeenCalledWith("draw-1");
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });



  it("shows the same backdrop as the reveal on Watch History details", async () => {
    mocks.getTmdbMovieDetails.mockResolvedValue({
      title: "Arrival",
      backdrop_path: "/arrival-still.jpg",
    });

    renderTonight();
    fireEvent.click(
      screen.getByRole("button", {
        name: /view details for arrival in watch history/i,
      })
    );

    // The still arrives with the details fetch the page already makes.
    await waitFor(() => {
      expect(
        document.querySelector(".tv-history-detail-page .tv-reveal-backdrop img")
      ).toHaveAttribute("src", "https://image.tmdb.org/t/p/w1280/arrival-still.jpg");
    });
    expect(
      document.querySelector(".tv-history-detail-page .tv-reveal-backdrop")
    ).toHaveAttribute("aria-hidden", "true");
  });

  it("keeps Watch History details plain when TMDB has no still", async () => {
    mocks.getTmdbMovieDetails.mockResolvedValue({ title: "Arrival" });

    renderTonight();
    fireEvent.click(
      screen.getByRole("button", {
        name: /view details for arrival in watch history/i,
      })
    );

    await waitFor(() => expect(mocks.getTmdbMovieDetails).toHaveBeenCalledWith(101));
    expect(screen.getByRole("heading", { name: /arrival/i })).toBeInTheDocument();
    expect(document.querySelector(".tv-reveal-backdrop")).toBeNull();
  });

  it("withholds the return once the undo window has closed", async () => {
    mocks.bowlData.watched[0].drawn_at = new Date(
      Date.now() - 3 * 60 * 60 * 1000
    ).toISOString();

    renderTonight();
    fireEvent.click(
      screen.getByRole("button", {
        name: /view details for arrival in watch history/i,
      })
    );

    // The database refuses a late return, so there is no button to press, and
    // no paragraph explaining the missing one.
    expect(screen.getByRole("heading", { name: /arrival/i })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^move to bowl$/i })
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/two hours/i)).not.toBeInTheDocument();
    expect(mocks.handleReaddMovie).not.toHaveBeenCalled();
    // Past the window is when an owner would want to remove it, and the
    // television still does not offer that: whoever holds the remote is not
    // necessarily the owner. Removal lives on the phone and the web.
    expect(screen.queryByRole("button", { name: /remove/i })).not.toBeInTheDocument();
    expect(mocks.handleRemoveFromWatched).not.toHaveBeenCalled();
  });

  it("uses remote Back to close Watch History details and restore strip focus", async () => {
    renderTonight();

    const historyButton = screen.getByRole("button", {
      name: /view details for arrival in watch history/i,
    });
    fireEvent.click(historyButton);

    // Back is the way out, as it is from the drawn movie.
    await waitFor(() => expect(screen.getByRole("heading", { name: /arrival/i })).toBeInTheDocument());
    fireEvent.keyDown(window, { key: "Escape" });

    await waitFor(() => {
      expect(
        screen.getByRole("button", {
          name: /view details for arrival in watch history/i,
        })
      ).toHaveFocus();
    });
    expect(mocks.handleReaddMovie).not.toHaveBeenCalled();
  });

  it("treats the draw as tonight's pick without asking for acceptance", async () => {
    mocks.handleDraw.mockResolvedValue({
      id: "movie-1",
      tmdb_id: 101,
      title: "Arrival",
      release_date: "2016-11-11",
      runtime: 116,
      genres: ["Science Fiction", "Drama"],
      streamingProviders: ["Netflix"],
    });
    mocks.getTmdbMovieDetails.mockResolvedValue({
      title: "Arrival",
      release_date: "2016-11-11",
      runtime: 116,
      genres: ["Science Fiction", "Drama"],
    });

    renderTonight();
    fireEvent.click(screen.getByRole("button", { name: /draw a movie/i }));

    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: /^draw$/i }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1800);
    });
    vi.useRealTimers();

    await waitFor(() => expect(document.querySelector(".tv-reveal.is-tonight")).toBeInTheDocument());
    expect(
      screen.queryByRole("button", { name: /that's the one/i })
    ).not.toBeInTheDocument();
    expect(document.querySelector(".tv-reveal.is-tonight")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /choose another bowl/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /we're not watching this/i })
    ).not.toBeInTheDocument();
  });

  it("upgrades a focused launch link without changing services", async () => {
    let finishLookup;
    mocks.fetchProviderLinks.mockReturnValue(new Promise((resolve) => { finishLookup = resolve; }));
    mocks.handleDraw.mockResolvedValue({ id: "movie-1", tmdb_id: 101, title: "Arrival", streamingProviders: ["Netflix"] });
    mocks.getTmdbMovieDetails.mockResolvedValue({ title: "Arrival" });
    renderTonight();
    fireEvent.click(screen.getByRole("button", { name: /draw a movie/i }));
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: /^draw$/i }));
    await act(async () => { await vi.advanceTimersByTimeAsync(1800); });
    vi.useRealTimers();
    const link = await screen.findByRole("link", { name: /^watch on netflix$/i });
    expect(link).toHaveAttribute("href", "https://www.netflix.com/search?q=Arrival");
    link.focus();
    await act(async () => { finishLookup({ links: [{ service: "Netflix", type: "sub", webUrl: "https://www.netflix.com/title/123" }] }); });
    expect(screen.getByRole("link", { name: /^watch on netflix$/i })).toBe(link);
    expect(link).toHaveAttribute("href", "https://www.netflix.com/title/123");
    expect(link).toHaveFocus();
    expect(screen.getByRole("link", { name: "Watchmode" })).toBeInTheDocument();
  });

  // The logo goes where a button's icon goes, so the label -- and the name the
  // remote's screen reader announces -- is the same as before.
  it("marks the launch control with its service without renaming it", async () => {
    mocks.streamingServices = ["Netflix"];
    mocks.providersByTmdbId = { 101: ["Netflix"] };
    mocks.providerLogosByTmdbId = { 101: { Netflix: "/pbpMk2JmcoNnQwx5JGpXngfoWtp.jpg" } };
    mocks.handleDraw.mockResolvedValue({
      id: "movie-1",
      tmdb_id: 101,
      title: "Arrival",
      streamingProviders: ["Netflix"],
    });
    mocks.getTmdbMovieDetails.mockResolvedValue({ title: "Arrival" });

    renderTonight();
    fireEvent.click(screen.getByRole("button", { name: /draw a movie/i }));
    fireEvent.click(screen.getByRole("button", { name: /^draw$/i }));

    const launch = await screen.findByRole("link", { name: /^watch on netflix$/i });
    expect(launch.querySelector("img")).toHaveAttribute(
      "src",
      "https://image.tmdb.org/t/p/w92/pbpMk2JmcoNnQwx5JGpXngfoWtp.jpg"
    );
  });

  it("restores the drawn result after an external provider handoff reload", async () => {
    window.sessionStorage.setItem(
      "movie-bowl:tv:external-return",
      JSON.stringify({
        bowlId: "family",
        movie: {
          id: "movie-1",
          title: "Arrival",
          release_date: "2016-11-11",
          streamingProviders: ["Netflix"],
        },
        savedAt: Date.now(),
      })
    );

    renderTonight();

    expect(
      await screen.findByRole("heading", { name: /arrival/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /^watch on netflix$/i })
    ).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(window.sessionStorage.getItem("movie-bowl:tv:external-return")).toBeNull();
  });

  it("shows a native provider-launch failure without leaving the result", async () => {
    window.sessionStorage.setItem(
      "movie-bowl:tv:external-return",
      JSON.stringify({
        bowlId: "family",
        movie: {
          id: "movie-1",
          title: "Arrival",
          streamingProviders: ["Netflix"],
        },
        savedAt: Date.now(),
      })
    );

    renderTonight();
    await screen.findByRole("heading", { name: /arrival/i });

    act(() => {
      window.dispatchEvent(
        new CustomEvent("moviebowl:provider-launch-error", {
          detail: { message: "Netflix isn't installed on this TV." },
        })
      );
    });

    expect(screen.getByText(/netflix isn't installed/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /arrival/i })).toBeInTheDocument();
  });

  // Pressing again can only fail the same way, so the button stays to name the
  // service but cannot be pressed, and focus moves off it rather than to nowhere.
  it("disables the provider button once its launch fails and moves focus to the trailer", async () => {
    window.sessionStorage.setItem(
      "movie-bowl:tv:external-return",
      JSON.stringify({
        bowlId: "family",
        movie: {
          id: "movie-1",
          title: "Arrival",
          streamingProviders: ["Netflix"],
          trailer: { key: "arrival", embedUrl: "https://www.youtube.com/embed/arrival" },
        },
        savedAt: Date.now(),
      })
    );

    renderTonight();
    const openLink = await screen.findByRole("link", { name: /^watch on netflix$/i });
    await waitFor(() => expect(openLink).toHaveFocus());

    act(() => {
      window.dispatchEvent(
        new CustomEvent("moviebowl:provider-launch-error", {
          detail: { message: "Netflix isn't installed on this TV." },
        })
      );
    });

    expect(screen.queryByRole("link", { name: /^watch on netflix$/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^watch on netflix$/i })).toBeDisabled();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /^trailer$/i })).toHaveFocus()
    );
  });
});
