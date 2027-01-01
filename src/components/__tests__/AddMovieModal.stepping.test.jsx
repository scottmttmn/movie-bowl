import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import AddMovieModal from "../AddMovieModal";

// Stepping through the strip a sheet was opened from: ← → and a swipe move
// to the card beside this one, and nothing else is disturbed on the way.
const strip = ["Arrival", "Heat", "Sicario"].map((title, i) => ({ id: `m${i}`, title, poster_path: `/p${i}.jpg` }));

function Harness({ start = 1, onStepSpy = () => {}, ...props }) {
  const [index, setIndex] = useState(start);
  return (
    <AddMovieModal
      movie={strip[index]}
      onClose={vi.fn()}
      showWhereToWatch={false}
      position={{ index, count: strip.length }}
      neighbors={{ prev: strip[index - 1], next: strip[index + 1] }}
      onStep={(direction) => {
        onStepSpy(direction);
        setIndex((current) => current + direction);
      }}
      {...props}
    />
  );
}

const heading = () => screen.getByRole("heading", { level: 2 }).textContent;

function swipe(dx, dy = 0) {
  const target = screen.getByRole("heading", { level: 2 });
  fireEvent.touchStart(target, { touches: [{ clientX: 200, clientY: 300 }] });
  fireEvent.touchMove(target, { touches: [{ clientX: 200 + dx / 2, clientY: 300 + dy / 2 }] });
  fireEvent.touchMove(target, { touches: [{ clientX: 200 + dx, clientY: 300 + dy }] });
  fireEvent.touchEnd(target, { touches: [] });
}

describe("AddMovieModal stepping", () => {
  afterEach(() => {
    cleanup();
  });

  it("steps with the arrow keys and stops at either end", () => {
    render(<Harness />);
    expect(heading()).toBe("Heat");
    expect(screen.getByRole("img", { name: "2 of 3" })).toBeInTheDocument();
    // The dots say where you are; the label they replace would say it twice.
    expect(screen.queryByText("Movie details")).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(heading()).toBe("Sicario");
    expect(screen.getByRole("button", { name: "Next movie" })).toBeDisabled();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(heading()).toBe("Sicario");

    fireEvent.keyDown(window, { key: "ArrowLeft" });
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(heading()).toBe("Arrival");
    expect(screen.getByRole("button", { name: "Previous movie" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next movie" }));
    expect(heading()).toBe("Heat");
  });

  it("leaves the arrow keys to typing, to a dialog on top, and to shortcuts", () => {
    const onStepSpy = vi.fn();
    render(
      <>
        <Harness onStepSpy={onStepSpy} onEditNote={vi.fn()} />
        <div role="dialog" aria-label="Remove it?"><button type="button">Keep it</button></div>
      </>
    );
    fireEvent.click(screen.getByRole("button", { name: /Add a comment/ }));
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "ArrowRight" });
    fireEvent.keyDown(screen.getByRole("button", { name: "Keep it" }), { key: "ArrowRight" });
    fireEvent.keyDown(window, { key: "ArrowRight", metaKey: true });
    expect(onStepSpy).not.toHaveBeenCalled();
    expect(heading()).toBe("Heat");
  });

  it("holds its movie while a comment is being written", () => {
    render(<Harness onEditNote={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Add a comment/ }));
    expect(screen.getByRole("button", { name: "Next movie" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next movie" }));
    expect(heading()).toBe("Heat");

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Next movie" }));
    expect(heading()).toBe("Sicario");
  });

  it("holds its movie while your own comment on a watched one is being written", () => {
    render(<Harness personalComment={{ entryId: "e1", note: null, onSave: vi.fn() }} />);
    fireEvent.click(screen.getByRole("button", { name: /Add a comment|Add your comment|comment/i }));
    expect(screen.getByRole("button", { name: "Next movie" })).toBeDisabled();
  });

  it("steps on a sideways swipe, not on a scroll or a short drag", () => {
    render(<Harness />);
    swipe(-30);
    expect(heading()).toBe("Heat");
    swipe(-140, 120);
    expect(heading()).toBe("Heat");
    swipe(-140);
    expect(heading()).toBe("Sicario");
    // Past the end a swipe gives a little and settles back.
    swipe(-300);
    expect(heading()).toBe("Sicario");
    swipe(140);
    expect(heading()).toBe("Heat");
  });

  it("slides the neighbour's poster in while the finger is down", () => {
    const { container } = render(<Harness />);
    const target = screen.getByRole("heading", { level: 2 });
    fireEvent.touchStart(target, { touches: [{ clientX: 200, clientY: 300 }] });
    fireEvent.touchMove(target, { touches: [{ clientX: 150, clientY: 300 }] });
    fireEvent.touchMove(target, { touches: [{ clientX: 100, clientY: 300 }] });
    const peek = container.querySelector(".sheet-step-peek img");
    expect(peek.getAttribute("src")).toContain("/p2.jpg");
    fireEvent.touchCancel(target);
    expect(container.querySelector(".sheet-step-peek")).toBeNull();
    expect(heading()).toBe("Heat");
  });

  it("is an ordinary sheet without a strip, or with a strip of one", () => {
    const { rerender } = render(<AddMovieModal movie={strip[0]} onClose={vi.fn()} showWhereToWatch={false} />);
    expect(screen.getByText("Movie details")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Next movie" })).not.toBeInTheDocument();

    const onStep = vi.fn();
    rerender(
      <AddMovieModal movie={strip[0]} onClose={vi.fn()} showWhereToWatch={false} onStep={onStep} position={{ index: 0, count: 1 }} />
    );
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(onStep).not.toHaveBeenCalled();
    expect(screen.queryByRole("img", { name: "1 of 1" })).not.toBeInTheDocument();
  });

  it("holds still while something plays over it", () => {
    const onStepSpy = vi.fn();
    render(<Harness onStepSpy={onStepSpy} isObscured />);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(onStepSpy).not.toHaveBeenCalled();
  });

  it("heads a history's sheet with the day, and dots only a day with several", () => {
    const day = { label: "Sat, Dec 12", index: 1, count: 2 };
    const movie = { ...strip[1], watched_on: "2026-12-12" };
    const { rerender } = render(<Harness movie={movie} position={{ index: 1, count: 3, day }} />);
    expect(screen.getByText("Sat, Dec 12")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "2 of 2 that day" })).toBeInTheDocument();
    // The heading has the date, so the line under the title does not repeat it.
    expect(screen.queryByText(/^Watched /)).not.toBeInTheDocument();

    rerender(<Harness movie={movie} position={{ index: 1, count: 3, day: { ...day, index: 0, count: 1 } }} />);
    expect(screen.queryByRole("img", { name: /that day/ })).not.toBeInTheDocument();
  });
});
