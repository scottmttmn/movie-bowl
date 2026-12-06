import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import useConfirm from "../useConfirm";

afterEach(cleanup);

describe("useConfirm", () => {
  it("opens with the question asked and resolves true on confirm", async () => {
    const { result } = renderHook(() => useConfirm());
    expect(result.current[1].isOpen).toBe(false);

    let answer;
    act(() => {
      answer = result.current[0]({ title: "Leave Friday Night?", keepLabel: "Stay", confirmLabel: "Leave" });
    });
    expect(result.current[1]).toMatchObject({
      isOpen: true,
      title: "Leave Friday Night?",
      keepLabel: "Stay",
      confirmLabel: "Leave",
    });

    act(() => result.current[1].onConfirm());
    await expect(answer).resolves.toBe(true);
    expect(result.current[1].isOpen).toBe(false);
  });

  it("resolves false when kept, and leaves the dialog's own labels alone when none are given", async () => {
    const { result } = renderHook(() => useConfirm());
    let answer;
    act(() => {
      answer = result.current[0]({ title: "Remove Heat?" });
    });
    expect(result.current[1].keepLabel).toBeUndefined();
    expect(result.current[1].confirmLabel).toBeUndefined();

    act(() => result.current[1].onKeep());
    await expect(answer).resolves.toBe(false);
    expect(result.current[1].isOpen).toBe(false);
  });
});
