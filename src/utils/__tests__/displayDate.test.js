import { describe, expect, it } from "vitest";
import { formatShortDate } from "../displayDate";

const now = new Date("2026-12-21T12:00:00");

describe("formatShortDate", () => {
  it("leaves the year off a date from this year", () => {
    expect(formatShortDate("2026-12-19", { now })).toBe("Dec 19");
  });

  it("names the year of an older date", () => {
    expect(formatShortDate("2025-12-19", { now })).toBe("Dec 19, 2025");
  });

  it("keeps a bare day on its own day", () => {
    expect(formatShortDate("2026-01-01", { now })).toBe("Jan 1");
  });

  it("answers nothing for a missing or unreadable date", () => {
    expect(formatShortDate(null, { now })).toBeNull();
    expect(formatShortDate("not a date", { now })).toBeNull();
  });
});
