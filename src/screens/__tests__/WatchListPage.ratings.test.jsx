import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Thumbs on Watch History: a row shows only a rating given, the movie's sheet
// is where one is given, a failed save puts the rating back, and a failed read
// leaves the thumbs out rather than show a rated movie as unrated.
const mocks = vi.hoisted(() => {
  const state = {
    watchedRows: [],
    ratingRows: [],
    ratingsError: null,
    rateError: null,
    rateFailsFor: null,
    rpcCalls: [],
  };

  function query(result) {
    const q = {
      select: vi.fn(() => q),
      eq: vi.fn(() => q),
      order: vi.fn(() => q),
      range: vi.fn(() => q),
      in: vi.fn(() => q),
      is: vi.fn(() => q),
      then(resolve, reject) {
        return Promise.resolve(result()).then(resolve, reject);
      },
    };
    return q;
  }

  return {
    state,
    supabase: {
      auth: {
        getSession: vi.fn(async () => ({ data: { session: { user: { id: "user-1" } } }, error: null })),
      },
      from: vi.fn((table) => {
        if (table === "user_watch_events") return query(() => ({ data: state.watchedRows, error: null }));
        if (table === "user_movie_ratings") {
          return query(() => ({ data: state.ratingsError ? null : state.ratingRows, error: state.ratingsError }));
        }
        return query(() => ({ data: [], error: null }));
      }),
      rpc: vi.fn(async (name, params) => {
        state.rpcCalls.push({ name, params });
        if (name === "set_my_movie_rating") {
          if (state.rateError) return { data: null, error: state.rateError };
          if (state.rateFailsFor === params.p_watch_event_id) {
            await new Promise((resolve) => setTimeout(resolve, 300));
            return { data: null, error: { message: "network" } };
          }
          return { data: { rating: params.p_rating }, error: null };
        }
        return { data: null, error: null };
      }),
    },
  };
});

vi.mock("../../lib/supabase", () => ({ supabase: mocks.supabase }));
vi.mock("../../lib/tmdbApi", () => ({ getTmdbMovieDetails: vi.fn(async () => null) }));

import WatchListPage from "../WatchListPage";

function renderPage() {
  return render(
    <MemoryRouter>
      <WatchListPage />
    </MemoryRouter>
  );
}

async function openSheet(title, index = 0) {
  const rows = await screen.findAllByRole("button", { name: title });
  fireEvent.click(rows[index]);
  return screen.findByRole("group", { name: `Your rating for ${title}` });
}

describe("WatchListPage thumbs", () => {
  beforeEach(() => {
    // The list opens on this year. Only the clock is fake.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 20, 12));
    mocks.state.watchedRows = [
      { id: "entry-1", source_kind: "manual", tmdb_id: 655, title: "Paris, Texas", release_date: "1984-05-19", watched_on: "2026-11-08", created_at: "2026-11-08T22:00:00Z" },
      { id: "entry-2", source_kind: "manual", tmdb_id: 655, title: "Paris, Texas", release_date: "1984-05-19", watched_on: "2026-11-03", created_at: "2026-11-03T22:00:00Z" },
      { id: "entry-3", source_kind: "manual", tmdb_id: -4, title: "Something with Adam Sandler", watched_on: "2026-11-01", created_at: "2026-11-01T22:00:00Z" },
    ];
    mocks.state.ratingRows = [{ tmdb_id: 655, watch_event_id: null, rating: 1 }];
    mocks.state.ratingsError = null;
    mocks.state.rateError = null;
    mocks.state.rateFailsFor = null;
    mocks.state.rpcCalls = [];
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("marks every viewing of a rated movie, and leaves an unrated one bare", async () => {
    renderPage();

    expect(await screen.findAllByRole("img", { name: "You rated it: Like" })).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Something with Adam Sandler" })).toBeInTheDocument();
    // No empty thumbs on a row: nothing to tap there that is not the movie.
    expect(screen.queryByRole("group", { name: /Your rating for/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Like" })).not.toBeInTheDocument();
  });

  it("rates from the movie's sheet, and every viewing follows", async () => {
    renderPage();

    const sheet = await openSheet("Paris, Texas");
    expect(within(sheet).getByRole("button", { name: "Like" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(sheet).getByRole("button", { name: "Love" }));

    await waitFor(() => {
      expect(mocks.state.rpcCalls).toContainEqual({
        name: "set_my_movie_rating",
        params: { p_watch_event_id: "entry-1", p_rating: 2 },
      });
    });
    expect(within(sheet).getByRole("button", { name: "Love" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByRole("img", { name: "You rated it: Love" })).toHaveLength(2);
  });

  it("rates a custom title on its own entry, and its row gains the mark", async () => {
    renderPage();

    const sheet = await openSheet("Something with Adam Sandler");
    fireEvent.click(within(sheet).getByRole("button", { name: "Strong dislike" }));

    await waitFor(() => {
      expect(mocks.state.rpcCalls).toContainEqual({
        name: "set_my_movie_rating",
        params: { p_watch_event_id: "entry-3", p_rating: -2 },
      });
    });
    expect(screen.getByRole("img", { name: "You rated it: Strong dislike" })).toBeInTheDocument();
  });

  it("puts the rating back and says so when a save fails", async () => {
    mocks.state.rateError = { message: "network" };
    vi.spyOn(console, "error").mockImplementation(() => {});
    renderPage();

    const sheet = await openSheet("Paris, Texas");
    fireEvent.click(within(sheet).getByRole("button", { name: "Love" }));

    expect(await screen.findByText("Could not save your rating. Please try again.")).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "Like" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByRole("img", { name: "You rated it: Like" })).toHaveLength(2);
  });

  it("puts back only the movie whose save failed", async () => {
    mocks.state.rateFailsFor = "entry-1";
    vi.spyOn(console, "error").mockImplementation(() => {});
    renderPage();

    const first = await openSheet("Paris, Texas");
    fireEvent.click(within(first).getByRole("button", { name: "Love" }));
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("group", { name: /Your rating for/ })).not.toBeInTheDocument());
    const custom = await openSheet("Something with Adam Sandler");
    fireEvent.click(within(custom).getByRole("button", { name: "Like", exact: true }));

    expect(await screen.findByText("Could not save your rating. Please try again.")).toBeInTheDocument();
    expect(screen.getAllByRole("img", { name: "You rated it: Like" })).toHaveLength(3);
  });

  it("leaves the thumbs out when your ratings cannot be read", async () => {
    mocks.state.ratingsError = { message: "network" };
    vi.spyOn(console, "error").mockImplementation(() => {});
    renderPage();

    expect(await screen.findAllByRole("button", { name: "Paris, Texas" })).toHaveLength(2);
    expect(screen.queryByRole("img", { name: /You rated it/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Paris, Texas" })[0]);
    await screen.findByRole("button", { name: "Edit history" });
    expect(screen.queryByRole("group", { name: /Your rating for/ })).not.toBeInTheDocument();
  });
});
