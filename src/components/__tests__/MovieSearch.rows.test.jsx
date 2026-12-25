import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MovieSearch from "../MovieSearch";

const mocks = vi.hoisted(() => ({
  searchTmdbMovies: vi.fn(),
  getTmdbMovieDetails: vi.fn(),
  fetchStreamingProviders: vi.fn(),
  owned: { ids: new Set(), version: 0, listeners: new Set() },
}));

vi.mock("../../lib/ownedMovies", () => ({
  isMovieOwned: (id) => mocks.owned.ids.has(Number(id)),
  loadOwnedMovies: async () => {},
  getOwnedMoviesVersion: () => mocks.owned.version,
  subscribeOwnedMovies: (listener) => {
    mocks.owned.listeners.add(listener);
    return () => mocks.owned.listeners.delete(listener);
  },
  setMovieOwned: async () => ({ ok: true }),
  getCopyPlace: () => null,
  setCopyPlace: async () => ({ ok: true }),
}));

function setOwned(ids) {
  mocks.owned.ids = new Set(ids);
  mocks.owned.version += 1;
  mocks.owned.listeners.forEach((listener) => listener());
}

vi.mock("../../lib/tmdbApi", () => ({
  searchTmdbPeople: vi.fn(async () => ({ people: [] })), suggestTmdbQuery: vi.fn(async () => null),
  searchTmdbMovies: mocks.searchTmdbMovies,
  getTmdbMovieDetails: mocks.getTmdbMovieDetails,
}));

vi.mock("../../lib/streamingProviders", () => ({
  fetchStreamingProviders: mocks.fetchStreamingProviders,
}));

const providerResult = (providers, status = "ready") => ({
  providers,
  providerLogos: {},
  availability: {},
  status,
  region: "US",
  fetchedAt: null,
});

async function search(term, results, { userStreamingServices = [], onAddMovie = vi.fn() } = {}) {
  mocks.searchTmdbMovies.mockResolvedValue({ page: 1, totalPages: 1, totalResults: results.length, results });
  render(<MovieSearch onAddMovie={onAddMovie} userStreamingServices={userStreamingServices} />);
  fireEvent.change(screen.getByPlaceholderText("Movie, actor or director"), { target: { value: term } });
  await screen.findByRole("button", { name: `Details for ${results[0].title}` });
  return { onAddMovie };
}

