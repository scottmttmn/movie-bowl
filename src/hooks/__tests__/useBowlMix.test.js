import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), guests: [] }));

vi.mock("../../lib/supabase", () => ({ supabase: { rpc: mocks.rpc } }));

import useBowlMix from "../useBowlMix";

const mixReads = () => mocks.rpc.mock.calls.filter(([name]) => name === "get_bowl_mix").length;

describe("useBowlMix", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.guests = [];
    mocks.rpc.mockReset();
    mocks.rpc.mockImplementation(async (name) => {
      if (name === "get_bowl_mix") return { data: mocks.guests, error: null };
      if (name === "get_bowl_mix_link") {
        return { data: [{ token: "tok", expires_at: new Date(Date.now() + 30 * 60_000).toISOString() }], error: null };
      }
      return { data: null, error: null };
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("reads who is visiting, and nothing more while nobody is", async () => {
    const { result } = renderHook(() => useBowlMix("bowl-1", { enabled: true }));
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(result.current.guestIds).toEqual([]);
    const reads = mixReads();
    await act(async () => { await vi.advanceTimersByTimeAsync(5 * 60_000); });
    expect(mixReads()).toBe(reads);
  });

  it("keeps listening for a friend who joins through a shared link after the code is closed", async () => {
    const onGuestsChanged = vi.fn();
    const { result } = renderHook(() => useBowlMix("bowl-1", { enabled: true, onGuestsChanged }));
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    await act(async () => { await result.current.getLink(); });

    mocks.guests = [{ user_id: "sam", display_name: "Sam", expires_at: new Date(Date.now() + 30 * 60_000).toISOString(), movie_count: 2, joined_at: "x" }];
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });

    expect(result.current.guestIds).toEqual(["sam"]);
    expect(onGuestsChanged).toHaveBeenCalled();
  });
});
