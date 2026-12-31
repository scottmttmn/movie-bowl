import { fireEvent, render } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { describe, expect, it, vi } from "vitest";
import useSheetStepper from "../useSheetStepper";

function Sheet({ position, onStep }) {
  const { surfaceProps } = useSheetStepper({ onStep, position });
  return <div {...surfaceProps} role="dialog" aria-label={`Movie ${position.index}`} />;
}

// Runs once the new movie is in the document and before React's passive
// effects, which is where a key pressed on a busy device can land.
function PressAsItLands({ position, onStep }) {
  useLayoutEffect(() => {
    if (position.index === 1) fireEvent.keyDown(window, { key: "ArrowLeft" });
  }, [position.index]);
  return <Sheet position={position} onStep={onStep} />;
}

describe("useSheetStepper", () => {
  it("steps from the movie on screen, however soon the key comes", () => {
    const onStep = vi.fn();
    const { rerender } = render(<PressAsItLands position={{ index: 0, count: 3 }} onStep={onStep} />);
    rerender(<PressAsItLands position={{ index: 1, count: 3 }} onStep={onStep} />);
    expect(onStep).toHaveBeenCalledExactlyOnceWith(-1);
  });
});
