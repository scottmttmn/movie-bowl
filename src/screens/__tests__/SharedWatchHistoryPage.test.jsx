import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ fetchShared: vi.fn() }));

vi.mock("../../lib/watchHistoryShare", () => ({
  fetchSharedWatchHistory: mocks.fetchShared,
}));

import SharedWatchHistoryPage from "../SharedWatchHistoryPage";

function renderPage(token = "tok") {
  return render(
    <MemoryRouter initialEntries={[`/w/${token}`]}>
      <Routes>
        <Route path="/w/:token" element={<SharedWatchHistoryPage />} />
      </Routes>
    </MemoryRouter>
  );
}

const ENTRIES = [
  { title: "Paris, Texas", release_date: "1984-05-19", watched_on: "2026-11-08", personal_note: "The phone booth scene.", poster_path: null, rating: 2 },
  { title: "Local Hero", tmdb_id: 11235, release_date: "1983-02-17", watched_on: "2026-11-06", personal_note: null, poster_path: null },
  { title: "Sabrina", release_date: "1954-09-22", watched_on: "2025-09-27", personal_note: null, poster_path: null },
];

beforeEach(() => {
  mocks.fetchShared.mockReset();
  // Only the clock is fake: a month past the newest entry, so the page has to
  // find the last month something was watched rather than open on this one.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 16, 12));
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("SharedWatchHistoryPage", () => {
  it("opens on the owner's diary for their latest year, read-only", async () => {
    mocks.fetchShared.mockResolvedValue({ status: "ready", displayName: "Scott", includeComments: false, entries: ENTRIES });
    renderPage();

    expect(await screen.findByRole("heading", { name: "Scott’s movies" })).toBeInTheDocument();
    expect(mocks.fetchShared).toHaveBeenCalledWith("tok");
    const diary = screen.getByTestId("watch-diary");
    expect(within(diary).getAllByRole("heading", { level: 3 }).map((node) => node.textContent)).toEqual([
      "Paris, Texas",
      "Local Hero",
    ]);
    expect(screen.queryByRole("heading", { name: "Sabrina" })).toBeNull();
    expect(screen.getByTestId("watched-year-line")).toHaveTextContent(/^2 watched in2026.*·3 all time$/);
    // A year and nothing about where it came from: no bowl names on a link.
    expect(within(diary).getByRole("listitem", { name: "Paris, Texas" })).toHaveTextContent(/Custom$/);
    // A catalog movie with no artwork keeps its year; only a custom title is one.
    expect(within(diary).getByRole("listitem", { name: "Local Hero" })).toHaveTextContent(/1983$/);
    // Comments and thumbs are off for this link, even where the entry carries them.
    expect(screen.queryByText("The phone booth scene.")).toBeNull();
    expect(screen.queryByRole("img", { name: /rated it/ })).toBeNull();
    // Read-only: a row opens nothing.
    expect(within(diary).queryByRole("button")).toBeNull();

    fireEvent.change(screen.getByRole("combobox", { name: "Year watched" }), { target: { value: "2025" } });
    expect(screen.getByRole("heading", { level: 3, name: "Sabrina" })).toBeInTheDocument();
  });

  it("opens the calendar on the last month they watched something, and pages back", async () => {
    window.localStorage.setItem("movie-bowl:watch-history-view", "calendar");
    mocks.fetchShared.mockResolvedValue({ status: "ready", displayName: "Scott", includeComments: false, entries: ENTRIES });
    renderPage();

    const grid = await screen.findByRole("grid", { name: "November 2026" });
    expect(within(grid).getByRole("img", { name: "Sunday, November 8: Paris, Texas" })).toBeInTheDocument();
    // Read-only: a day opens nothing and logs nothing.
    expect(within(grid).queryByRole("button")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "November 2026, pick a month" }));
    fireEvent.click(screen.getByRole("button", { name: "September 2025, 1 watched" }));

    expect(screen.getByRole("grid", { name: "September 2025" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Saturday, September 27: Sabrina" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous month" })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "Year watched" })).toHaveValue("2025");
  });

  it("shows the owner's comments when they chose to share them", async () => {
    mocks.fetchShared.mockResolvedValue({ status: "ready", displayName: "Scott", includeComments: true, entries: ENTRIES });
    const { unmount } = renderPage();
    expect(await screen.findByText("The phone booth scene.")).toBeInTheDocument();
    // Their thumbs ride under the same switch, in the list and on the day.
    expect(screen.getAllByRole("img", { name: "Scott rated it: Love" })).toHaveLength(1);
    unmount();

    window.localStorage.setItem("movie-bowl:watch-history-view", "calendar");
    renderPage();
    await screen.findByRole("grid", { name: "November 2026" });
    expect(screen.getAllByRole("img", { name: "Scott rated it: Love" })).toHaveLength(1);
    // The calendar has room for a thumb, not a comment: a day opens to read it.
    fireEvent.click(screen.getByRole("button", { name: "Sunday, November 8: Paris, Texas" }));
    const sheet = screen.getByRole("dialog", { name: "Sunday, November 8" });
    expect(within(sheet).getByText("The phone booth scene.")).toBeInTheDocument();
    expect(within(sheet).getByRole("img", { name: "Scott rated it: Love" })).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("falls back to a plain title when the owner has no name", async () => {
    mocks.fetchShared.mockResolvedValue({ status: "ready", displayName: "", includeComments: false, entries: [] });
    renderPage();
    expect(await screen.findByRole("heading", { name: "Watch History" })).toBeInTheDocument();
    expect(screen.getByText("Nothing watched yet.")).toBeInTheDocument();
  });

  it("says a turned-off link is off", async () => {
    mocks.fetchShared.mockResolvedValue({ status: "off" });
    renderPage();
    expect(await screen.findByText("This link is off")).toBeInTheDocument();
  });

  it("says when the page could not load", async () => {
    mocks.fetchShared.mockResolvedValue({ status: "error" });
    renderPage();
    expect(await screen.findByText(/Could not load this page/)).toBeInTheDocument();
  });
});
