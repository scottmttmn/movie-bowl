import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import RatingRangeLadder from "../RatingRangeLadder";

const ALL = ["G", "PG", "PG-13", "R", "NC-17"];

function renderLadder(props = {}) {
  const onChange = vi.fn();
  const onToggleUnknown = vi.fn();
  const view = render(
    <RatingRangeLadder
      selectedRatings={ALL}
      includeUnknown
      onChange={onChange}
      onToggleUnknown={onToggleUnknown}
      {...props}
    />
  );
  return { ...view, onChange, onToggleUnknown };
}

describe("RatingRangeLadder", () => {
  it("moves the ceiling and the floor as a range", () => {
    const { onChange } = renderLadder();
    fireEvent.change(screen.getByRole("slider", { name: "Highest rating" }), { target: { value: "2" } });
    expect(onChange).toHaveBeenLastCalledWith(["G", "PG", "PG-13"]);
    fireEvent.change(screen.getByRole("slider", { name: "Lowest rating" }), { target: { value: "1" } });
    expect(onChange).toHaveBeenLastCalledWith(["PG", "PG-13", "R", "NC-17"]);
  });

  it("never lets the floor pass the ceiling", () => {
    const { onChange } = renderLadder({ selectedRatings: ["G", "PG"] });
    fireEvent.change(screen.getByRole("slider", { name: "Lowest rating" }), { target: { value: "3" } });
    expect(onChange).toHaveBeenLastCalledWith(["PG"]);
  });

  it("names the top step for what it holds and toggles unrated titles", () => {
    const { onToggleUnknown } = renderLadder();
    expect(screen.getByRole("slider", { name: "Highest rating" })).toHaveAttribute("aria-valuetext", "R or NC-17");
    fireEvent.click(screen.getByRole("button", { name: "Unrated" }));
    expect(onToggleUnknown).toHaveBeenCalledWith(false);
  });

  it("lights the stacks inside the range and greys the rest", () => {
    const { container } = renderLadder({
      selectedRatings: ["G", "PG"],
      counts: { G: 1, PG: 2, "PG-13": 1, R: 3, unknown: 1 },
    });
    const stacks = container.querySelectorAll(".rating-ladder-stack");
    expect(stacks[1].querySelectorAll(".is-in")).toHaveLength(2);
    expect(stacks[3].querySelectorAll(".runtime-range-dot")).toHaveLength(3);
    expect(stacks[3].querySelectorAll(".is-in")).toHaveLength(0);
    expect(container.querySelectorAll(".is-unknown.is-in")).toHaveLength(1);
  });
});
