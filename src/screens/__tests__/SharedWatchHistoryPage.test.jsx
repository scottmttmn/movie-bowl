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
  { title: "Local Hero", release_date: "1983-02-17", watched_on: "2026-11-06", personal_note: null, poster_path: null },
  { title: "Sabrina", release_date: "1954-09-22", watched_on: "2025-09-27", personal_note: null, poster_path: null },
];

beforeEach(() => {
  mocks.fetchShared.mockReset();
  // Only the clock is fake: a month past the newest entry, so the page has to
  // find the last month something was watched rather than open on this one.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 16, 12));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("SharedWatchHistoryPage", () => {
  it("opens the owner's calendar on the last month they watched something", async () => {
    mocks.fetchShared.mockResolvedValue({ status: "ready", displayName: "Scott", includeComments: false, entries: ENTRIES });
    renderPage();

    expect(await screen.findByRole("heading", { name: "Scott’s movies" })).toBeInTheDocument();
    expect(mocks.fetchShared).toHaveBeenCalledWith("tok");
    const grid = screen.getByRole("grid", { name: "November 2026" });
    expect(within(grid).getByRole("img", { name: "Sunday, November 8: Paris, Texas" })).toBeInTheDocument();
    const list = screen.getByRole("list", { name: "Watched this month" });
    expect(within(list).getAllByRole("heading").map((node) => node.textContent)).toEqual(["Paris, Texas", "Local Hero"]);
    expect(screen.queryByRole("heading", { name: "Sabrina" })).toBeNull();
    expect(within(list).getByText("1984")).toBeInTheDocument();
    // Comments and thumbs are off for this link, even where the entry carries them.
    expect(screen.queryByText("The phone booth scene.")).toBeNull();
    expect(screen.queryByRole("img", { name: /rated it/ })).toBeNull();
    // Read-only: a day opens nothing and logs nothing.
    expect(within(grid).queryByRole("button")).toBeNull();
    expect(within(list).queryByRole("button")).toBeNull();
  });

  it("lets a viewer page back through the months", async () => {
    mocks.fetchShared.mockResolvedValue({ status: "ready", displayName: "Scott", includeComments: false, entries: ENTRIES });
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "November 2026, pick a month" }));
    fireEvent.click(screen.getByRole("button", { name: "September 2025, 1 watched" }));

    expect(screen.getByRole("grid", { name: "September 2025" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Sabrina" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous month" })).toBeDisabled();
  });

  it("shows the owner's comments when they chose to share them", async () => {
    mocks.fetchShared.mockResolvedValue({ status: "ready", displayName: "Scott", includeComments: true, entries: ENTRIES });
    renderPage();
    expect(await screen.findByText("The phone booth scene.")).toBeInTheDocument();
    // Their thumbs ride under the same switch, on the day and in the list.
    expect(screen.getAllByRole("img", { name: "Scott rated it: Love" })).toHaveLength(2);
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
