import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { strToU8, zipSync } from "fflate";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ImportHistorySheet from "../ImportHistorySheet";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  search: vi.fn(),
  findImdb: vi.fn(),
  details: vi.fn(),
  sendFeedback: vi.fn(),
}));

vi.mock("../../lib/supabase", () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock("../../lib/feedback", () => ({ sendFeedback: mocks.sendFeedback }));
vi.mock("../../lib/tmdbApi", () => ({
  searchTmdbMovies: mocks.search,
  findTmdbMovieByImdbId: mocks.findImdb,
  getTmdbMovieDetails: mocks.details,
}));

const MOVIES = {
  "Past Lives": [{ id: 666277, title: "Past Lives", release_date: "2023-06-02", poster_path: "/pl.jpg" }],
  Solaris: [
    { id: 593, title: "Solaris", release_date: "1972-03-20", poster_path: "/s72.jpg", popularity: 9 },
    { id: 2103, title: "Solaris", release_date: "2002-11-27", poster_path: "/s02.jpg", popularity: 20 },
  ],
  Heat: [{ id: 949, title: "Heat", release_date: "1995-12-15", poster_path: "/heat.jpg" }],
  "Wenders: Wings": [{ id: 144, title: "Wings of Desire", release_date: "1987-10-29", poster_path: "/wings.jpg" }],
};

function file(name, text, type = "text/csv") {
  return new File([text], name, { type });
}

function choose(picked) {
  fireEvent.change(screen.getByLabelText("Watch history file"), { target: { files: [picked] } });
}

function renderSheet(props = {}) {
  const onImported = vi.fn();
  const onClose = vi.fn();
  render(<ImportHistorySheet history={[]} onClose={onClose} onImported={onImported} {...props} />);
  return { onImported, onClose };
}

describe("ImportHistorySheet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.search.mockImplementation(async (title) => ({ results: MOVIES[title] || [] }));
    mocks.details.mockImplementation(async (id) => {
      const movie = Object.values(MOVIES).flat().find((entry) => entry.id === Number(id));
      return movie ? { ...movie, runtime: 120, genres: [{ id: 18, name: "Drama" }] } : null;
    });
    mocks.findImdb.mockResolvedValue(null);
    mocks.rpc.mockImplementation(async (name, args) => (
      name === "import_my_watch_events" ? { data: { imported: args.p_entries.length, skipped: 0 }, error: null } : { data: null, error: null }
    ));
    mocks.sendFeedback.mockResolvedValue({ ok: true });
  });

  it("reads a Letterboxd zip, shows what it found, and adds only what is new", async () => {
    const zip = zipSync({
      "diary.csv": strToU8("Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n2026-12-19,Past Lives,2023,u,5,,,2026-12-18\n2026-12-01,Heat,1995,u,2,,,2026-11-30\n"),
      "watched.csv": strToU8("Date,Name,Year,Letterboxd URI\n2024-01-06,Solaris,,u\n"),
      "watchlist.csv": strToU8("Date,Name,Year,Letterboxd URI\n2024-02-01,Ran,1985,u\n"),
    });
    const { onImported } = renderSheet({ history: [{ tmdb_id: 949, title: "Heat", watched_on: "2026-11-30" }] });

    choose(new File([zip], "letterboxd-scott-2026-12-20-14-00-utc.zip", { type: "application/zip" }));

    expect(await screen.findByRole("button", { name: "Add 2 to Watch History" })).toBeInTheDocument();
    expect(screen.getByText("Letterboxd")).toBeInTheDocument();
    expect(screen.getByText("already here").previousSibling).toHaveTextContent("1");
    // Solaris has no year in the file, so it is the one to check, with the
    // other Solaris a tap away.
    const check = screen.getByRole("list", { name: "Check these" });
    expect(within(check).getByText("Solaris")).toBeInTheDocument();
    fireEvent.click(within(check).getByRole("button", { name: "or 1972" }));
    // A watchlist is never read as watched.
    expect(mocks.search).not.toHaveBeenCalledWith("Ran");

    fireEvent.click(screen.getByRole("button", { name: "Add 2 to Watch History" }));

    await waitFor(() => expect(onImported).toHaveBeenCalled());
    const [, args] = mocks.rpc.mock.calls.find(([name]) => name === "import_my_watch_events");
    expect(args.p_entries).toEqual([
      expect.objectContaining({ title: "Past Lives", tmdb_id: 666277, watched_on: "2026-12-18", rating: 2, runtime: 120, genres: ["Drama"] }),
      expect.objectContaining({ title: "Solaris", tmdb_id: 593, watched_on: "2024-01-06" }),
    ]);
    expect(onImported).toHaveBeenCalledWith(expect.objectContaining({ batchId: args.p_batch_id, imported: 2, source: "Letterboxd" }));
  });

  it("leaves ratings behind when asked", async () => {
    renderSheet();
    choose(file("ratings.csv", "Title,Year,Date,Rating\nPast Lives,2023,2026-12-18,4.5\n"));

    fireEvent.click(await screen.findByRole("switch", { name: "Bring ratings" }));
    fireEvent.click(screen.getByRole("button", { name: "Add 1 to Watch History" }));

    await waitFor(() => expect(mocks.rpc).toHaveBeenCalled());
    expect(mocks.rpc.mock.calls[0][1].p_entries[0].rating).toBeNull();
  });

  it("matches IMDb by its id and leaves its shows out", async () => {
    mocks.findImdb.mockImplementation(async (id) => (id === "tt0113277" ? MOVIES.Heat[0] : null));
    renderSheet();
    choose(file(
      "ratings.csv",
      "Const,Your Rating,Date Rated,Title,URL,Title Type,IMDb Rating,Year\n"
        + "tt0113277,9,2025-05-04,Heat,https://www.imdb.com/title/tt0113277/,Movie,8.3,1995\n"
        + "tt0903747,10,2025-05-05,Breaking Bad,https://www.imdb.com/title/tt0903747/,TV Series,9.5,2008\n"
    ));

    expect(await screen.findByRole("button", { name: "Add 1 to Watch History" })).toBeInTheDocument();
    expect(screen.getByText("IMDb")).toBeInTheDocument();
    expect(screen.getByText("1 shows left out")).toBeInTheDocument();
    expect(mocks.search).not.toHaveBeenCalled();
  });

  it("asks which column is the movie when no column reads as a title", async () => {
    renderSheet();
    choose(file("mine.csv", "Thing,Seen\nHeat,2025-01-01\n"));

    expect(await screen.findByText("Which column is the movie?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Thing/ }));

    expect(await screen.findByRole("button", { name: "Add 1 to Watch History" })).toBeInTheDocument();
  });

  it("keeps a title TMDB does not know as a custom one, or skips it", async () => {
    renderSheet();
    choose(file("mine.csv", "Title,Date\nWim Wenders shorts,2025-01-01\nHeat,2025-01-02\n"));

    const custom = await screen.findByRole("button", { name: "Keep as custom" });
    expect(custom).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Add 2 to Watch History" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.getByRole("button", { name: "Add 1 to Watch History" })).toBeInTheDocument();
  });

  it("offers a loose guess for a title TMDB does not know, without choosing it", async () => {
    renderSheet();
    choose(file("mine.csv", "Title,Date\nWenders: Wings,2025-01-01\n"));

    expect(await screen.findByRole("button", { name: "Keep as custom" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "or Wings of Desire 1987" }));
    await waitFor(() => expect(mocks.details).toHaveBeenCalledWith(144));
    fireEvent.click(await screen.findByRole("button", { name: "Add 1 to Watch History" }));

    await waitFor(() => expect(mocks.rpc).toHaveBeenCalled());
    expect(mocks.rpc.mock.calls[0][1].p_entries[0]).toMatchObject({ tmdb_id: 144, title: "Wings of Desire", runtime: 120, genres: ["Drama"] });
  });

  it("never adds a movie whose lookup failed, and looks it up again on request", async () => {
    mocks.search.mockRejectedValueOnce(new Error("offline"));
    renderSheet();
    choose(file("mine.csv", "Title,Date\nHeat,2025-01-02\n"));

    expect(await screen.findByText("Couldn't look up 1.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nothing new to add" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Add 1 to Watch History" })).toBeInTheDocument();
  });

  it("sends a report of an unreadable zip with no movie in it", async () => {
    renderSheet();
    const zip = zipSync({ "profile.csv": strToU8("Username,Email\nscott,secret@example.com\n") });
    choose(new File([zip], "export.zip", { type: "application/zip" }));

    expect(await screen.findByText("Couldn't read that file.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Send report" }));

    await waitFor(() => expect(mocks.sendFeedback).toHaveBeenCalled());
    const sent = JSON.stringify(mocks.sendFeedback.mock.calls[0][0]);
    expect(sent).toContain("Username | Email");
    expect(sent).not.toContain("secret@example.com");
    expect(await screen.findByText("Sent. Thank you.")).toBeInTheDocument();
  });

  it("refuses a watchlist", async () => {
    renderSheet();
    choose(file("WATCHLIST.csv", "Const,Created,Title\ntt1,2025-01-01,Heat\n"));
    expect(await screen.findByText("That's a watchlist. Choose the file of what you watched.")).toBeInTheDocument();
  });

  it("keeps the review open with the error when nothing saved", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "timeout" } });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { onImported } = renderSheet();
    choose(file("mine.csv", "Title,Date\nHeat,2025-01-02\n"));

    fireEvent.click(await screen.findByRole("button", { name: "Add 1 to Watch History" }));

    expect(await screen.findByText("Could not save them all. Try again to add the rest.")).toBeInTheDocument();
    expect(onImported).not.toHaveBeenCalled();
    console.error.mockRestore();
  });
});
