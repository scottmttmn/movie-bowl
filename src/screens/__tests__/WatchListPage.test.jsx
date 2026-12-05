import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  }) => (
    <div data-testid="movie-detail-modal">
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
  default: ({ entry, onSave, onDelete }) => (
    <div data-testid="watch-history-editor">
      <div>{entry ? `editing ${entry.title}` : "adding history"}</div>
      <button
        type="button"
        onClick={() =>
          onSave(
            entry || {
              id: 303,
              title: "Manual Favorite",
              watched_on: "2026-05-01",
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

describe("WatchListPage", () => {
  beforeEach(() => {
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

    expect(screen.getByRole("heading", { level: 2, name: "April" })).toBeInTheDocument();
    const headings = screen.getAllByRole("heading", { level: 3 });
    expect(headings.map((node) => node.textContent)).toEqual([
      "Owned Favorite",
      "Shared Favorite",
      "Shared Favorite",
    ]);

    expect(screen.getAllByText("Shared Favorite")).toHaveLength(2);
    expect(screen.getByText("From Shared Bowl")).toBeInTheDocument();
    expect(screen.getByText("From Owned Bowl")).toBeInTheDocument();
    expect(screen.getByText("Added manually")).toBeInTheDocument();
    // One year has nothing to pick, and "all time" would only repeat the count.
    expect(screen.getByTestId("watched-year-line")).toHaveTextContent(/^3 watched in2026$/);
    expect(screen.queryByLabelText(/year watched/i)).not.toBeInTheDocument();
    expect(screen.getAllByText(/Watched on /i)).toHaveLength(3);
    expect(screen.getByRole("button", { name: /export all history csv/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /export all history csv/i })).toHaveAttribute(
      "title",
      "Export all history CSV (2 exportable, 1 skipped)"
    );
  });

  it("defaults to the latest watched year and offers only years with history", async () => {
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

    const yearSelect = await screen.findByLabelText(/year watched/i);
    expect(yearSelect).toHaveValue("2026");
    expect(screen.getByTestId("watched-year-line")).toHaveTextContent(/^3 watched in2026.*·4 all time$/);
    expect(screen.getByRole("option", { name: "2026" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "2024" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "2025" })).not.toBeInTheDocument();
    expect(screen.queryByText("Older Favorite")).not.toBeInTheDocument();

    fireEvent.change(yearSelect, { target: { value: "2024" } });

    expect(yearSelect).toHaveValue("2024");
    expect(screen.getByTestId("watched-year-line")).toHaveTextContent(/^1 watched in2024.*·4 all time$/);
    expect(screen.getByText("Older Favorite")).toBeInTheDocument();
    expect(screen.queryByText("Owned Favorite")).not.toBeInTheDocument();
  });

  it("groups the selected year by month and watched date in newest-first order", async () => {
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

    await screen.findByText("March First");

    expect(
      screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)
    ).toEqual(["March", "January"]);
    expect(screen.getAllByLabelText(/March 12/i)).toHaveLength(1);
    expect(
      screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)
    ).toEqual(["March Second", "March First", "January Pick"]);
  });

  it("marks the share button while a link is live and opens the link in the sheet", async () => {
    mocks.state.shareLink = { token: "live-token", include_comments: false };

    render(
      <MemoryRouter>
        <WatchListPage />
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole("button", { name: "Share watch history (link on)" }));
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

    const button = screen.getByRole("button", { name: "Share watch history" });
    expect(button).toBeDisabled();
    answer();
    const ready = await screen.findByRole("button", { name: "Share watch history (link on)" });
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
    fireEvent.click(await screen.findByRole("button", { name: "Share watch history" }));
    expect(await screen.findByText("Could not check your link.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Make a link" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("textbox", { name: "Share link" })).toHaveValue(
      `${window.location.origin}/w/live-token`
    );
    expect(screen.getByRole("switch", { name: "Show my comments" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "Share watch history (link on)" })).toBeInTheDocument();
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
    fireEvent.click(screen.getByRole("button", { name: "Share watch history" }));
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
    expect(screen.getByRole("button", { name: /export all history csv/i })).toBeDisabled();
  });

  it("shows a history longer than one page in full", async () => {
    const entry = (n) => ({
      id: `watch-${n}`, source_kind: "manual", title: `Film ${n}`, tmdb_id: -n,
      watched_on: "2025-03-01", created_at: "2025-03-01T00:00:00.000Z",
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

    expect(await screen.findByText(`Film ${HISTORY_PAGE_SIZE + 1}`)).toBeInTheDocument();
    expect(screen.getByText("Film 1")).toBeInTheDocument();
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

    expect(screen.getByRole("button", { name: /export all history csv/i })).toBeDisabled();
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

      await waitFor(() => {
        expect(screen.getByRole("button", { name: /export all history csv/i })).toBeEnabled();
      });

      fireEvent.click(screen.getByRole("button", { name: /export all history csv/i }));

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

    fireEvent.click(screen.getByRole("button", { name: /owned favorite/i }));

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
      expect(screen.getAllByText("Shared Favorite")).toHaveLength(2);
    });

    const duplicateButtons = screen.getAllByRole("button", { name: /shared favorite/i });
    fireEvent.click(duplicateButtons[1]);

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
          p_watched_on: "2026-05-01",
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
    fireEvent.click(screen.getByRole("button", { name: /owned favorite/i }));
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

    fireEvent.click(screen.getByRole("button", { name: /owned favorite/i }));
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
      expect(screen.getAllByText("Shared Favorite")).toHaveLength(2);
    });
    fireEvent.click(screen.getAllByRole("button", { name: /shared favorite/i })[1]);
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
    fireEvent.click(screen.getByRole("button", { name: /owned favorite/i }));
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

  // A search is for a film, not a year: it looks across every year the
  // picker would otherwise hide, and the months say which year they are.
  it("searches the whole history once it is long, across years", async () => {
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
    expect(screen.queryByRole("combobox", { name: "Year watched" })).not.toBeInTheDocument();

    fireEvent.change(field, { target: { value: "alien" } });
    expect(screen.getByText("November 2026")).toBeInTheDocument();
    expect(screen.getByText("December 2025")).toBeInTheDocument();
    expect(screen.getByText("October 2025")).toBeInTheDocument();
    expect(screen.queryByText("Fargo")).not.toBeInTheDocument();
    expect(screen.getAllByText(/^Aliens?$/)).toHaveLength(3);

    fireEvent.change(field, { target: { value: "no such film" } });
    expect(screen.getByRole("img", { name: "No matches" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Close search" }));
    expect(screen.getByRole("combobox", { name: "Year watched" })).toHaveValue("2026");
    expect(screen.getByText("Fargo")).toBeInTheDocument();
    expect(screen.queryByText("December 2025")).not.toBeInTheDocument();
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
