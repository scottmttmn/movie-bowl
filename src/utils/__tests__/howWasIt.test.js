import { afterEach, describe, expect, it } from "vitest";
import {
  HOW_WAS_IT_LASTS_MS,
  HOW_WAS_IT_OPENS_AFTER_MS,
  dismissHowWasIt,
  getHowWasItDraw,
  readDismissedHowWasIt,
} from "../howWasIt";

const NOW = Date.parse("2026-12-11T18:00:00.000Z");
const HOUR = 60 * 60 * 1000;
const at = (msAgo) => new Date(NOW - msAgo).toISOString();

describe("getHowWasItDraw", () => {
  it("asks about the newest draw once the return window has closed", () => {
    const watched = [
      { drawEventId: "older", drawn_at: at(30 * HOUR) },
      { drawEventId: "newest", drawn_at: at(20 * HOUR) },
    ];
    expect(getHowWasItDraw(watched, NOW)?.drawEventId).toBe("newest");
  });

  it("waits out the two hours a pick can still be put back", () => {
    const watched = [{ drawEventId: "tonight", drawn_at: at(HOW_WAS_IT_OPENS_AFTER_MS - 60_000) }];
    expect(getHowWasItDraw(watched, NOW)).toBeNull();
  });

  it("gives up three days after the draw", () => {
    const watched = [{ drawEventId: "old", drawn_at: at(HOW_WAS_IT_LASTS_MS + 60_000) }];
    expect(getHowWasItDraw(watched, NOW)).toBeNull();
  });

  it("never falls back to an older draw when the newest is too fresh", () => {
    const watched = [
      { drawEventId: "fresh", drawn_at: at(HOUR) },
      { drawEventId: "yesterday", drawn_at: at(24 * HOUR) },
    ];
    expect(getHowWasItDraw(watched, NOW)).toBeNull();
  });

  it("asks nothing of an empty or unreadable list", () => {
    expect(getHowWasItDraw([], NOW)).toBeNull();
    expect(getHowWasItDraw(null, NOW)).toBeNull();
    expect(getHowWasItDraw([{ drawEventId: "x", drawn_at: "not a date" }], NOW)).toBeNull();
  });
});

describe("dismissed draws", () => {
  afterEach(() => window.localStorage.clear());

  it("remembers a dismissal per account", () => {
    dismissHowWasIt("user-a", "draw-1");
    expect(readDismissedHowWasIt("user-a")).toEqual(["draw-1"]);
    expect(readDismissedHowWasIt("user-b")).toEqual([]);
  });

  it("keeps only the most recent dismissals", () => {
    for (let index = 0; index < 40; index += 1) dismissHowWasIt("user-a", `draw-${index}`);
    const saved = readDismissedHowWasIt("user-a");
    expect(saved).toHaveLength(30);
    expect(saved[0]).toBe("draw-39");
  });

  it("degrades to nothing remembered when storage is unreadable", () => {
    window.localStorage.setItem("movieBowl.howWasIt.dismissed.v1:user-a", "{not json");
    expect(readDismissedHowWasIt("user-a")).toEqual([]);
  });
});
