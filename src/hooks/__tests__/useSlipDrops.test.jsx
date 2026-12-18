import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import useSlipDrops, { MAX_SLIP_DROPS, SLIP_DROP_MS } from "../useSlipDrops";

const added = (id, title, bowlId = "b1") => ({ movie: { id, title }, bowlId, bowlName: "Friday", pending: null, error: null });

function render(initial, bowlId = "b1") {
  return renderHook(({ bowlAdd, id }) => useSlipDrops(bowlAdd, id), { initialProps: { bowlAdd: initial, id: bowlId } });
}

function mockReducedMotion(matches) {
  window.matchMedia = vi.fn().mockReturnValue({ matches, addEventListener: vi.fn(), removeEventListener: vi.fn() });
}

describe("useSlipDrops", () => {
  const originalMatchMedia = window.matchMedia;
  beforeEach(() => {
    vi.useFakeTimers();
    mockReducedMotion(false);
  });
  afterEach(() => {
    vi.useRealTimers();
    window.matchMedia = originalMatchMedia;
  });

  it("waits for the add sheet to close, then drops each title in the order it was added", () => {
    const view = render({ open: true, additions: [] });
    view.rerender({ bowlAdd: { open: true, additions: [added("m2", "Heat"), added("m1", "Arrival")] }, id: "b1" });
    expect(view.result.current).toBeNull();

    view.rerender({ bowlAdd: { open: false, additions: [added("m2", "Heat"), added("m1", "Arrival")] }, id: "b1" });
    expect(view.result.current).toEqual({ key: "m1", title: "Arrival" });
    act(() => { vi.advanceTimersByTime(SLIP_DROP_MS); });
    expect(view.result.current).toEqual({ key: "m2", title: "Heat" });
    act(() => { vi.advanceTimersByTime(SLIP_DROP_MS); });
    expect(view.result.current).toBeNull();
  });

  it("drops a slip that lands after the sheet already closed", () => {
    const view = render({ open: false, additions: [] });
    view.rerender({ bowlAdd: { open: false, additions: [added("m1", "Arrival")] }, id: "b1" });
    expect(view.result.current).toEqual({ key: "m1", title: "Arrival" });
  });

  it("never replays additions that were there before the page, or that it already dropped", () => {
    const earlier = [added("m0", "Sully")];
    const view = render({ open: false, additions: earlier });
    expect(view.result.current).toBeNull();

    view.rerender({ bowlAdd: { open: false, additions: [added("m1", "Arrival"), ...earlier] }, id: "b1" });
    act(() => { vi.advanceTimersByTime(SLIP_DROP_MS); });
    view.rerender({ bowlAdd: { open: true, additions: [added("m1", "Arrival"), ...earlier] }, id: "b1" });
    view.rerender({ bowlAdd: { open: false, additions: [added("m1", "Arrival"), ...earlier] }, id: "b1" });
    expect(view.result.current).toBeNull();
  });

  it("drops only this bowl's additions, and spends the others' so they never drop later", () => {
    const additions = [added("m2", "Heat", "b2"), added("m1", "Arrival", "b1")];
    const view = render({ open: true, additions: [] });
    view.rerender({ bowlAdd: { open: false, additions }, id: "b1" });
    expect(view.result.current).toEqual({ key: "m1", title: "Arrival" });
    act(() => { vi.advanceTimersByTime(SLIP_DROP_MS); });
    expect(view.result.current).toBeNull();

    view.rerender({ bowlAdd: { open: false, additions }, id: "b2" });
    expect(view.result.current).toBeNull();
  });

  it("drops at most the last few of a long adding spree", () => {
    const additions = Array.from({ length: MAX_SLIP_DROPS + 2 }, (_, i) => added(`m${i}`, `Movie ${i}`));
    const view = render({ open: true, additions: [] });
    view.rerender({ bowlAdd: { open: false, additions }, id: "b1" });
    const seen = [];
    for (let i = 0; i < MAX_SLIP_DROPS + 1; i += 1) {
      seen.push(view.result.current?.title);
      act(() => { vi.advanceTimersByTime(SLIP_DROP_MS); });
    }
    expect(seen).toEqual(["Movie 2", "Movie 1", "Movie 0", undefined]);
  });

  it("drops nothing under reduced motion", () => {
    mockReducedMotion(true);
    const view = render({ open: true, additions: [] });
    view.rerender({ bowlAdd: { open: false, additions: [added("m1", "Arrival")] }, id: "b1" });
    expect(view.result.current).toBeNull();
  });

  it("does nothing without an add context", () => {
    const view = render(null);
    expect(view.result.current).toBeNull();
  });
});
