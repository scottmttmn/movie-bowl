import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

const mocks = vi.hoisted(() => ({ add: vi.fn(), refresh: vi.fn(), searchTmdbMovies: vi.fn(async () => ({ results: [] })) }));
const bowls = [
  { id: "ideas", name: "Date Ideas", kind: "anything", emoji: "\u{1F4A1}", role: "Owner" },
  { id: "films", name: "Friday Films", kind: "movies", role: "Owner" },
];
vi.mock("../../hooks/useUserBowls", () => ({ default: () => ({ userId: "user", bowls, defaultBowlId: "ideas", refresh: mocks.refresh }) }));
vi.mock("../../hooks/useUserStreamingServices", () => ({ default: () => ({ streamingServices: [] }) }));
vi.mock("../../hooks/useBowlTags", () => ({ default: () => ["At home", "Out"] }));
vi.mock("../../lib/addBowlMovie", () => ({ bowlMovieService: { add: mocks.add }, addResult: (ok, code, message) => ({ ok, code, message }), getSubmissionKey: ({ accountId, bowlId, movie }) => `${accountId}:${bowlId}:${String(movie?.title || "").trim().toLowerCase()}`, isUnsettledAddCode: () => false }));
vi.mock("../../lib/bowlMovieActions", () => ({ bowlMovieActions: { updateNote: vi.fn(), remove: vi.fn() } }));
vi.mock("../../lib/tmdbApi", () => ({ searchTmdbPeople: vi.fn(async () => ({ people: [] })), suggestTmdbQuery: vi.fn(async () => null), searchTmdbMovies: mocks.searchTmdbMovies, getTmdbMovieDetails: vi.fn() }));
vi.mock("../../lib/streamingProviders", () => ({ fetchStreamingProviders: vi.fn() }));
vi.mock("../../lib/searchMarkSources", () => ({ fetchSearchMarkSources: vi.fn(async () => ({ slips: [], watchEvents: [] })) }));

import useBowlAdd, { BowlAddProvider } from "../../hooks/useBowlAdd";
import BowlAddDialog from "../BowlAddDialog";

function Harness() {
  const add = useBowlAdd();
  return <><div className="app-shell"><button onClick={add.openGlobalAdd}>Open add</button></div>
    {(add.open || add.actionsPending) && <BowlAddDialog key={add.id} />}</>;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.refresh.mockResolvedValue({ bowls, defaultBowlId: "ideas" });
  mocks.add.mockImplementation(async (op) => ({ ok: true, movie: { ...op.movie, id: op.submissionId } }));
});

function openAdd() {
  render(<MemoryRouter><BowlAddProvider><Harness /></BowlAddProvider></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: "Open add" }));
}
afterEach(cleanup);

describe("adding to an anything bowl", () => {
  it("writes a slip with a tag and a link, and never looks the name up on TMDB", async () => {
    openAdd();
    expect(await screen.findByRole("heading", { name: "Add a slip" })).toHaveClass("sr-only");
    expect(screen.queryByPlaceholderText("Movie, actor or director")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("What's on the slip"), { target: { value: "Pottery class" } });
    fireEvent.click(screen.getByRole("radio", { name: "Out" }));
    fireEvent.change(screen.getByLabelText("Link (optional)"), { target: { value: "claywork.example/night" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to Date Ideas" }));

    await waitFor(() => expect(mocks.add).toHaveBeenCalledTimes(1));
    expect(mocks.add.mock.calls[0][0]).toMatchObject({
      bowlId: "ideas",
      movie: { title: "Pottery class", cuisine: "Out", link: "https://claywork.example/night", isCustomEntry: true },
    });
    expect(mocks.searchTmdbMovies).not.toHaveBeenCalled();
  });

  it("goes back to movie search when a movie bowl is chosen", async () => {
    openAdd();
    fireEvent.click(await screen.findByRole("button", { name: /Choose bowl/ }));
    fireEvent.click(screen.getByRole("button", { name: /Friday Films/ }));
    expect(await screen.findByPlaceholderText("Movie, actor or director")).toBeInTheDocument();
    expect(screen.queryByLabelText("What's on the slip")).not.toBeInTheDocument();
  });
});
