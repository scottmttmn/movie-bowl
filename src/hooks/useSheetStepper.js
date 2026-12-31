import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  getDragOffset,
  getGestureAxis,
  getStepFromDrag,
  isStepKeyForSheet,
} from "../utils/sheetStepping";

// A swipe that starts on something that scrolls sideways, or on a trailer,
// belongs to it rather than to the sheet.
function startsInSidewaysScroller(node, stop) {
  for (let el = node; el && el !== stop; el = el.parentElement) {
    if (el.tagName === "IFRAME" || el.tagName === "INPUT" || el.tagName === "TEXTAREA") return true;
    if (el.scrollWidth > el.clientWidth + 1) {
      const overflowX = window.getComputedStyle(el).overflowX;
      if (overflowX === "auto" || overflowX === "scroll") return true;
    }
  }
  return false;
}

// Moves a sheet through the strip it was opened from: arrow keys anywhere the
// sheet has them, a horizontal swipe on the sheet itself. `onStep(-1 | 1)` is
// only asked for a neighbour that exists. `paused` keeps the controls where
// they are but lets nothing step, for a sheet busy with its own movie.
export default function useSheetStepper({ onStep, position, disabled = false, paused = false }) {
  const enabled = Boolean(onStep && position && position.count > 1 && !disabled);
  const canPrev = enabled && !paused && position.index > 0;
  const canNext = enabled && !paused && position.index < position.count - 1;
  const [dragX, setDragX] = useState(0);
  // Which side the movie on screen came in from, for its entrance.
  const [enteredFrom, setEnteredFrom] = useState(0);
  const sheetRef = useRef(null);
  const touch = useRef(null);
  const latest = useRef({ canPrev, canNext, onStep });
  // In layout effects, so a key pressed the moment a movie appears steps from
  // that movie rather than from the one before it.
  useLayoutEffect(() => {
    latest.current = { canPrev, canNext, onStep };
  });

  const step = (dir) => {
    const { canPrev: prev, canNext: next, onStep: go } = latest.current;
    if (dir < 0 ? !prev : !next) return;
    setEnteredFrom(dir);
    go(dir);
  };
  const stepRef = useRef(step);
  useLayoutEffect(() => {
    stepRef.current = step;
  });

  useEffect(() => {
    if (!enabled) return undefined;
    const handleKeyDown = (event) => {
      if (!isStepKeyForSheet(event, sheetRef.current)) return;
      event.preventDefault();
      stepRef.current(event.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [enabled]);

  const endTouch = () => {
    const start = touch.current;
    touch.current = null;
    if (!start || start.axis !== "x") return;
    setDragX(0);
    const dir = getStepFromDrag(start.offset, latest.current);
    if (dir) step(dir);
  };

  const surfaceProps = enabled
    ? {
      ref: sheetRef,
      onTouchStart: (event) => {
        if (event.touches.length !== 1 || startsInSidewaysScroller(event.target, event.currentTarget)) {
          touch.current = null;
          return;
        }
        const point = event.touches[0];
        touch.current = { x: point.clientX, y: point.clientY, axis: null, offset: 0 };
      },
      onTouchMove: (event) => {
        const start = touch.current;
        if (!start) return;
        if (event.touches.length !== 1) {
          touch.current = null;
          setDragX(0);
          return;
        }
        const point = event.touches[0];
        const dx = point.clientX - start.x;
        if (!start.axis) start.axis = getGestureAxis(dx, point.clientY - start.y);
        if (start.axis !== "x") return;
        start.offset = getDragOffset(dx, latest.current);
        setDragX(start.offset);
      },
      onTouchEnd: endTouch,
      onTouchCancel: () => {
        touch.current = null;
        setDragX(0);
      },
    }
    : { ref: sheetRef };

  return {
    enabled,
    canPrev,
    canNext,
    dragX: enabled ? dragX : 0,
    step,
    surfaceProps,
    enterClass: enabled && enteredFrom ? (enteredFrom > 0 ? "sheet-step-enter-next" : "sheet-step-enter-prev") : "",
  };
}
