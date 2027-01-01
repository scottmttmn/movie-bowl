import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const state = {
    sessionUser: { id: "user-1", email: "owner@example.com" },
    ownedRows: [{ id: "bowl-1" }],
    memberRows: [{ bowl_id: "bowl-2" }],
    watchedRows: [],
    rpcCalls: [],
  };

  function createFilterQuery(result) {
    const query = {
      select: vi.fn(() => query),
      delete: vi.fn(() => query),
      eq: vi.fn(() => query),
      in: vi.fn(() => query),
      is: vi.fn(() => query),
      not: vi.fn(() => query),
      order: vi.fn(() => query),
      range: vi.fn(() => query),
      then(resolve, reject) {
        return Promise.resolve(result).then(resolve, reject);
      },
    };

    return query;
  }

  return {
    state,
    supabase: {
      auth: {
        getSession: vi.fn(async () => ({
          data: { session: state.sessionUser ? { user: state.sessionUser } : null },
          error: null,
        })),
      },
      from: vi.fn((table) => {
        if (table === "user_watch_events") {
          // One result per page when a test sets pages; otherwise every page
          // is the same single short one.
          if (state.watchedPages) {
            const query = createFilterQuery(null);
            query.range = vi.fn(async () => state.watchedPages.shift());
            return query;
          }
          return createFilterQuery({ data: state.watchedRows, error: null });
        }

        // No bowl copies here — the removal prompt has its own focused test file.
        if (table === "bowl_movies") {
          return createFilterQuery({ data: [], error: null });
        }

        // Anything else the page reads, such as your ratings, finds nothing.
        return createFilterQuery({ data: [], error: null });
      }),
      rpc: vi.fn(async (name, params) => {
        state.rpcCalls.push({ name, params });
        if (name === "get_my_watch_history_share_link") {
          return { data: state.shareLink || null, error: null };
        }
        if (name === "update_own_watch_event_note") {
          return { data: { id: params.p_event_id, personal_note: params.p_note }, error: null };
        }
        return { data: null, error: null };
      }),
    },
    getTmdbMovieDetails: vi.fn(async () => ({
      runtime: 130,
      trailer: { site: "YouTube", key: "trailer-1", embedUrl: "https://youtube.com/embed/trailer-1" },
    })),
    fetchStreamingProviders: vi.fn(async () => ({
      providers: [{ service: "Max" }],
      region: "US",
      fetchedAt: "2026-04-13T00:00:00.000Z",
    })),
  };
});

vi.mock("../../lib/supabase", () => ({
  supabase: mocks.supabase,
}));

vi.mock("../../lib/tmdbApi", () => ({
  getTmdbMovieDetails: mocks.getTmdbMovieDetails,
}));

vi.mock("../../lib/streamingProviders", () => ({
  fetchStreamingProviders: mocks.fetchStreamingProviders,
}));

vi.mock("../../components/AddMovieModal", () => ({
  default: ({
    movie,
    showWhereToWatch,
    detailPrimaryActionLabel,
    onDetailPrimaryAction,
    noteHeading,
    noteCollapsed,
    personalComment,
    onStep,
    position,
    onClose,
  }) => (
    <div data-testid="movie-detail-modal">
      {onStep && <div>{`${position.day.label}, ${position.day.index + 1} of ${position.day.count}`}</div>}
      {onStep && <button type="button" onClick={() => onStep(-1)}>Previous movie</button>}
      {onStep && <button type="button" onClick={() => onStep(1)}>Next movie</button>}
      <button type="button" onClick={onClose}>Close movie</button>
      <div>{movie.title}</div>
      <div>{showWhereToWatch ? "where to watch shown" : "where to watch hidden"}</div>
      <div>{movie.note || "no comment"}</div>
      <div>{`${noteHeading}${noteCollapsed ? " (folded)" : ""}`}</div>
      <div>{`your comment: ${personalComment?.note || "none"}${personalComment?.collapsed ? " (folded)" : ""}`}</div>
      {personalComment && (
        <button type="button" onClick={() => personalComment.onSave("Loved the score.")}>
          Save your comment
        </button>
      )}
      <div>{detailPrimaryActionLabel ? "actions enabled" : "read-only"}</div>
      {detailPrimaryActionLabel && (
        <button type="button" onClick={() => onDetailPrimaryAction?.(movie)}>
          {detailPrimaryActionLabel}
        </button>
      )}
    </div>
  ),
}));

