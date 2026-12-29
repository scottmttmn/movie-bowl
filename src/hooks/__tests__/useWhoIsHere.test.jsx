import { StrictMode } from "react";
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import useWhoIsHere from "../useWhoIsHere";
import { AWAY_TTL_MS } from "../../utils/whoIsHere";

describe("useWhoIsHere", () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.useRealTimers();
  });

  it("forgets an absence when the page comes back after the evening is over", () => {
    vi.useFakeTimers({ now: new Date("2026-11-20T01:00:00Z") });
    const { result } = renderHook(() => useWhoIsHere({ bowlId: "b1", userId: "me" }));
    act(() => result.current.toggleAway("user:casey"));
    expect(result.current.awayKeys).toEqual(["user:casey"]);

    vi.setSystemTime(Date.now() + AWAY_TTL_MS + 1000);
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(result.current.awayKeys).toEqual([]);
  });

  it("brings everyone back when the evening ends on a page that stays open", () => {
    vi.useFakeTimers({ now: new Date("2026-11-20T01:00:00Z") });
    const { result } = renderHook(() => useWhoIsHere({ bowlId: "b1", userId: "me" }));
    act(() => result.current.toggleAway("user:casey"));

    act(() => vi.advanceTimersByTime(AWAY_TTL_MS));
    expect(result.current.awayKeys).toEqual(["user:casey"]);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.awayKeys).toEqual([]);
  });

  it("keeps each bowl's room to itself", () => {
    const { result, rerender } = renderHook(({ bowlId }) => useWhoIsHere({ bowlId, userId: "me" }), {
      initialProps: { bowlId: "b1" },
    });
    act(() => result.current.toggleAway("user:casey"));
    act(() => result.current.setSkipAsk(true));
    rerender({ bowlId: "b2" });
    expect(result.current.awayKeys).toEqual([]);
    expect(result.current.skipAsk).toBe(false);
    rerender({ bowlId: "b1" });
    expect(result.current.awayKeys).toEqual(["user:casey"]);
    expect(result.current.skipAsk).toBe(true);
  });

  it("toggles once per tap under StrictMode", () => {
    const { result } = renderHook(() => useWhoIsHere({ bowlId: "b1", userId: "me" }), { wrapper: StrictMode });
    act(() => result.current.toggleAway("user:casey"));
    act(() => result.current.toggleAway("user:robin"));
    expect(result.current.awayKeys).toEqual(["user:casey", "user:robin"]);
    expect(result.current.getLiveAwayKeys()).toEqual(["user:casey", "user:robin"]);
  });

  it("keeps the room for this visit when storage refuses to save it", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    const { result } = renderHook(() => useWhoIsHere({ bowlId: "b1", userId: "me" }));
    act(() => result.current.toggleAway("user:casey"));
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(result.current.awayKeys).toEqual(["user:casey"]);
    expect(result.current.getLiveAwayKeys()).toEqual(["user:casey"]);
    setItem.mockRestore();
  });
});
