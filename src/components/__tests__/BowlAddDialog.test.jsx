import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, useNavigate } from "react-router-dom";

const mocks = vi.hoisted(() => ({ add: vi.fn(), updateNote: vi.fn(), remove: vi.fn(), refresh: vi.fn() }));
const bowls = [{ id: "a", name: "Friday Night" }, { id: "b", name: "Family Movies" }];
vi.mock("../../hooks/useUserBowls", () => ({ default: () => ({ userId: "user", bowls, defaultBowlId: "a", refresh: mocks.refresh }) }));
vi.mock("../../hooks/useUserStreamingServices", () => ({ default: () => ({ streamingServices: [] }) }));
vi.mock("../../lib/addBowlMovie", () => ({ bowlMovieService: { add: mocks.add }, addResult: (ok, code, message) => ({ ok, code, message }), getSubmissionKey: ({ accountId, bowlId, movie }) => `${accountId}:${bowlId}:${Number(movie?.tmdb_id ?? movie?.id) > 0 ? Number(movie?.tmdb_id ?? movie?.id) : String(movie?.title || "").trim().toLowerCase()}`, isUnsettledAddCode: (code) => ["outcome_unknown", "add_not_committed"].includes(code) }));
vi.mock("../../lib/bowlMovieActions", () => ({ bowlMovieActions: { updateNote: mocks.updateNote, remove: mocks.remove } }));
vi.mock("../../lib/tmdbApi", () => ({ searchTmdbPeople: vi.fn(async () => ({ people: [] })), suggestTmdbQuery: vi.fn(async () => null), searchTmdbMovies: vi.fn(async () => ({ results: [] })), getTmdbMovieDetails: vi.fn() }));
vi.mock("../../lib/streamingProviders", () => ({ fetchStreamingProviders: vi.fn() }));
vi.mock("../../lib/searchMarkSources", () => ({ fetchSearchMarkSources: vi.fn(async () => ({ slips: [], watchEvents: [] })) }));

import useBowlAdd, { BowlAddProvider } from "../../hooks/useBowlAdd";
import { getTmdbMovieDetails, searchTmdbMovies } from "../../lib/tmdbApi";
import { fetchStreamingProviders } from "../../lib/streamingProviders";
import BowlAddDialog from "../BowlAddDialog";

function Harness() {
  const add = useBowlAdd();
  const navigate = useNavigate();
  return <><div className="app-shell"><button onClick={add.openGlobalAdd}>Open add</button>
    <button data-testid="navigate-away" onClick={() => navigate("/activate-tv")}>Navigate away</button></div>
    {(add.open || add.actionsPending) && <BowlAddDialog key={add.id} />}</>;
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.refresh.mockResolvedValue({ bowls, defaultBowlId: "a" });
  mocks.add.mockImplementation(async (op) => ({ ok: true, movie: { ...op.movie, id: op.submissionId, note: null } }));
  mocks.updateNote.mockImplementation(async (op) => ({ ok: true, movie: { id: op.movieId, note: op.note.trim() || null } }));
  mocks.remove.mockResolvedValue({ ok: true });
});
afterEach(cleanup);
async function open() {
  render(<MemoryRouter><BowlAddProvider><Harness /></BowlAddProvider></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: "Open add" }));
  await screen.findByPlaceholderText("Movie, actor or director");
}
async function addMovie(title) {
  fireEvent.change(screen.getByPlaceholderText("Movie, actor or director"), { target: { value: title } });
  fireEvent.click(await screen.findByRole("button", { name: `Add "${title}"`, exact: true }));
  await waitFor(() => expect(screen.getAllByRole("status").some((node) =>
    node.textContent.includes(`Added ${title} to`))).toBe(true));
  await waitFor(() => expect(screen.getByPlaceholderText("Movie, actor or director")).toHaveValue(""));
}
async function openSession() {
  fireEvent.click(screen.getByRole("button", { name: /Added this session/ }));
  return screen.findByRole("list", { name: "Movies added this session" });
}