vi.mock("../../components/WatchHistoryEntryModal", () => ({
  default: ({ entry, defaultWatchedOn, onSave, onDelete }) => (
    <div data-testid="watch-history-editor">
      <div>{entry ? `editing ${entry.title}` : `adding history${defaultWatchedOn ? ` on ${defaultWatchedOn}` : ""}`}</div>
      <button
        type="button"
        onClick={() =>
          onSave(
            entry || {
              id: 303,
              title: "Manual Favorite",
              watched_on: defaultWatchedOn || "2026-04-15",
              release_date: "1999-01-01",
              genres: ["Drama"],
              personal_note: "  A quiet favorite.  ",
            }
          )
        }
      >
        Save history entry
      </button>
      {entry && (
        <button type="button" onClick={() => onDelete(entry)}>
          Remove history entry
        </button>
      )}
    </div>
  ),
}));

import { MemoryRouter } from "react-router-dom";
import WatchListPage from "../WatchListPage";
import { HISTORY_PAGE_SIZE } from "../../lib/readAllRows";

// The diary, the page's list view: months, and the movies newest first.
function diary() {
  return screen.getByTestId("watch-diary");
}

function listButton(name, index = 0) {
  return within(diary()).getAllByRole("button", { name })[index];
}

// The page opens on the view last chosen on this device.
function openOnCalendar() {
  window.localStorage.setItem("movie-bowl:watch-history-view", "calendar");
}

// Share, Import and Export live behind the header's ⋯.
const MORE = /^More: share, import, export/;
async function openMore() {
  fireEvent.click(await screen.findByRole("button", { name: MORE }));
}

