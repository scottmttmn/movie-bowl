import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { state } = vi.hoisted(() => ({ state: { rpc: null } }));

vi.mock("../../lib/supabase", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => Promise.resolve({ data: [{ user_id: "u1", role: "owner" }], error: null }),
      }),
    }),
    rpc: (...args) => state.rpc(...args),
  },
}));

import useBowlPeople from "../useBowlPeople";

describe("useBowlPeople", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("names the roster from the profile directory", async () => {
    state.rpc = () => Promise.resolve({ data: [{ user_id: "u1", display_name: "Scott" }], error: null });
    const { result } = renderHook(() => useBowlPeople("b1", { enabled: true }));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.members).toEqual([{ userId: "u1", role: "owner", displayName: "Scott" }]);
  });

  it("reads again when asked to refresh, showing the last answer meanwhile", async () => {
    let names = [{ user_id: "u1", display_name: "Scott" }];
    state.rpc = vi.fn(() => Promise.resolve({ data: names, error: null }));
    const { result, rerender } = renderHook(
      ({ refreshKey }) => useBowlPeople("b1", { enabled: true, refreshKey }),
      { initialProps: { refreshKey: 1 } }
    );
    await waitFor(() => expect(result.current.members[0]?.displayName).toBe("Scott"));
    names = [{ user_id: "u1", display_name: "Scotty" }];
    expect(result.current.isRefreshing).toBe(false);
    rerender({ refreshKey: 2 });
    expect(result.current.members[0].displayName).toBe("Scott");
    expect(result.current.isRefreshing).toBe(true);
    await waitFor(() => expect(result.current.members[0].displayName).toBe("Scotty"));
    expect(result.current.isRefreshing).toBe(false);
    expect(state.rpc).toHaveBeenCalledTimes(2);
  });

  it("keeps reading while watching, and a missed read leaves the list it had", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const reads = [
        () => Promise.resolve({ data: [{ user_id: "u1", display_name: "Scott" }], error: null }),
        () => { throw new Error("offline"); },
        () => Promise.resolve({ data: [{ user_id: "u1", display_name: "Scotty" }], error: null }),
      ];
      state.rpc = vi.fn(() => (reads.shift() || (() => Promise.resolve({ data: [], error: null })))());
      const { result, rerender } = renderHook(
        ({ watching }) => useBowlPeople("b1", { enabled: true, watching }),
        { initialProps: { watching: true } }
      );
      await waitFor(() => expect(result.current.members[0]?.displayName).toBe("Scott"));
      await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
      expect(state.rpc).toHaveBeenCalledTimes(2);
      expect(result.current.status).toBe("ready");
      expect(result.current.members[0].displayName).toBe("Scott");
      await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
      expect(result.current.members[0].displayName).toBe("Scotty");

      rerender({ watching: false });
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      const calls = state.rpc.mock.calls.length;
      await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
      expect(state.rpc).toHaveBeenCalledTimes(calls);
    } finally {
      vi.useRealTimers();
    }
  });

  it("lands in the error state when a read throws instead of rejecting unhandled", async () => {
    state.rpc = () => {
      throw new Error("offline");
    };
    const { result } = renderHook(() => useBowlPeople("b1", { enabled: true }));
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.members).toEqual([]);
  });
});
