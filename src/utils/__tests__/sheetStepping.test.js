import { describe, expect, it } from "vitest";
import {
  SHEET_STEP_DISTANCE,
  getDotWindow,
  getDragOffset,
  getGestureAxis,
  getStepFromDrag,
  isStepKeyForSheet,
} from "../sheetStepping";

const key = (keyName, target = document.body, extra = {}) => ({ key: keyName, target, defaultPrevented: false, ...extra });

describe("sheet stepping", () => {
  it("takes the arrow keys only when nothing else wants them", () => {
    const sheet = document.createElement("div");
    sheet.setAttribute("role", "dialog");
    const inside = document.createElement("button");
    sheet.append(inside);
    const comment = document.createElement("textarea");
    sheet.append(comment);
    const confirm = document.createElement("div");
    confirm.setAttribute("role", "dialog");
    const confirmButton = document.createElement("button");
    confirm.append(confirmButton);
    document.body.append(sheet, confirm);

    expect(isStepKeyForSheet(key("ArrowRight"), sheet)).toBe(true);
    expect(isStepKeyForSheet(key("ArrowLeft", inside), sheet)).toBe(true);
    expect(isStepKeyForSheet(key("ArrowUp"), sheet)).toBe(false);
    expect(isStepKeyForSheet(key("ArrowRight", comment), sheet)).toBe(false);
    expect(isStepKeyForSheet(key("ArrowRight", confirmButton), sheet)).toBe(false);
    expect(isStepKeyForSheet(key("ArrowRight", document.body, { metaKey: true }), sheet)).toBe(false);
    expect(isStepKeyForSheet(key("ArrowRight", document.body, { shiftKey: true }), sheet)).toBe(false);
    expect(isStepKeyForSheet(key("ArrowRight", document.body, { defaultPrevented: true }), sheet)).toBe(false);
    sheet.remove();
    confirm.remove();
  });

  it("reads a touch as a swipe only once it clearly leans sideways", () => {
    expect(getGestureAxis(6, 2)).toBeNull();
    expect(getGestureAxis(-40, 8)).toBe("x");
    expect(getGestureAxis(30, 25)).toBe("y");
    expect(getGestureAxis(2, 40)).toBe("y");
  });

  it("gives only a little past either end, and steps only past the threshold", () => {
    const middle = { canPrev: true, canNext: true };
    const first = { canPrev: false, canNext: true };
    expect(getDragOffset(100, middle)).toBe(100);
    expect(getDragOffset(100, first)).toBe(20);
    expect(getDragOffset(-100, first)).toBe(-100);

    expect(getStepFromDrag(-SHEET_STEP_DISTANCE, middle)).toBe(1);
    expect(getStepFromDrag(SHEET_STEP_DISTANCE, middle)).toBe(-1);
    expect(getStepFromDrag(-(SHEET_STEP_DISTANCE - 1), middle)).toBe(0);
    expect(getStepFromDrag(getDragOffset(400, first), first)).toBe(0);
    expect(getStepFromDrag(-200, { canPrev: true, canNext: false })).toBe(0);
  });

  it("windows seven dots around the current one and shrinks the ends that go on", () => {
    expect(getDotWindow(0, 3).map((dot) => dot.current)).toEqual([true, false, false]);
    expect(getDotWindow(0, 3).some((dot) => dot.edge)).toBe(false);

    const start = getDotWindow(0, 14);
    expect(start.map((dot) => dot.index)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(start.map((dot) => dot.edge)).toEqual([false, false, false, false, false, false, true]);

    const middle = getDotWindow(7, 14);
    expect(middle.map((dot) => dot.index)).toEqual([4, 5, 6, 7, 8, 9, 10]);
    expect(middle[0].edge && middle[6].edge).toBe(true);
    expect(middle.find((dot) => dot.current).index).toBe(7);

    const end = getDotWindow(13, 14);
    expect(end.map((dot) => dot.index)).toEqual([7, 8, 9, 10, 11, 12, 13]);
    expect(end[0].edge).toBe(true);
    expect(end[6].edge).toBe(false);
    expect(getDotWindow(0, 0)).toEqual([]);
  });
});