describe("WatchListPage", () => {
  beforeEach(() => {
    // The calendar opens on this month: April 2026, where most of the
    // history below was watched. Only the clock is fake; timers still run.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 3, 20, 12));
    window.localStorage.clear();
    mocks.state.watchedPages = null;
    mocks.state.sessionUser = { id: "user-1", email: "owner@example.com" };
    mocks.state.ownedRows = [{ id: "bowl-1" }];
    mocks.state.memberRows = [{ bowl_id: "bowl-2" }];
    mocks.state.watchedRows = [
      {
        id: "history-2",
        source_kind: "bowl_draw",
        bowl_name: "Shared Bowl",
        tmdb_id: 102,
        title: "Shared Favorite",
        poster_path: "/shared.jpg",
        release_date: "2004-12-17",
        runtime: 201,
        genres: ["Adventure"],
        overview: "A shared bowl movie",
        note: "A guest recommended this.",
        watched_on: "2026-04-10",
      },
      {
        id: "history-1",
        source_kind: "bowl_draw",
        bowl_name: "Owned Bowl",
        tmdb_id: 101,
        title: "Owned Favorite",
        poster_path: "/owned.jpg",
        release_date: "2001-12-19",
        runtime: 178,
        genres: ["Fantasy"],
        overview: "An owned bowl movie",
        note: "Save this for the holidays.",
        watched_on: "2026-04-12",
      },
      {
        id: "history-3",
        source_kind: "manual",
        bowl_name: null,
        tmdb_id: null,
        title: "Shared Favorite",
        poster_path: null,
        release_date: "1999-01-01",
        runtime: 90,
        genres: ["Drama"],
        overview: "Duplicate title in another bowl",
        note: null,
        personal_note: "My own note.",
        watched_on: "2026-04-01",
      },
    ];
    mocks.getTmdbMovieDetails.mockClear();
    mocks.fetchStreamingProviders.mockClear();
    mocks.state.rpcCalls = [];
    mocks.state.shareLink = null;
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("loads personal watch events and shows duplicates from bowls and manual entries", async () => {
    render(
    <MemoryRouter>
      <WatchListPage />
    </MemoryRouter>
  );

    await waitFor(() => {
      expect(screen.getByText("Watch History")).toBeInTheDocument();
    });

    // The list is the first view: a diary of the year, newest first, each row
    // saying where the movie came from.
    expect(screen.queryByRole("grid")).not.toBeInTheDocument();
    expect(within(diary()).getByRole("heading", { level: 2, name: "April" })).toBeInTheDocument();
    expect(within(diary()).getAllByRole("heading", { level: 3 }).map((node) => node.textContent)).toEqual([
      "Owned Favorite",
      "Shared Favorite",
      "Shared Favorite",
    ]);
    expect(within(diary()).getByRole("listitem", { name: "Owned Favorite" })).toHaveTextContent("2001 · Owned Bowl");
    expect(within(diary()).getAllByRole("listitem", { name: "Shared Favorite" })[1]).toHaveTextContent("Custom · Logged");
    expect(within(diary()).getByText("Sun")).toBeInTheDocument();
    expect(diary()).toHaveTextContent("8h");
    expect(screen.getByTestId("watched-year-line")).toHaveTextContent(/^3 watched in2026$/);
    await openMore();
    expect(screen.getByRole("menuitem", { name: /export all history csv/i })).toBeEnabled();
    expect(screen.getByRole("menuitem", { name: /export all history csv/i })).toHaveAttribute(
      "title",
      "Export all history CSV (2 exportable, 1 skipped)"
    );
  });

  it("opens on this month and pages back as far as the oldest month watched", async () => {
    openOnCalendar();
    mocks.state.watchedRows = [
      ...mocks.state.watchedRows,
      {
        id: "movie-march",
        source_kind: "bowl_draw",
        bowl_name: "Owned Bowl",
        tmdb_id: 204,
        title: "March Favorite",
        poster_path: "/march.jpg",
        release_date: "1994-09-23",
        watched_on: "2026-03-02",
      },
    ];

    render(
      <MemoryRouter>
        <WatchListPage />
      </MemoryRouter>
    );

    await screen.findByRole("button", { name: "April 2026, pick a month" });
    // The calendar opens on this month, and each watched day wears its movie.
    expect(screen.getByRole("button", { name: "Sunday, April 12: Owned Favorite" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Friday, April 10: Shared Favorite" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Wednesday, April 1: Shared Favorite" })).toBeInTheDocument();
    expect(screen.getByTestId("month-tally")).toHaveTextContent("3");
    expect(screen.getByTestId("month-tally")).toHaveTextContent("8h");
    // The calendar is the whole view; the list is the other one.
    expect(screen.queryByTestId("watch-diary")).not.toBeInTheDocument();
    // Nothing is watched in the future, and the oldest month is the last page.
    expect(screen.getByRole("button", { name: "Next month" })).toBeDisabled();
    expect(screen.queryByText("March Favorite")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));

    expect(screen.getByRole("button", { name: "March 2026, pick a month" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Monday, March 2: March Favorite" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Owned Favorite/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous month" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next month" })).toBeEnabled();
  });

  it("picks any month from the sheet, marking the months that hold a movie", async () => {
    openOnCalendar();
    mocks.state.watchedRows = [
      ...mocks.state.watchedRows,
      {
        id: "movie-2024",
        source_kind: "bowl_draw",
        bowl_name: "Owned Bowl",
        tmdb_id: 204,
        title: "Older Favorite",
        poster_path: "/older.jpg",
        release_date: "1994-09-23",
        watched_on: "2024-11-15",
      },
    ];

    render(
      <MemoryRouter>
        <WatchListPage />
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole("button", { name: "April 2026, pick a month" }));
    const picker = screen.getByRole("dialog", { name: "Pick a month" });

    // Every year from now back to the oldest, empty ones included.
    expect(within(picker).getAllByRole("region").map((year) => year.getAttribute("aria-label"))).toEqual([
      "2026",
      "2025",
      "2024",
    ]);
    expect(within(picker).getByRole("button", { name: "April 2026, 3 watched" })).toHaveAttribute("aria-current", "date");
    expect(within(picker).getByRole("button", { name: "May 2026" })).toBeDisabled();
    expect(within(picker).getByRole("button", { name: "October 2024" })).toBeDisabled();
    expect(within(picker).getByRole("button", { name: "June 2025" })).toBeEnabled();

    fireEvent.click(within(picker).getByRole("button", { name: "November 2024, 1 watched" }));

    expect(screen.queryByRole("dialog", { name: "Pick a month" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "November 2024, pick a month" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Friday, November 15: Older Favorite" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Owned Favorite/ })).not.toBeInTheDocument();
    // The year on the count line follows the calendar into 2024.
    expect(screen.getByRole("combobox", { name: "Year watched" })).toHaveValue("2024");
  });

  it("turns the month with a sideways swipe across the calendar", async () => {
    openOnCalendar();
    mocks.state.watchedRows = [
      ...mocks.state.watchedRows,
      { ...mocks.state.watchedRows[0], id: "march", title: "March Pick", watched_on: "2026-03-08" },
    ];

    render(
      <MemoryRouter>
        <WatchListPage />
      </MemoryRouter>
    );

    const grid = await screen.findByRole("grid", { name: "April 2026" });
    // Mostly downward is a scroll, not a page turn.
    fireEvent.touchStart(grid, { touches: [{ clientX: 300, clientY: 100 }] });
    fireEvent.touchEnd(grid, { changedTouches: [{ clientX: 220, clientY: 220 }] });
    expect(screen.getByRole("grid", { name: "April 2026" })).toBeInTheDocument();

    fireEvent.touchStart(grid, { touches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchEnd(grid, { changedTouches: [{ clientX: 220, clientY: 110 }] });
    expect(screen.getByRole("grid", { name: "March 2026" })).toBeInTheDocument();

    // A swipe toward a month that has not happened goes no further than now.
    const march = screen.getByRole("grid", { name: "March 2026" });
    fireEvent.touchStart(march, { touches: [{ clientX: 220, clientY: 100 }] });
    fireEvent.touchEnd(march, { changedTouches: [{ clientX: 100, clientY: 100 }] });
    const april = screen.getByRole("grid", { name: "April 2026" });
    fireEvent.touchStart(april, { touches: [{ clientX: 220, clientY: 100 }] });
    fireEvent.touchEnd(april, { changedTouches: [{ clientX: 100, clientY: 100 }] });
    expect(screen.getByRole("grid", { name: "April 2026" })).toBeInTheDocument();
  });

  it("logs a movie on the empty day tapped, and never on a day still to come", async () => {
    openOnCalendar();
    render(
      <MemoryRouter>
        <WatchListPage />
      </MemoryRouter>
    );

    await screen.findByRole("grid", { name: "April 2026" });
    // A watched day opens its movie rather than logging another.
    expect(screen.queryByRole("button", { name: /Log a movie on Sunday, April 12/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Log a movie on Monday, April 20" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Log a movie on Tuesday, April 21" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Log a movie on Tuesday, April 14" }));
    expect(screen.getByTestId("watch-history-editor")).toHaveTextContent("adding history on 2026-04-14");
    fireEvent.click(screen.getByRole("button", { name: /save history entry/i }));

    await waitFor(() => {
      expect(mocks.state.rpcCalls).toContainEqual({
        name: "create_manual_watch_event",
        params: expect.objectContaining({ p_title: "Manual Favorite", p_watched_on: "2026-04-14" }),
      });
    });

    // The header's + starts on today again.
    await waitFor(() => expect(screen.queryByTestId("watch-history-editor")).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /log a watched movie/i }));
    expect(screen.getByTestId("watch-history-editor")).not.toHaveTextContent(" on 2026");
  });

  it("shows the month a new entry went into once it is saved", async () => {
    openOnCalendar();
    mocks.state.watchedRows = [
      ...mocks.state.watchedRows,
      { ...mocks.state.watchedRows[0], id: "march", title: "March Pick", watched_on: "2026-03-08" },
    ];

    render(
      <MemoryRouter>
        <WatchListPage />
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole("button", { name: "Previous month" }));
    expect(screen.getByRole("grid", { name: "March 2026" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /log a watched movie/i }));
    fireEvent.click(screen.getByRole("button", { name: /save history entry/i }));

    expect(await screen.findByRole("grid", { name: "April 2026" })).toBeInTheDocument();
  });

  it("puts a double feature on one day and lists the month newest first", async () => {
    vi.setSystemTime(new Date(2026, 2, 20, 12));
    openOnCalendar();
    mocks.state.watchedRows = [
      {
        ...mocks.state.watchedRows[0],
        id: "march-a",
        title: "March First",
        watched_on: "2026-03-12",
        created_at: "2026-03-12T18:00:00.000Z",
      },
      {
        ...mocks.state.watchedRows[1],
        id: "march-b",
        title: "March Second",
        watched_on: "2026-03-12",
        created_at: "2026-03-12T20:00:00.000Z",
      },
      {
        ...mocks.state.watchedRows[2],
        id: "january",
        title: "January Pick",
        watched_on: "2026-01-04",
        created_at: "2026-01-04T18:00:00.000Z",
      },
    ];

    render(
    <MemoryRouter>
      <WatchListPage />
    </MemoryRouter>
  );

    await screen.findByRole("grid", { name: "March 2026" });

    expect(screen.getByRole("button", { name: "Thursday, March 12: March First, March Second" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /January Pick/ })).not.toBeInTheDocument();

    // In the list the day leads only the first movie watched on it.
    fireEvent.click(screen.getByRole("radio", { name: "List" }));
    expect(within(diary()).getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual([
      "March Second",
      "March First",
      "January Pick",
    ]);
    expect(within(diary()).getAllByText("12")).toHaveLength(1);
  });

  describe("stepping from a movie's sheet", () => {
    const openCalendarDay = async () => {
      vi.setSystemTime(new Date(2026, 2, 20, 12));
      openOnCalendar();
      mocks.state.watchedRows = [
        ["Second", "2026-03-12", 11],
        ["First", "2026-03-12", 10],
        ["Before", "2026-01-04", 10],
      ].map(([name, day, hour], index) => ({
        ...mocks.state.watchedRows[0],
        id: `event-${index}`,
        tmdb_id: 501 + index,
        title: `March ${name}`,
        watched_on: day,
        created_at: `${day}T${hour}:00:00.000Z`,
      }));
      render(
        <MemoryRouter>
          <WatchListPage />
        </MemoryRouter>
      );
      fireEvent.click(await screen.findByRole("button", { name: "Thursday, March 12: March First, March Second" }));
      return screen.findByTestId("movie-detail-modal");
    };
    const step = (name) => fireEvent.click(screen.getByRole("button", { name }));

    it("goes later through the day, and earlier past it into another month", async () => {
      const sheet = await openCalendarDay();
      expect(sheet).toHaveTextContent("March First");
      expect(sheet).toHaveTextContent("Thu, Mar 12, 1 of 2");

      step("Next movie");
      await waitFor(() => expect(sheet).toHaveTextContent("March Second"));
      expect(sheet).toHaveTextContent("Thu, Mar 12, 2 of 2");
      // The newest movie is the end.
      step("Next movie");
      expect(sheet).toHaveTextContent("March Second");

      step("Previous movie");
      await waitFor(() => expect(sheet).toHaveTextContent("March First"));
      step("Previous movie");
      await waitFor(() => expect(sheet).toHaveTextContent("March Before"));
      expect(sheet).toHaveTextContent("Sun, Jan 4, 1 of 1");

      // The calendar turned with it.
      step("Close movie");
      expect(screen.getByRole("grid", { name: "January 2026" })).toBeInTheDocument();
    });

    it("stays closed, and on its month, when a movie stepped to answers late", async () => {
      await openCalendarDay();
      let answer;
      mocks.getTmdbMovieDetails.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
      step("Previous movie");
      step("Close movie");
      await act(async () => answer({ runtime: 90 }));
      expect(screen.queryByTestId("movie-detail-modal")).not.toBeInTheDocument();
      expect(screen.getByRole("grid", { name: "March 2026" })).toBeInTheDocument();
    });

    it("steps the same way from the list", async () => {
      await openCalendarDay();
      step("Close movie");
      fireEvent.click(screen.getByRole("radio", { name: "List" }));
      fireEvent.click(within(diary()).getByText("March First"));
      const sheet = await screen.findByTestId("movie-detail-modal");
      step("Next movie");
      await waitFor(() => expect(sheet).toHaveTextContent("March Second"));
    });
  });

  it("marks the share button while a link is live and opens the link in the sheet", async () => {
    mocks.state.shareLink = { token: "live-token", include_comments: false };

    render(
      <MemoryRouter>
        <WatchListPage />
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole("button", { name: "More: share, import, export (link on)" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Share watch history (link on)" }));
    expect(screen.getByRole("textbox", { name: "Share link" })).toHaveValue(
      `${window.location.origin}/w/live-token`
    );
    expect(screen.getByRole("switch", { name: "Show my comments" })).toHaveAttribute("aria-checked", "false");
  });

  it("keeps the share sheet shut until the saved link has been read", async () => {
    let answer;
    mocks.supabase.rpc.mockImplementationOnce(
      (name) => new Promise((resolve) => { answer = () => resolve({ data: name && { token: "live-token", include_comments: true }, error: null }); })
    );

    render(
      <MemoryRouter>
        <WatchListPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: MORE }));
    expect(screen.getByRole("menuitem", { name: "Share watch history" })).toBeDisabled();
    answer();
    const ready = await screen.findByRole("menuitem", { name: "Share watch history (link on)" });
    expect(ready).toBeEnabled();
    fireEvent.click(ready);
    expect(screen.getByRole("switch", { name: "Show my comments" })).toHaveAttribute("aria-checked", "true");
  });

  it("never mistakes a failed link lookup for having no link", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.supabase.rpc.mockImplementationOnce(async () => ({ data: null, error: { message: "offline" } }));
    mocks.state.shareLink = { token: "live-token", include_comments: true };

    render(
      <MemoryRouter>
        <WatchListPage />
      </MemoryRouter>
    );

    await screen.findByText("Owned Favorite");
    await openMore();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Share watch history" }));
    expect(await screen.findByText("Could not check your link.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Make a link" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("textbox", { name: "Share link" })).toHaveValue(
      `${window.location.origin}/w/live-token`
    );
    expect(screen.getByRole("switch", { name: "Show my comments" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "More: share, import, export (link on)" })).toBeInTheDocument();
    expect(consoleError).toHaveBeenCalledWith("[watchHistoryShare] Failed to load your link", expect.anything());
    consoleError.mockRestore();
  });

  it("offers to make a link when there is none", async () => {
    render(
      <MemoryRouter>
        <WatchListPage />
      </MemoryRouter>
    );

    await screen.findByText("Owned Favorite");
    await openMore();
    fireEvent.click(screen.getByRole("menuitem", { name: "Share watch history" }));
    expect(screen.getByRole("button", { name: "Make a link" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Share link" })).toBeNull();
  });

  it("shows an empty state when no watched movies are available", async () => {
    mocks.state.watchedRows = [];

    render(
    <MemoryRouter>
      <WatchListPage />
    </MemoryRouter>
  );

    await waitFor(() => {
      expect(screen.getByText(/no watched movies yet/i)).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "Bring your history from Letterboxd or IMDb" })).toBeInTheDocument();
    await openMore();
    expect(screen.getByRole("menuitem", { name: /export all history csv/i })).toBeDisabled();
  });

  it("shows a history longer than one page in full", async () => {
    const entry = (n) => ({
      id: `watch-${n}`, source_kind: "manual", title: `Film ${n}`, tmdb_id: -n,
      watched_on: "2026-04-01", created_at: "2026-04-01T00:00:00.000Z",
    });
    mocks.state.watchedPages = [
      { data: Array.from({ length: HISTORY_PAGE_SIZE }, (_, index) => entry(index + 1)), error: null },
      { data: [entry(HISTORY_PAGE_SIZE + 1)], error: null },
    ];

    render(
      <MemoryRouter>
        <WatchListPage />
      </MemoryRouter>
    );

    expect(await screen.findByRole("button", { name: `Film ${HISTORY_PAGE_SIZE + 1}` })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Film 1" })).toBeInTheDocument();
  });

  it("reports a failed later page instead of showing part of the history as all of it", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.state.watchedPages = [
      { data: Array.from({ length: HISTORY_PAGE_SIZE }, (_, index) => ({ id: `watch-${index}`, title: `Film ${index}`, watched_on: "2025-03-01" })), error: null },
      { data: null, error: { message: "timeout" } },
    ];

    render(
      <MemoryRouter>
        <WatchListPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Failed to load your watch history.")).toBeInTheDocument();
    expect(screen.queryByText("Film 0")).not.toBeInTheDocument();
    expect(consoleError).toHaveBeenCalledWith("[WatchListPage] Failed to load watch history", expect.anything());
    consoleError.mockRestore();
  });

  it("disables Letterboxd export while the watch list is loading", () => {
    render(
    <MemoryRouter>
      <WatchListPage />
    </MemoryRouter>
  );

    fireEvent.click(screen.getByRole("button", { name: MORE }));
    expect(screen.getByRole("menuitem", { name: /export all history csv/i })).toBeDisabled();
  });

  it("downloads a Letterboxd CSV for exportable watched movies", async () => {
    const createObjectURL = vi.fn(() => "blob:letterboxd-watch-list");
    const revokeObjectURL = vi.fn();
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    let createdAnchor = null;
    const anchorClick = vi.fn();
    const originalCreateElement = document.createElement.bind(document);
    class TestBlob {
      constructor(parts, options) {
        this.parts = parts;
        this.options = options;
      }
    }

    vi.stubGlobal("Blob", TestBlob);
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: createObjectURL,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: revokeObjectURL,
    });
    vi.spyOn(document, "createElement").mockImplementation((tagName, options) => {
      const element = originalCreateElement(tagName, options);
      if (String(tagName).toLowerCase() === "a") {
        createdAnchor = element;
        element.click = anchorClick;
      }
      return element;
    });

    try {
      render(
    <MemoryRouter>
      <WatchListPage />
    </MemoryRouter>
  );

      await screen.findByText("Owned Favorite");
      await openMore();
      await waitFor(() => {
        expect(screen.getByRole("menuitem", { name: /export all history csv/i })).toBeEnabled();
      });

      fireEvent.click(screen.getByRole("menuitem", { name: /export all history csv/i }));

      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(anchorClick).toHaveBeenCalledTimes(1);
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:letterboxd-watch-list");
      expect(createdAnchor.download).toMatch(/^movie-bowl-letterboxd-watched-\d{4}-\d{2}-\d{2}\.csv$/);
      expect(screen.getByRole("status")).toHaveTextContent(
        "Exported 2 movies. 1 custom title was skipped"
      );

      const blob = createObjectURL.mock.calls[0][0];
      expect(blob.options).toEqual({ type: "text/csv;charset=utf-8" });
      expect(blob.parts).toEqual([
        [
          "tmdbID,Title,Year,WatchedDate",
          "101,Owned Favorite,2001,2026-04-12",
          "102,Shared Favorite,2004,2026-04-10",
        ].join("\n"),
      ]);
    } finally {
      if (originalCreateObjectURL) {
        Object.defineProperty(URL, "createObjectURL", {
          configurable: true,
          value: originalCreateObjectURL,
        });
      } else {
        delete URL.createObjectURL;
      }

      if (originalRevokeObjectURL) {
        Object.defineProperty(URL, "revokeObjectURL", {
          configurable: true,
          value: originalRevokeObjectURL,
        });
      } else {
        delete URL.revokeObjectURL;
      }
    }
  });

  it("opens an enriched detail modal and can start editing a TMDB watch event", async () => {
    render(
    <MemoryRouter>
      <WatchListPage />
    </MemoryRouter>
  );

    await waitFor(() => {
      expect(screen.getByText("Owned Favorite")).toBeInTheDocument();
    });

    fireEvent.click(listButton("Owned Favorite"));

    await waitFor(() => {
      expect(screen.getByTestId("movie-detail-modal")).toBeInTheDocument();
    });

    expect(mocks.getTmdbMovieDetails).toHaveBeenCalledWith(101);
    // Watch history is a list of titles already seen, so it never looks up
    // where to watch them.
    expect(mocks.fetchStreamingProviders).not.toHaveBeenCalled();
    expect(screen.getByText("where to watch hidden")).toBeInTheDocument();
    expect(screen.getByText("Save this for the holidays.")).toBeInTheDocument();
    expect(screen.getByText("actions enabled")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /edit history/i }));
    expect(screen.getByTestId("watch-history-editor")).toHaveTextContent("editing Owned Favorite");
  });

  it("keeps manual entries distinct from bowl entries and skips TMDB enrichment for custom titles", async () => {
    render(
    <MemoryRouter>
      <WatchListPage />
    </MemoryRouter>
  );

    await waitFor(() => {
      expect(within(diary()).getAllByRole("heading", { level: 3, name: "Shared Favorite" })).toHaveLength(2);
    });

    fireEvent.click(listButton("Shared Favorite", 1));

    await waitFor(() => {
      expect(screen.getByTestId("movie-detail-modal")).toBeInTheDocument();
    });

    expect(mocks.getTmdbMovieDetails).not.toHaveBeenCalledWith(null);
  });

  it("creates a manual watch event without requiring a bowl", async () => {
    render(
    <MemoryRouter>
      <WatchListPage />
    </MemoryRouter>
  );

    await screen.findByText("Owned Favorite");
    fireEvent.click(screen.getByRole("button", { name: /log a watched movie/i }));

    expect(screen.getByTestId("watch-history-editor")).toHaveTextContent("adding history");
    fireEvent.click(screen.getByRole("button", { name: /save history entry/i }));

    await waitFor(() => {
      expect(mocks.state.rpcCalls).toContainEqual({
        name: "create_manual_watch_event",
        params: expect.objectContaining({
          p_title: "Manual Favorite",
          p_watched_on: "2026-04-15",
          p_tmdb_id: 303,
          p_note: "A quiet favorite.",
        }),
      });
    });
  });

  it("updates and removes only the selected personal history event", async () => {
    render(
    <MemoryRouter>
      <WatchListPage />
    </MemoryRouter>
  );

    await screen.findByText("Owned Favorite");
    fireEvent.click(listButton("Owned Favorite"));
    await screen.findByTestId("movie-detail-modal");
    fireEvent.click(screen.getByRole("button", { name: /edit history/i }));
    fireEvent.click(screen.getByRole("button", { name: /save history entry/i }));

    await waitFor(() => {
      expect(mocks.state.rpcCalls).toContainEqual({
        name: "update_user_watch_event",
        params: expect.objectContaining({
          p_event_id: "history-1",
          p_title: "Owned Favorite",
          p_watched_on: "2026-04-12",
          p_note: null,
          p_set_personal_note: true,
        }),
      });
    });

    fireEvent.click(listButton("Owned Favorite"));
    await screen.findByTestId("movie-detail-modal");
    fireEvent.click(screen.getByRole("button", { name: /edit history/i }));
    fireEvent.click(screen.getByRole("button", { name: /remove history entry/i }));

    await waitFor(() => {
      expect(mocks.state.rpcCalls).toContainEqual({
        name: "delete_user_watch_event",
        params: { p_event_id: "history-1" },
      });
    });
  });

  it("saves your comment on a manual entry through the history editor", async () => {
    render(
    <MemoryRouter>
      <WatchListPage />
    </MemoryRouter>
  );

    await waitFor(() => {
      expect(within(diary()).getAllByRole("heading", { level: 3, name: "Shared Favorite" })).toHaveLength(2);
    });
    fireEvent.click(listButton("Shared Favorite", 1));
    await screen.findByTestId("movie-detail-modal");
    fireEvent.click(screen.getByRole("button", { name: /edit history/i }));
    fireEvent.click(screen.getByRole("button", { name: /save history entry/i }));

    await waitFor(() => {
      expect(mocks.state.rpcCalls).toContainEqual({
        name: "update_user_watch_event",
        params: expect.objectContaining({
          p_event_id: "history-3",
          p_note: "My own note.",
          p_set_personal_note: true,
        }),
      });
    });
  });

  it("leads a drawn entry with your comment and folds away why it was in the bowl", async () => {
    render(
      <MemoryRouter>
        <WatchListPage />
      </MemoryRouter>
    );

    await screen.findByText("Owned Favorite");
    fireEvent.click(listButton("Owned Favorite"));
    const detail = await screen.findByTestId("movie-detail-modal");

    expect(detail).toHaveTextContent("Why it was in the bowl (folded)");
    expect(detail).toHaveTextContent("your comment: none");
    expect(detail).not.toHaveTextContent("your comment: none (folded)");

    fireEvent.click(screen.getByRole("button", { name: /save your comment/i }));

    await waitFor(() => {
      expect(mocks.state.rpcCalls).toContainEqual({
        name: "update_own_watch_event_note",
        params: { p_event_id: "history-1", p_note: "Loved the score." },
      });
    });
    expect(await screen.findByText("your comment: Loved the score.")).toBeInTheDocument();
    expect(mocks.state.rpcCalls.some(({ name }) => name === "update_user_watch_event")).toBe(false);
  });

  // A search is for a film, not a year: it looks across every year the list
  // would otherwise show one at a time, and says which year each month is.
  it("searches the whole history once it is long, across years", async () => {
    vi.setSystemTime(new Date(2026, 10, 20, 12));
    const titles = ["Alien", "Fargo", "Jaws", "Heat", "Brazil", "Zodiac", "Rushmore", "Aliens", "Alien"];
    const dates = ["2026-11-14", "2026-11-08", "2026-10-25", "2026-10-18", "2026-09-27", "2026-09-20", "2026-08-16", "2025-12-26", "2025-10-31"];
    mocks.state.watchedRows = titles.map((title, index) => ({
      id: `long-${index}`,
      source_kind: "manual",
      bowl_name: null,
      tmdb_id: null,
      title,
      poster_path: null,
      release_date: "1990-01-01",
      genres: [],
      watched_on: dates[index],
    }));

    render(
      <MemoryRouter>
        <WatchListPage />
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole("button", { name: "Search watch history" }));
    const field = screen.getByRole("searchbox", { name: "Search watch history" });
    expect(field).toHaveFocus();

    fireEvent.change(field, { target: { value: "alien" } });
    expect(screen.queryByRole("grid")).not.toBeInTheDocument();
    expect(screen.getByText("November 2026")).toBeInTheDocument();
    expect(screen.getByText("December 2025")).toBeInTheDocument();
    expect(screen.getByText("October 2025")).toBeInTheDocument();
    expect(screen.queryByText("Fargo")).not.toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 3, name: /^Aliens?$/ })).toHaveLength(3);

    fireEvent.change(field, { target: { value: "no such film" } });
    expect(screen.getByRole("img", { name: "No matches" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Close search" }));
    expect(within(diary()).getByRole("heading", { level: 2, name: "November" })).toBeInTheDocument();
    expect(listButton("Fargo")).toBeInTheDocument();
    expect(screen.queryByText("December 2025")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Aliens" })).not.toBeInTheDocument();
  });

  it("switches between the list and the calendar and remembers the choice", async () => {
    const { unmount } = render(
      <MemoryRouter>
        <WatchListPage />
      </MemoryRouter>
    );

    await screen.findByTestId("watch-diary");
    expect(screen.getByRole("radio", { name: "List" })).toHaveAttribute("aria-checked", "true");
    // A phone has room for one button: the view it goes to.
    expect(screen.getByRole("button", { name: "Calendar view" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "Calendar" }));
    expect(screen.getByRole("grid", { name: "April 2026" })).toBeInTheDocument();
    expect(screen.queryByTestId("watch-diary")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "List view" })).toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter>
        <WatchListPage />
      </MemoryRouter>
    );
    expect(await screen.findByRole("grid", { name: "April 2026" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "List view" }));
    expect(screen.getByTestId("watch-diary")).toBeInTheDocument();
    expect(window.localStorage.getItem("movie-bowl:watch-history-view")).toBe("list");
  });

  it("shows one year at a time, and the calendar turns to the year picked", async () => {
    mocks.state.watchedRows = [
      ...mocks.state.watchedRows,
      { ...mocks.state.watchedRows[0], id: "late-2025", title: "Late 2025", watched_on: "2025-11-20" },
      { ...mocks.state.watchedRows[0], id: "early-2025", title: "Early 2025", watched_on: "2025-02-03" },
    ];

    render(
      <MemoryRouter>
        <WatchListPage />
      </MemoryRouter>
    );

    await screen.findByTestId("watch-diary");
    const year = screen.getByRole("combobox", { name: "Year watched" });
    expect(year).toHaveValue("2026");
    expect(screen.getByTestId("watched-year-line")).toHaveTextContent(/^3 watched in2026.*·5 all time$/);
    expect(screen.queryByText("Late 2025")).not.toBeInTheDocument();

    fireEvent.change(year, { target: { value: "2025" } });
    expect(within(diary()).getAllByRole("heading", { level: 3 }).map((node) => node.textContent)).toEqual([
      "Late 2025",
      "Early 2025",
    ]);
    expect(screen.queryByText("Owned Favorite")).not.toBeInTheDocument();

    // The calendar opens on the last month of that year something was watched.
    fireEvent.click(screen.getByRole("radio", { name: "Calendar" }));
    expect(screen.getByRole("grid", { name: "November 2025" })).toBeInTheDocument();
  });

  it("keeps the magnifier off a short history", async () => {
    render(
      <MemoryRouter>
        <WatchListPage />
      </MemoryRouter>
    );

    await screen.findByText("Owned Favorite");
    expect(screen.queryByRole("button", { name: "Search watch history" })).not.toBeInTheDocument();
  });
});