describe("add dialog session list", () => {
  it("says so when an add claimed a starter pack title, since the bowl's count does not move", async () => {
    const message = "Added Halloween — it was in the Carpenter: The '70s pack, now it's yours.";
    mocks.add.mockImplementationOnce(async (op) => ({ ok: true, code: "claimed_from_pack", message,
      movie: { ...op.movie, id: "slip", note: null } }));
    await open();
    fireEvent.change(screen.getByPlaceholderText("Movie, actor or director"), { target: { value: "Halloween" } });
    fireEvent.click(await screen.findByRole("button", { name: 'Add "Halloween"', exact: true }));
    await waitFor(() => expect(screen.getAllByRole("status").some((node) => node.textContent === message)).toBe(true));
  });

  it("locks the document without showing a redundant visible title", async () => {
    await open();
    expect(document.documentElement.style.overflow).toBe("hidden");
    expect(document.documentElement.style.overscrollBehavior).toBe("none");
    expect(document.body.style).toMatchObject({
      overflow: "hidden",
      overscrollBehavior: "none",
      position: "fixed",
      top: "0px",
      left: "0px",
      right: "0px",
      width: "100%",
    });
    expect(document.querySelector(".app-shell").inert).toBe(true);
    expect(screen.getByRole("heading", { name: "Add a movie" })).toHaveClass("sr-only");
    expect(screen.getByText("Add to", { exact: true })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Close add movie" }));
    await waitFor(() => expect(document.body.style.position).toBe(""));
    expect(document.documentElement.style.overflow).toBe("");
    expect(document.querySelector(".app-shell").inert).not.toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Open add" }));
    await screen.findByPlaceholderText("Movie, actor or director");
    fireEvent.click(screen.getByTestId("navigate-away"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Add a movie" })).not.toBeInTheDocument());
    expect(document.body.style.position).toBe("");
    expect(document.querySelector(".app-shell").inert).not.toBe(true);
  });

  it("keeps additions behind a compact session control until requested", async () => {
    await open(); await addMovie("First movie");
    expect(screen.queryByRole("list", { name: "Movies added this session" })).not.toBeInTheDocument();
    const sessionButton = screen.getByRole("button", { name: /Added this session/ });
    expect(sessionButton).toHaveTextContent("1");
    await openSession();
    const backButton = screen.getByRole("button", { name: "Back to search", exact: true });
    expect(backButton).toHaveAttribute("aria-pressed", "true");
    expect(backButton).toHaveTextContent(/^Back to search$/);
    expect(screen.getByRole("button", { name: "Add comment for First movie" })).toBeVisible();
    fireEvent.focus(screen.getByPlaceholderText("Movie, actor or director"));
    expect(screen.queryByRole("list", { name: "Movies added this session" })).not.toBeInTheDocument();
  });

  it("adds first, then saves, retries, edits, and clears a comment on that specific movie", async () => {
    await open();
    expect(screen.queryByRole("button", { name: /Comment \(optional\)/ })).not.toBeInTheDocument();
    await addMovie("First movie");
    await openSession();
    expect(mocks.add.mock.calls[0][0].movie.note).toBeUndefined();
    expect(screen.queryByRole("textbox", { name: /Comment for/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add comment for First movie" }));
    const input = screen.getByRole("textbox", { name: "Comment for First movie" });
    expect(input).toHaveFocus(); expect(input).toHaveAttribute("maxlength", "500");
    fireEvent.change(input, { target: { value: "  Recommended at dinner  " } });
    mocks.updateNote.mockResolvedValueOnce({ ok: false, code: "update_failed", message: "Please retry this save" });
    fireEvent.click(screen.getByRole("button", { name: "Save comment", exact: true }));
    await screen.findByText("Please retry this save");
    expect(input).toHaveValue("  Recommended at dinner  ");
    fireEvent.click(screen.getByRole("button", { name: "Save comment", exact: true }));
    await screen.findByText("Recommended at dinner");
    expect(screen.getByRole("button", { name: "Edit comment for First movie" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Edit comment for First movie" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Comment for First movie" }), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save comment", exact: true }));
    await screen.findByRole("button", { name: "Add comment for First movie" });
    expect(screen.queryByText("Recommended at dinner")).not.toBeInTheDocument();
  });

  it("keeps each row attached to its bowl and requires confirmation before removal", async () => {
    await open(); await addMovie("First movie");
    fireEvent.click(screen.getByRole("button", { name: /Choose bowl/ }));
    fireEvent.click(screen.getByRole("button", { name: "Family Movies", exact: true }));
    await addMovie("Second movie");
    const list = await openSession();
    const rows = within(list).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Second movie"); expect(rows[0]).toHaveTextContent("Family Movies");
    expect(rows[1]).toHaveTextContent("First movie"); expect(rows[1]).toHaveTextContent("Friday Night");
    fireEvent.click(within(rows[1]).getByRole("button", { name: "Remove First movie from Friday Night" }));
    expect(mocks.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel", exact: true }));
    expect(mocks.remove).not.toHaveBeenCalled();
    fireEvent.click(within(rows[1]).getByRole("button", { name: "Remove First movie from Friday Night" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove from bowl", exact: true }));
    await waitFor(() => expect(screen.queryByRole("list", { name: "Movies added this session" })).not.toBeInTheDocument());
    expect(screen.getByPlaceholderText("Movie, actor or director")).toHaveFocus();
    const updatedList = await openSession();
    expect(within(updatedList).getAllByRole("listitem")).toHaveLength(1);
    expect(mocks.remove).toHaveBeenCalledWith(expect.objectContaining({ bowlId: "a", accountId: "user" }));
    fireEvent.click(screen.getByRole("button", { name: "Close add movie" }));
    fireEvent.click(screen.getByRole("button", { name: "Open add" }));
    await screen.findByPlaceholderText("Movie, actor or director");
    expect(screen.queryByRole("list", { name: "Movies added this session" })).not.toBeInTheDocument();
  });

  it("cancels the inline editor with Escape before closing the dialog", async () => {
    await open(); await addMovie("First movie");
    await openSession();
    fireEvent.click(screen.getByRole("button", { name: "Add comment for First movie" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Comment for First movie" }), { target: { value: "Discard me" } });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("dialog", { name: "Add a movie" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Add comment for First movie" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Add comment for First movie" }));
    expect(screen.getByRole("textbox", { name: "Comment for First movie" })).toHaveValue("");
    expect(mocks.updateNote).not.toHaveBeenCalled();
  });

  it("keeps a pending save across dismissal and shows stale-movie errors without discarding the draft", async () => {
    await open(); await addMovie("First movie");
    await openSession();
    fireEvent.click(screen.getByRole("button", { name: "Add comment for First movie" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Comment for First movie" }), { target: { value: "Keep me" } });
    let finish;
    mocks.updateNote.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    fireEvent.click(screen.getByRole("button", { name: "Save comment", exact: true }));
    await waitFor(() => expect(finish).toBeTypeOf("function"));
    fireEvent.click(screen.getByRole("button", { name: "Close add movie" }));
    fireEvent.click(screen.getByRole("button", { name: "Open add" }));
    expect(screen.getByRole("textbox", { name: "Comment for First movie" })).toHaveValue("Keep me");
    await act(async () => { finish({ ok: false, code: "movie_unavailable", message: "Movie was drawn" }); });
    expect(screen.getByRole("alert")).toHaveTextContent("Movie was drawn");
    expect(screen.getByRole("textbox", { name: "Comment for First movie" })).toHaveValue("Keep me");
    expect(screen.getByRole("button", { name: "Save comment", exact: true })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Remove First movie from Friday Night" })).toBeDisabled();
  });

  describe("adding several from one search", () => {
    const results = [
      { id: 7, title: "Aliens", release_date: "1986-07-18" },
      { id: 8, title: "Alien", release_date: "1979-05-25" },
    ];
    beforeEach(() => {
      searchTmdbMovies.mockResolvedValue({ results, total_pages: 1, total_results: 2 });
      getTmdbMovieDetails.mockImplementation(async (id) => ({ ...results.find((movie) => movie.id === Number(id)), runtime: 110, genres: [] }));
      fetchStreamingProviders.mockResolvedValue({ providers: [], status: "ready" });
      mocks.add.mockImplementation(async (op) => ({ ok: true,
        movie: { ...op.movie, id: op.submissionId, tmdb_id: op.movie.tmdb_id ?? op.movie.id, note: null } }));
    });
    afterEach(() => searchTmdbMovies.mockResolvedValue({ results: [] }));

    async function search() {
      fireEvent.change(screen.getByPlaceholderText("Movie, actor or director"), { target: { value: "alien" } });
      return screen.findByRole("button", { name: "Add Aliens", exact: true });
    }

    it("keeps the results, marks the row and counts it in the bowl", async () => {
      await open();
      fireEvent.click(await search());
      await screen.findByRole("button", { name: "Undo adding Aliens" });
      const field = screen.getByPlaceholderText("Movie, actor or director");
      expect(field).toHaveValue("alien");
      expect(screen.getByRole("button", { name: "Add Alien", exact: true })).toBeEnabled();
      expect(screen.getByRole("button", { name: "Added this session 1" })).toBeVisible();
      // The sentence is for screen readers; the row and the bowl show it.
      expect(screen.getAllByRole("status").find((node) => node.textContent.includes("Added Aliens to Friday Night"))).toHaveClass("sr-only");
      // Not a tap, so the field takes focus with the last query selected.
      await waitFor(() => expect(field).toHaveFocus());
      expect([field.selectionStart, field.selectionEnd]).toEqual([0, 5]);

      fireEvent.click(screen.getByRole("button", { name: "Add Alien", exact: true }));
      expect(await screen.findByRole("button", { name: "Added this session 2" })).toBeVisible();
      expect(mocks.add).toHaveBeenCalledTimes(2);
    });

    it("leaves the field alone after a tap, so the keyboard stays down", async () => {
      await open();
      const add = await search();
      screen.getByPlaceholderText("Movie, actor or director").blur();
      // jsdom has no PointerEvent, so the touch is a plain event that says so.
      const touch = new Event("pointerdown", { bubbles: true });
      Object.defineProperty(touch, "pointerType", { value: "touch" });
      fireEvent(add, touch);
      fireEvent.click(add);
      await screen.findByRole("button", { name: "Undo adding Aliens" });
      await act(async () => {});
      expect(screen.getByPlaceholderText("Movie, actor or director")).not.toHaveFocus();
    });

    it("takes a movie back out from its row", async () => {
      await open();
      fireEvent.click(await search());
      fireEvent.click(await screen.findByRole("button", { name: "Undo adding Aliens" }));
      expect(await screen.findByRole("button", { name: "Add Aliens", exact: true })).toBeEnabled();
      expect(mocks.remove).toHaveBeenCalledWith(expect.objectContaining({ bowlId: "a", movieId: expect.any(String) }));
      expect(screen.queryByRole("button", { name: /Added this session/ })).not.toBeInTheDocument();
    });

    it("says so when taking it back out fails, and keeps the mark", async () => {
      mocks.remove.mockResolvedValueOnce({ ok: false, code: "remove_failed", message: "Could not remove that movie." });
      await open();
      fireEvent.click(await search());
      fireEvent.click(await screen.findByRole("button", { name: "Undo adding Aliens" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Could not remove that movie.");
      expect(screen.getByRole("button", { name: "Undo adding Aliens" })).toBeInTheDocument();
    });

    it("opens what was added from the bowl, and comes back to the same results", async () => {
      await open();
      fireEvent.click(await search());
      fireEvent.click(await screen.findByRole("button", { name: "Added this session 1" }));
      const list = await screen.findByRole("list", { name: "Movies added this session" });
      expect(within(list).getByText("Aliens")).toBeVisible();
      expect(screen.getByRole("button", { name: "Added this session 1" })).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(screen.getByRole("button", { name: "Back to search", exact: true }));
      expect(await screen.findByRole("button", { name: "Add Alien", exact: true })).toBeVisible();
    });
  });
});

