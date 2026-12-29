import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("../../lib/supabase", () => ({ supabase: { rpc: mocks.rpc } }));

import useSkipSeen from "../useSkipSeen";
import { AWAY_TTL_MS } from "../../utils/whoIsHere";

const NONE = [];
const MOVIES = [{ id: "m1" }, { id: "m2" }, { id: "m3" }];
const base = { bowlId: "b1", userId: "me", movies: MOVIES, guestIds: ["sam"], awayKeys: NONE };

describe("useSkipSeen", () => {
  beforeEach(() => {
    window.localStorage.clear();
    mocks.rpc.mockReset().mockResolvedValue({ data: ["m2", "gone"], error: null });
  });
  afterEach(() => vi.restoreAllMocks());

  it("is on by itself once a friend is here, and counts only slips in the room", async () => {
    const { result } = renderHook(() => useSkipSeen({ ...base, awayKeys: ["user:jo", "guest:Al"] }));
    expect(result.current).toMatchObject({ isOffered: true, on: true, isPending: true, seenFilter: null });
    await waitFor(() => expect(result.current.count).toBe(1));
    expect(result.current.isPending).toBe(false);
    expect(result.current.seenFilter.skippedIds).toContain("m2");
    expect(mocks.rpc).toHaveBeenCalledWith("get_bowl_mix_seen_movie_ids", { p_bowl_id: "b1", p_away_user_ids: ["jo"] });
  });

  it("leaves the bowl's own draws alone: no friend, or the only one marked away", () => {
    for (const props of [{ guestIds: NONE }, { guestIds: null }, { awayKeys: ["user:sam"] }]) {
      const { result } = renderHook((next) => useSkipSeen(next), { initialProps: { ...base, ...props } });
      expect(result.current).toMatchObject({ isOffered: false, on: false, isPending: false, seenFilter: null });
      expect(result.current.getDrawCheck()).toBeNull();
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("stays off across a reload while that friend is here, and is on for the next one", async () => {
    const first = renderHook(() => useSkipSeen(base));
    await waitFor(() => expect(first.result.current.count).toBe(1));
    act(() => first.result.current.setOn(false));
    expect(first.result.current).toMatchObject({ on: false, seenFilter: null });
    expect(first.result.current.getDrawCheck()).toBeNull();
    first.unmount();

    const again = renderHook((props) => useSkipSeen(props), { initialProps: base });
    expect(again.result.current.on).toBe(false);
    again.rerender({ ...base, guestIds: ["riley"] });
    expect(again.result.current.on).toBe(true);
    await waitFor(() => expect(again.result.current.isPending).toBe(false));
  });

  it("comes back on when the evening is over, on a page left open", () => {
    vi.useFakeTimers();
    try {
      const chosen = renderHook(() => useSkipSeen(base));
      act(() => chosen.result.current.setOn(false));
      const reopened = renderHook(() => useSkipSeen(base));
      // The device slept through the timer: the draw still asks the clock.
      vi.setSystemTime(Date.now() + AWAY_TTL_MS + 1);
      for (const { result } of [chosen, reopened]) {
        expect(result.current.on).toBe(false);
        expect(result.current.getDrawCheck()).toBeTypeOf("function");
      }
      act(() => vi.advanceTimersByTime(AWAY_TTL_MS + 1));
      for (const { result } of [chosen, reopened]) expect(result.current.on).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the last answer while a new one is on its way", async () => {
    const { result, rerender } = renderHook((props) => useSkipSeen(props), { initialProps: base });
    await waitFor(() => expect(result.current.count).toBe(1));
    let answer;
    mocks.rpc.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    rerender({ ...base, awayKeys: ["user:jo"] });
    expect(result.current).toMatchObject({ count: 1, isPending: false });
    await act(async () => answer({ data: [], error: null }));
    expect(result.current.count).toBe(0);
  });

  it("says when it could not check, and asks again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "down" } });
    const { result } = renderHook(() => useSkipSeen(base));
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current).toMatchObject({ on: true, isPending: false, seenFilter: null });
    act(() => result.current.retry());
    await waitFor(() => expect(result.current).toMatchObject({ failed: false, count: 1 }));
  });
});
