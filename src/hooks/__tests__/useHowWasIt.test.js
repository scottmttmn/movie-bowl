import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ fetchOwnDrawWatchEntry: vi.fn() }));
vi.mock("../../lib/watchComments", () => mocks);

import useHowWasIt from "../useHowWasIt";

const HOUR = 60 * 60 * 1000;
const drawnAgo = (hours) => new Date(Date.now() - hours * HOUR).toISOString();
const DRAW = { id: "d1", drawEventId: "d1", title: "Heat", drawn_at: drawnAgo(20) };
const LOADING = { enabled: false, userId: "me", watched: [], ratings: null, ratingsSettled: false };
const LOADED = { enabled: true, userId: "me", watched: [DRAW], ratings: new Map(), ratingsSettled: true };
const render = (props) => renderHook((next) => useHowWasIt(next), { initialProps: props });

describe("useHowWasIt's place on the page", () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.fetchOwnDrawWatchEntry.mockReset().mockResolvedValue({ id: "w1" });
  });

  it("is kept from the first paint for a draw left unanswered last time, then filled", async () => {
    const heldDraw = { id: "d1", drawn_at: DRAW.drawn_at };
    const { result, rerender } = render({ ...LOADING, heldDraw });
    expect(result.current.isPending).toBe(true);
    rerender(LOADED);
    expect(result.current).toMatchObject({ isPending: true, movie: null });
    await waitFor(() => expect(result.current.movie?.title).toBe("Heat"));
    expect(result.current.isPending).toBe(false);
  });

  it("is not kept for a draw too old to ask about, or with nothing held", () => {
    expect(render({ ...LOADING, heldDraw: { id: "d1", drawn_at: drawnAgo(80) } }).result.current.isPending).toBe(false);
    expect(render(LOADING).result.current.isPending).toBe(false);
  });

  it("is given up when the draw turns out to be rated, not yours, or its thumbs unreadable", async () => {
    const rated = new Map([["d1", { mine: 1, others: [] }]]);
    const { result } = render({ ...LOADED, ratings: rated });
    expect(result.current).toMatchObject({ isPending: false, unansweredDraw: null });
    await act(async () => {});

    mocks.fetchOwnDrawWatchEntry.mockResolvedValue(null);
    const away = render(LOADED).result;
    await waitFor(() => expect(away.current.isPending).toBe(false));
    expect(away.current).toMatchObject({ movie: null, unansweredDraw: null });

    const unreadable = render({ ...LOADED, ratings: null }).result;
    await waitFor(() => expect(unreadable.current.isPending).toBe(false));
  });

  it("remembers a draw still inside its two hours, for the visit that will ask", async () => {
    const watched = [{ ...DRAW, drawn_at: drawnAgo(1) }];
    const { result } = render({ ...LOADED, watched });
    expect(result.current).toMatchObject({ isPending: false, unansweredDraw: { id: "d1" } });
  });

  it("closes for good on ✕", async () => {
    const { result } = render(LOADED);
    await waitFor(() => expect(result.current.movie).not.toBeNull());
    act(() => result.current.dismiss());
    expect(result.current).toMatchObject({ movie: null, isPending: false, unansweredDraw: null });
  });
});
