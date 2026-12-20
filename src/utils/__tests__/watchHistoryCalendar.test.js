import { describe, expect, it } from "vitest";
import { getWatchedDate } from "../watchHistoryTimeline";
import {
  formatWatchedTime,
  getCalendarWeeks,
  getLatestWatchedMonth,
  getMonthBounds,
  getMonthCounts,
  getMonthRows,
  getPickerYears,
  getWatchedMinutes,
  resolveMonth,
  stepMonth, isCustomTitle } from "../watchHistoryCalendar";

const row = (id, watchedOn, runtime = null) => ({ id, runtime, watchedDate: getWatchedDate(watchedOn) });
const TODAY = new Date(2026, 11, 16, 20);

describe("watchHistoryCalendar", () => {
  it("lays a month out in Sunday-first weeks and leaves off the weeks still to come", () => {
    const weeks = getCalendarWeeks({ year: 2026, month: 11 }, TODAY);

    // December 2026 starts on a Tuesday; the 20th onward has not happened.
    expect(weeks).toHaveLength(3);
    expect(weeks[0].map((cell) => cell?.day ?? null)).toEqual([null, null, 1, 2, 3, 4, 5]);
    expect(weeks[2].map((cell) => cell.day)).toEqual([13, 14, 15, 16, 17, 18, 19]);
    expect(weeks[2][3]).toEqual({ day: 16, dateKey: "2026-12-16", isToday: true, isFuture: false });
    expect(weeks[2][4].isFuture).toBe(true);
  });

  it("keeps every week of a month already over", () => {
    const weeks = getCalendarWeeks({ year: 2026, month: 10 }, TODAY);
    expect(weeks).toHaveLength(5);
    expect(weeks.at(-1).map((cell) => cell?.day ?? null)).toEqual([29, 30, null, null, null, null, null]);
    expect(weeks.flat().some((cell) => cell?.isToday || cell?.isFuture)).toBe(false);
  });

  it("bounds the months from the oldest watched to this one, never the future", () => {
    const rows = [row(1, "2026-11-08"), row(2, "2024-03-02"), row(3, "2027-01-05"), { id: 4 }];
    const bounds = getMonthBounds(rows, TODAY);

    expect(bounds).toEqual({ oldest: { year: 2024, month: 2 }, newest: { year: 2026, month: 11 } });
    expect(getMonthBounds([], TODAY)).toEqual({ oldest: { year: 2026, month: 11 }, newest: { year: 2026, month: 11 } });
    expect(getPickerYears(bounds)).toEqual([2026, 2025, 2024]);
  });

  it("opens on this month and keeps a chosen month between the bounds", () => {
    const bounds = getMonthBounds([row(1, "2026-03-08")], TODAY);

    expect(resolveMonth(null, bounds)).toEqual({ year: 2026, month: 11 });
    expect(resolveMonth({ year: 2026, month: 5 }, bounds)).toEqual({ year: 2026, month: 5 });
    expect(resolveMonth({ year: 2025, month: 5 }, bounds)).toEqual({ year: 2026, month: 2 });
    expect(resolveMonth({ year: 2027, month: 0 }, bounds)).toEqual({ year: 2026, month: 11 });
  });

  it("finds the last month something was watched, for a viewer", () => {
    expect(getLatestWatchedMonth([row(1, "2026-03-08"), row(2, "2026-09-01")], TODAY)).toEqual({ year: 2026, month: 8 });
    // A date typed into the future still lands on this month, not past it.
    expect(getLatestWatchedMonth([row(1, "2027-02-01")], TODAY)).toEqual({ year: 2026, month: 11 });
    expect(getLatestWatchedMonth([], TODAY)).toEqual({ year: 2026, month: 11 });
  });

  it("steps across a year boundary", () => {
    expect(stepMonth({ year: 2026, month: 0 }, -1)).toEqual({ year: 2025, month: 11 });
    expect(stepMonth({ year: 2025, month: 11 }, 1)).toEqual({ year: 2026, month: 0 });
  });

  it("counts each month's movies and the time they took", () => {
    const rows = [row(1, "2026-11-08", 145), row(2, "2026-11-06", 111), row(3, "2026-10-30"), row(4, "2026-11-01", null)];

    expect(getMonthRows(rows, { year: 2026, month: 10 }).map((movie) => movie.id)).toEqual([1, 2, 4]);
    expect(Object.fromEntries(getMonthCounts(rows))).toEqual({ "2026-10": 3, "2026-9": 1 });
    expect(getWatchedMinutes(getMonthRows(rows, { year: 2026, month: 10 }))).toBe(256);
    expect(formatWatchedTime(256)).toBe("4h");
    expect(formatWatchedTime(45)).toBe("45m");
    // Custom titles have no runtime, so a month of them claims no time at all.
    expect(formatWatchedTime(0)).toBeNull();
  });
  it("calls a title custom by its missing TMDB id, never by missing artwork", () => {
    expect(isCustomTitle({ tmdb_id: -4, poster_path: null })).toBe(true);
    expect(isCustomTitle({ tmdb_id: null })).toBe(true);
    expect(isCustomTitle({ tmdb_id: 655, poster_path: null })).toBe(false);
  });
});
