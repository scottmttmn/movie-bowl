import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// "I have it" on a movie's sheet: the toggle, what it hides, and the drawn
// movie's answer. The marks are the real store over a mocked database.
const { state, supabaseMock } = vi.hoisted(() => {
  const state = { rows: [], rpcCalls: [], rpcError: null };
  const supabaseMock = {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: { user: { id: "user-1" } } } })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe() {} } } })),
    },
    from: vi.fn(() => {
      const query = { select: () => query, order: () => query, range: async () => ({ data: state.rows, error: null }) };
      return query;
    }),
    rpc: vi.fn(async (name, args) => {
      state.rpcCalls.push([name, args]);
      return state.rpcError ? { data: null, error: state.rpcError } : { data: ["Netflix", "I have it"], error: null };
    }),
  };
  return { state, supabaseMock };
});

vi.mock("../../lib/supabase", () => ({ supabase: supabaseMock }));

import AddMovieModal from "../AddMovieModal";
import { loadOwnedMovies, resetOwnedMovies } from "../../lib/ownedMovies";

const goodbye = {
  id: "slip-1",
  tmdb_id: 1793,
  title: "The Long Goodbye",
  streamingAvailability: {
    rent: [{ id: 2, name: "Apple TV Store", logoPath: "/apple.jpg" }],
  },
};
const rent = { storeName: "Apple TV", url: "https://tv.apple.com/movie/1", linkType: "rent" };

async function renderSheet(props = {}, rows = []) {
  state.rows = rows;
  resetOwnedMovies();
  await act(() => loadOwnedMovies());
  return render(
    <AddMovieModal movie={goodbye} onClose={vi.fn()} userStreamingServices={["Netflix"]} rentCandidate={rent} {...props} />
  );
}

beforeEach(() => {
  state.rpcCalls = [];
  state.rpcError = null;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("I have it", () => {
  it("offers itself in Where to watch, beside the rental it would replace", async () => {
    await renderSheet();
    const where = screen.getByRole("region", { name: "Where to watch" });
    const toggle = within(where).getByRole("button", { name: /I have it/ });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(within(where).getByText("Not streaming on any service right now.")).toBeInTheDocument();
    expect(within(where).getByRole("link", { name: /rent on apple tv/i })).toBeInTheDocument();
  });

  it("joins your services in one tap and takes the rental away", async () => {
    await renderSheet();
    fireEvent.click(screen.getByRole("button", { name: /I have it/ }));

    await waitFor(() => expect(screen.getByRole("button", { name: /I have it/ })).toHaveAttribute("aria-pressed", "true"));
    expect(state.rpcCalls).toEqual([["set_my_movie_owned", { p_tmdb_id: 1793, p_owned: true }]]);
    expect(screen.getByText("✓ Your services")).toBeInTheDocument();
    expect(screen.queryByText("Not streaming on any service right now.")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /rent on apple tv/i })).not.toBeInTheDocument();
  });

  it("comes off again with a second tap", async () => {
    await renderSheet({}, [{ tmdb_id: 1793 }]);
    const toggle = screen.getByRole("button", { name: /I have it/ });
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle).toHaveAttribute("aria-pressed", "false"));
    expect(state.rpcCalls).toEqual([["set_my_movie_owned", { p_tmdb_id: 1793, p_owned: false }]]);
  });

  it("says so and stays as it was when the save fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.rpcError = { code: "500" };
    await renderSheet();
    fireEvent.click(screen.getByRole("button", { name: /I have it/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save that. Please try again.");
    expect(screen.getByRole("button", { name: /I have it/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("is never listed as a place to stream, even when the providers carry it", async () => {
    await renderSheet({
      movie: { ...goodbye, streamingProviders: ["I have it"], streamingAvailability: { ...goodbye.streamingAvailability, subscription: [{ name: "I have it" }] } },
    }, [{ tmdb_id: 1793 }]);
    expect(screen.queryByRole("listitem", { name: /I have it/ })).not.toBeInTheDocument();
    expect(screen.getAllByText("I have it")).toHaveLength(1);
  });

  it("sits beside Wikipedia on a watched movie's sheet", async () => {
    await renderSheet({ showWhereToWatch: false, showWikipediaLink: true });
    expect(screen.queryByRole("region", { name: "Where to watch" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /I have it/ })).toBeInTheDocument();
  });

  it("is not offered for a custom title", async () => {
    await renderSheet({ movie: { id: "slip-2", tmdb_id: -4, title: "Something with Adam Sandler", isCustomEntry: true } });
    expect(screen.queryByRole("button", { name: /I have it/ })).not.toBeInTheDocument();
  });

  it("answers the drawn movie with \"You have it\" in place of Rent", async () => {
    await renderSheet({ tonight: { bowlName: "Friday Night" } }, [{ tmdb_id: 1793 }]);
    expect(screen.getByText("You have it")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /rent on apple tv/i })).not.toBeInTheDocument();
  });

  it("asks where your copy is once you have one, and takes the answer back", async () => {
    await renderSheet();
    expect(screen.queryByRole("group", { name: "Where your copy is" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /I have it/ }));

    const places = within(await screen.findByRole("group", { name: "Where your copy is" }));
    const appleTv = places.getByRole("button", { name: "Apple TV" });
    await waitFor(() => expect(appleTv).toBeEnabled());
    expect(places.getAllByRole("button", { pressed: false })).toHaveLength(4);

    fireEvent.click(appleTv);
    await waitFor(() => expect(appleTv).toBeEnabled());
    expect(appleTv).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(appleTv);
    await waitFor(() => expect(appleTv).toHaveAttribute("aria-pressed", "false"));
    expect(state.rpcCalls.slice(1)).toEqual([
      ["set_my_movie_copy_place", { p_tmdb_id: 1793, p_place: "apple_tv" }],
      ["set_my_movie_copy_place", { p_tmdb_id: 1793, p_place: null }],
    ]);
  });

  it("does not ask where on a watched movie's sheet", async () => {
    await renderSheet({ showWhereToWatch: false, showWikipediaLink: true }, [{ tmdb_id: 1793 }]);
    expect(screen.queryByRole("group", { name: "Where your copy is" })).not.toBeInTheDocument();
  });

  it("opens your copy from the drawn movie, without naming its store twice", async () => {
    await renderSheet({
      tonight: { bowlName: "Friday Night" },
      webLaunchCandidate: { serviceName: "Apple TV", url: "https://tv.apple.com/movie/1", linkType: "title", isOwnedCopy: true },
    }, [{ tmdb_id: 1793, place: "apple_tv" }]);
    expect(screen.getByRole("link", { name: /watch on apple tv/i })).toHaveAttribute("href", "https://tv.apple.com/movie/1");
    expect(screen.queryByText("You have it")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /where else to watch/i })).not.toBeInTheDocument();
  });

  it("lets a service you rank first still lead the drawn movie", async () => {
    await renderSheet({
      tonight: { bowlName: "Friday Night" },
      webLaunchCandidate: { serviceName: "Netflix", url: "https://www.netflix.com/title/1", linkType: "search" },
    }, [{ tmdb_id: 1793 }]);
    expect(screen.getByRole("link", { name: /watch on netflix/i })).toBeInTheDocument();
    expect(screen.queryByText("You have it")).not.toBeInTheDocument();
  });
});
