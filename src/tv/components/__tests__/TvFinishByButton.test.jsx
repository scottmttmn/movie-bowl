import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TvFinishByButton from "../TvFinishByButton";

const at = (hours, minutes) => new Date(2026, 0, 15, hours, minutes).getTime();
const NOW = at(20, 5);

describe("TvFinishByButton", () => {
  it("is the bare flag with no limit, and a press picks the first half hour", () => {
    const onChange = vi.fn();
    render(<TvFinishByButton now={NOW} endsAt={null} onChange={onChange} />);
    const button = screen.getByRole("button", { name: "Finish by any time, change" });
    expect(button).not.toHaveAttribute("data-on");
    expect(button).toHaveTextContent("");
    expect(button).toHaveAttribute("data-tv-focusable");
    fireEvent.click(button);
    expect(onChange).toHaveBeenCalledWith(at(22, 0));
  });

  it("lights and names the time, and walks on to the next half hour", () => {
    const onChange = vi.fn();
    render(<TvFinishByButton now={NOW} endsAt={at(22, 30)} onChange={onChange} />);
    const button = screen.getByRole("button", { name: "Finish by 10:30, change" });
    expect(button).toHaveAttribute("data-on", "true");
    expect(button).toHaveTextContent("10:30");
    fireEvent.click(button);
    expect(onChange).toHaveBeenCalledWith(at(23, 0));
  });

  it("goes back to no time after the last half hour", () => {
    const onChange = vi.fn();
    render(<TvFinishByButton now={NOW} endsAt={at(23, 30)} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Finish by 11:30, change" }));
    expect(onChange).toHaveBeenCalledWith(null);
  });
});
