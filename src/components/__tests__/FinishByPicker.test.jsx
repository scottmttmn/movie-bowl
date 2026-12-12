import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import FinishByPicker from "../FinishByPicker";

const at = (hours, minutes) => new Date(2026, 0, 15, hours, minutes).getTime();
const NOW = at(20, 5);

describe("FinishByPicker", () => {
  it("offers Any and the next half hours, with Any pressed when nothing limits the length", () => {
    const onChange = vi.fn();
    render(<FinishByPicker now={NOW} endsAt={null} onChange={onChange} />);
    const group = screen.getByRole("group", { name: "Finish by" });
    expect(group).toHaveTextContent("Any10:0010:3011:0011:30");
    expect(screen.getByRole("button", { name: "Finish by any time" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Finish by 10:30" }));
    expect(onChange).toHaveBeenCalledWith(at(22, 30));
  });

  it("shows a length that ends between the half hours as its own time, pressed", () => {
    const onChange = vi.fn();
    render(<FinishByPicker now={NOW} endsAt={at(22, 5)} onChange={onChange} />);
    expect(screen.getByRole("button", { name: "Finish by 10:05" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: "Finish by 10:00" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Finish by any time" }));
    expect(onChange).toHaveBeenCalledWith(null);
  });
});
