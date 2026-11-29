import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TvLengthButton from "../TvLengthButton";
import { nextTvLength } from "../../utils/tvLength";

describe("TvLengthButton", () => {
  it("is the bare clock with no limit, and a press sets two hours", () => {
    const onChange = vi.fn();
    render(<TvLengthButton maxMinutes={500} onChange={onChange} />);
    const button = screen.getByRole("button", { name: "Length, any, change" });
    expect(button).not.toHaveAttribute("data-on");
    expect(button).toHaveTextContent("");
    expect(button).toHaveAttribute("data-tv-focusable");
    fireEvent.click(button);
    expect(onChange).toHaveBeenCalledWith("runtimeMaxMinutes", 120);
  });

  it("lights and names the limit once one is set", () => {
    render(<TvLengthButton maxMinutes={150} isOverridden onChange={vi.fn()} />);
    const button = screen.getByRole("button", { name: "Length up to 2½ hr, change, set on this TV" });
    expect(button).toHaveAttribute("data-on", "true");
    expect(button).toHaveTextContent("2½ hr");
  });

  it("walks Any, 2, 2½, 3 hours and back to Any", () => {
    expect([500, 120, 150, 180].map(nextTvLength)).toEqual([120, 150, 180, 500]);
  });

  it("moves a limit set between the steps up, never down", () => {
    expect(nextTvLength(135)).toBe(150);
    expect(nextTvLength(90)).toBe(120);
    expect(nextTvLength(200)).toBe(500);
    // Zero means no limit to the draw, so it starts the walk like Any does.
    expect(nextTvLength(0)).toBe(120);
  });

  it("skips steps under the account's shortest length, so the range never turns over", () => {
    expect([500, 150, 180].map((max) => nextTvLength(max, 150))).toEqual([150, 180, 500]);
    expect([500, 180].map((max) => nextTvLength(max, 180))).toEqual([180, 500]);
    // Nothing on the button is long enough: it stays at Any.
    expect(nextTvLength(500, 200)).toBe(500);
  });

  it("passes the shortest length through to the walk", () => {
    const onChange = vi.fn();
    render(<TvLengthButton maxMinutes={500} minMinutes={150} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Length, any, change" }));
    expect(onChange).toHaveBeenCalledWith("runtimeMaxMinutes", 150);
  });

  it("names a phone's in-between limit as it is", () => {
    render(<TvLengthButton maxMinutes={135} onChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Length up to 2 hr 15 min, change" })).toBeInTheDocument();
  });
});