describe("MovieSearch result rows", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.owned.ids = new Set();
    mocks.fetchStreamingProviders.mockResolvedValue(providerResult([]));
    mocks.getTmdbMovieDetails.mockResolvedValue({ runtime: 100, genres: [], overview: "", trailer: null });
  });

  afterEach(() => cleanup());

  it("lays results out as a grid of rows with two actions, not listbox options", async () => {
    await search("Cast", [
      { id: 1, title: "Cast Away", release_date: "2000-12-22" },
      { id: 2, title: "The Cast", release_date: "2012-01-01" },
    ]);

    const grid = screen.getByRole("grid", { name: "Search results" });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("option")).not.toBeInTheDocument();

    const rows = within(grid).getAllByRole("row");
    expect(rows).toHaveLength(2);
    const firstRowButtons = within(rows[0]).getAllByRole("button");
    expect(firstRowButtons.map((button) => button.getAttribute("aria-label"))).toEqual([
      "Details for Cast Away",
      "Add Cast Away",
    ]);
    expect(screen.getByRole("combobox")).toHaveAttribute("aria-controls", "movie-search-listbox");
  });

  it("opens details from the row and adds only from the +", async () => {
    const { onAddMovie } = await search("Cast", [{ id: 1, title: "Cast Away", release_date: "2000-12-22" }]);

    fireEvent.click(screen.getByRole("button", { name: "Details for Cast Away" }));
    expect(await screen.findByRole("button", { name: "Add Movie", exact: true })).toBeInTheDocument();
    expect(onAddMovie).not.toHaveBeenCalled();
  });

  it("puts the on-screen keyboard away when the results are dragged", async () => {
    await search("Cast", [{ id: 1, title: "Cast Away", release_date: "2000-12-22" }]);
    const field = screen.getByRole("combobox");
    field.focus();
    expect(field).toHaveFocus();

    // A mouse moving over the rows leaves the field alone.
    fireEvent.mouseMove(screen.getByRole("grid", { name: "Search results" }));
    expect(field).toHaveFocus();

    fireEvent.touchMove(screen.getByRole("grid", { name: "Search results" }));
    expect(field).not.toHaveFocus();
  });

  it("still adds the highlighted row on Enter", async () => {
    const { onAddMovie } = await search("Cast", [
      { id: 1, title: "Cast Away", release_date: "2000-12-22" },
      { id: 2, title: "The Cast", release_date: "2012-01-01" },
    ]);
    const field = screen.getByRole("combobox");

    fireEvent.keyDown(field, { key: "ArrowDown" });
    expect(field).toHaveAttribute("aria-activedescendant", "movie-option-2");
    fireEvent.keyDown(field, { key: "Enter" });

    await waitFor(() => expect(onAddMovie).toHaveBeenCalledTimes(1));
    expect(onAddMovie.mock.calls[0][0]).toEqual(expect.objectContaining({ title: "The Cast" }));
  });

  it("keeps one highlight between the pointer and the arrow keys", async () => {
    await search("Cast", [
      { id: 1, title: "Cast Away", release_date: "2000-12-22" },
      { id: 2, title: "The Cast", release_date: "2012-01-01" },
      { id: 3, title: "Cast a Deadly Spell", release_date: "1991-09-07" },
    ]);
    const field = screen.getByRole("combobox");
    const rows = within(screen.getByRole("grid")).getAllByRole("row");
    const selected = () => rows.filter((row) => row.getAttribute("aria-selected") === "true").map((row) => row.id);

    fireEvent.mouseMove(rows[2]);
    expect(selected()).toEqual(["movie-option-3"]);
    expect(field).toHaveAttribute("aria-activedescendant", "movie-option-3");

    // The keys carry on from where the pointer left the highlight.
    fireEvent.keyDown(field, { key: "ArrowUp" });
    expect(selected()).toEqual(["movie-option-2"]);
  });

  it("scrolls the highlighted row into view as the arrow keys move it", async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    await search("Cast", [
      { id: 1, title: "Cast Away", release_date: "2000-12-22" },
      { id: 2, title: "The Cast", release_date: "2012-01-01" },
    ]);
    // Results landing do not move the page on their own.
    expect(scrollIntoView).not.toHaveBeenCalled();

    fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
    expect(scrollIntoView.mock.contexts[0]).toHaveAttribute("id", "movie-option-2");
    delete Element.prototype.scrollIntoView;
  });

  it("names the service a title is on, leading with the viewer's own", async () => {
    mocks.fetchStreamingProviders.mockResolvedValue(providerResult(["Netflix", "Max", "Hulu"]));
    await search("Cast", [{ id: 1, title: "Cast Away", release_date: "2000-12-22" }], {
      userStreamingServices: ["Netflix"],
    });

    expect(await screen.findByText("On Netflix · +2 more")).toBeInTheDocument();
  });

  it("says a movie you have in words, ahead of the services that carry it", async () => {
    mocks.owned.ids = new Set([1]);
    mocks.fetchStreamingProviders.mockResolvedValue(providerResult(["I have it", "Netflix", "Hulu"]));
    await search("Cast", [{ id: 1, title: "Cast Away", release_date: "2000-12-22" }], {
      userStreamingServices: ["Netflix", "I have it"],
    });

    expect(await screen.findByText("You have it · On Netflix · +1 more")).toBeInTheDocument();
  });

  it("follows a mark made or taken off after the results loaded", async () => {
    mocks.fetchStreamingProviders.mockResolvedValue(providerResult(["Hulu"]));
    await search("Cast", [{ id: 1, title: "Cast Away", release_date: "2000-12-22" }], {
      userStreamingServices: ["Netflix", "I have it"],
    });
    expect(await screen.findByText("Hulu")).toBeInTheDocument();

    act(() => setOwned([1]));
    expect(await screen.findByText("You have it · +1 more")).toBeInTheDocument();

    act(() => setOwned([]));
    expect(await screen.findByText("Hulu")).toBeInTheDocument();
  });

  it("lists other services quietly when none are the viewer's", async () => {
    mocks.fetchStreamingProviders.mockResolvedValue(providerResult(["Hulu", "Peacock"]));
    await search("Cast", [{ id: 1, title: "Cast Away", release_date: "2000-12-22" }], {
      userStreamingServices: ["Netflix"],
    });

    expect(await screen.findByText("Hulu, Peacock")).toBeInTheDocument();
    expect(screen.queryByText(/^on /i)).not.toBeInTheDocument();
  });

  it("says a checked title streams nowhere only when the check succeeded", async () => {
    await search("Cast", [{ id: 1, title: "Cast Away", release_date: "2000-12-22" }]);

    expect(await screen.findByText("Not on free or included US services")).toBeInTheDocument();
  });

  it("shows a placeholder, not a sentence, while availability is being checked", async () => {
    mocks.fetchStreamingProviders.mockReturnValue(new Promise(() => {}));
    await search("Cast", [{ id: 1, title: "Cast Away", release_date: "2000-12-22" }]);

    expect(await screen.findByText("Checking availability")).toHaveClass("sr-only");
    expect(screen.queryByText(/not on free or included/i)).not.toBeInTheDocument();
  });
});
