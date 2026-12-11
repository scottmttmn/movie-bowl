import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import YearRecap from "../YearRecap";
import { buildYearRecap, recapYear } from "../../utils/yearRecap";

const december = new Date(2026, 11, 11);
const first = { drawn_at: "2026-01-01", title: "First", added_by_name: "Amy" };

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("seasonal bowl recap", () => {
  it("offers the same year in December and January, then retires it", () => {
    expect(recapYear(december)).toBe(2026);
    expect(recapYear(new Date(2027, 0, 31))).toBe(2026);
    expect(recapYear(new Date(2027, 1, 1))).toBeNull();
    expect(recapYear(new Date(2026, 10, 30))).toBeNull();
    expect(buildYearRecap([], december)).toBeNull();
  });

  it("uses local dates and counts rewatches, distinct genres per draw and named contributors", () => {
    const rows = [
      { ...first, drawn_at: "2026-12-31", added_by_name: "amy", runtime: 92, genres: ["Drama", "Drama"] },
      { ...first, drawn_at: "2026-12-02", starter_pack: "pack", genres: [{ name: "Comedy" }, { name: "Drama" }] },
      first,
      { drawn_at: new Date(2027, 0, 1).toISOString() },
      { drawn_at: new Date(2025, 11, 31, 23, 59).toISOString() },
      { drawn_at: "invalid" },
    ];
    const summary = buildYearRecap(rows, new Date(2027, 0, 2));
    expect(summary.movies).toEqual([first, rows[1], rows[0]]);
    expect(summary).toMatchObject({
      month: "December", duration: "1h 32m", timed: 1, genre: "Drama", through: "Dec 31",
      contributors: [{ label: "Amy", count: 2 }],
    });
    expect(summary.favorites).toHaveLength(2);
    expect(buildYearRecap(rows, december).movies).toHaveLength(2);
  });

  it("updates after new draws and handles a single custom movie without metadata", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(december);
    const { rerender } = render(<YearRecap watched={[]} />);
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<YearRecap watched={[{ title: "Custom", drawn_at: first.drawn_at }]} />);
    const banner = screen.getByText(/Your 2026 recap/);
    fireEvent.click(banner);
    expect(screen.getByText("First pick of the year: Custom")).toBeTruthy();
    expect(screen.getByText(/See your ticket/)).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(banner);
  });
});
