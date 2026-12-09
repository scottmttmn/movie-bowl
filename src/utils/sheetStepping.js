// Stepping through a strip from a movie's sheet: the parts that need no DOM
// event of their own, so the gesture and the dots can be tested directly.

// How far a finger has to travel before the sheet takes it as a step.
export const SHEET_STEP_DISTANCE = 70;
// Past either end of the strip the sheet gives, but only this much.
export const SHEET_EDGE_RESISTANCE = 0.2;
export const SHEET_MAX_DOTS = 7;

// Arrow keys belong to whatever is taking text, and to any other dialog
// stacked over the sheet -- a confirm that has focus must not have the movie
// change underneath it.
export function isStepKeyForSheet(event, sheet) {
  if (!event || event.defaultPrevented) return false;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return false;
  const target = event.target;
  if (target && typeof target.closest === "function") {
    if (target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return false;
    const dialog = target.closest("[role='dialog'], [role='alertdialog']");
    if (dialog && dialog !== sheet) return false;
  }
  return true;
}

// The first few pixels decide whether a touch is a swipe or a scroll; a
// diagonal leaning sideways still reads as the scroll it usually is.
export function getGestureAxis(dx, dy) {
  if (Math.hypot(dx, dy) <= 10) return null;
  return Math.abs(dx) > Math.abs(dy) * 1.4 ? "x" : "y";
}

export function getDragOffset(dx, { canPrev, canNext }) {
  const blocked = (dx > 0 && !canPrev) || (dx < 0 && !canNext);
  return blocked ? dx * SHEET_EDGE_RESISTANCE : dx;
}

// -1 for the previous movie, 1 for the next, 0 to settle back.
export function getStepFromDrag(offset, { canPrev, canNext }) {
  if (offset <= -SHEET_STEP_DISTANCE && canNext) return 1;
  if (offset >= SHEET_STEP_DISTANCE && canPrev) return -1;
  return 0;
}

// Seven dots at most. The window slides with the current one, and a dot at an
// end of the window shrinks while the strip goes on past it.
export function getDotWindow(index, count, max = SHEET_MAX_DOTS) {
  if (!(count > 0)) return [];
  const start = Math.min(Math.max(index - Math.floor(max / 2), 0), Math.max(count - max, 0));
  const end = Math.min(start + max, count);
  const dots = [];
  for (let i = start; i < end; i += 1) {
    dots.push({
      index: i,
      current: i === index,
      edge: (i === start && start > 0) || (i === end - 1 && end < count),
    });
  }
  return dots;
}
