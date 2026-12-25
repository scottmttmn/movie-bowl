import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AboutDrawDemo from "../AboutDrawDemo";

const getStage = () => document.querySelector(".draw-reveal-stage");
const startDraw = () =>
  fireEvent.click(screen.getByRole("button", { name: /draw tonight's movie/i }));

function finishDraw() {
  // In steps, because each phase of the reveal schedules what it plays next.
  for (let step = 0; step < 100 && getStage(); step += 1) {
    act(() => {
      vi.advanceTimersByTime(100);
    });
  }
}

describe("AboutDrawDemo", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("presents the sample bowl before anything is drawn", () => {
    render(<AboutDrawDemo />);

    expect(screen.getByRole("button", { name: /draw tonight's movie/i })).toBeInTheDocument();
    expect(screen.getByText("75 movies")).toBeInTheDocument();
    expect(screen.getByText("You · 47")).toBeInTheDocument();
    expect(screen.getByText("Maya · 28")).toBeInTheDocument();
    expect(getStage()).toBeNull();
  });

  it("plays the app's own reveal, a pile per person, and lands on who was drawn", () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random")
      .mockReturnValueOnce(0.6)
      .mockReturnValueOnce(0.1);
    render(<AboutDrawDemo />);

    startDraw();
    expect(getStage()).toHaveAttribute("data-stage", "people");
    const names = [...document.querySelectorAll(".draw-reveal-card-name")].map((node) => node.textContent);
    expect(names).toEqual(["You", "Maya"]);

    while (getStage().dataset.phase !== "land") {
      act(() => {
        vi.advanceTimersByTime(50);
      });
    }
    expect(document.querySelector(".draw-reveal-card.is-chosen")).toHaveTextContent("Maya");

    finishDraw();
    expect(getStage()).toBeNull();
    expect(screen.getByText("Arrival")).toBeInTheDocument();
    expect(screen.getByText("From Maya's picks")).toBeInTheDocument();
    expect(screen.getByText("Arrival was drawn from Maya's picks.")).toBeInTheDocument();
  });

  it("runs one draw at a time and then offers another", () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.1);
    render(<AboutDrawDemo />);

    startDraw();
    startDraw();
    expect(document.querySelectorAll(".draw-reveal-stage")).toHaveLength(1);
    finishDraw();

    expect(screen.getByText("Moonlight")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /draw again/i }));
    finishDraw();
    expect(screen.getByText("The Nice Guys")).toBeInTheDocument();
  });
});
