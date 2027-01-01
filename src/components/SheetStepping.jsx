import { getPosterUrl } from "../utils/getPosterUrl";
import { getDotWindow } from "../utils/sheetStepping";

// Where this movie sits in the strip it was opened from. The dots replace the
// sheet's "Movie details" label rather than adding a line of their own.
export function SheetPositionDots({ index, count }) {
  return (
    <div className="sheet-step-dots" role="img" aria-label={`${index + 1} of ${count}`}>
      {getDotWindow(index, count).map((dot) => (
        <span
          key={dot.index}
          className={`sheet-step-dot${dot.current ? " is-current" : ""}${dot.edge ? " is-edge" : ""}`}
        />
      ))}
    </div>
  );
}

// A history steps through days, so the day is what says where you are; dots
// under it only on a day that holds more than one movie.
export function SheetPositionDay({ label, index, count }) {
  return (
    <div className="sheet-step-day">
      <span key={label} className="sheet-step-day-label">{label}</span>
      {count > 1 && (
        <span className="flex items-center gap-1.5" role="img" aria-label={`${index + 1} of ${count} that day`}>
          {getDotWindow(index, count).map((dot) => (
            <span key={dot.index} className={`sheet-step-dot${dot.current ? " is-current" : ""}${dot.edge ? " is-edge" : ""}`} />
          ))}
        </span>
      )}
    </div>
  );
}

// Beside the sheet on a wide screen, where a pointer has no swipe. At an end
// of the strip the button stays put, dimmed, so the sheet does not shift.
export function SheetStepButton({ direction, disabled, onStep }) {
  const isPrev = direction < 0;
  return (
    <button
      type="button"
      className={`sheet-step-button ${isPrev ? "sheet-step-button-prev" : "sheet-step-button-next"}`}
      aria-label={isPrev ? "Previous movie" : "Next movie"}
      disabled={disabled}
      onClick={() => onStep(direction)}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d={isPrev ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
      </svg>
    </button>
  );
}

// The neighbour's poster, sliding in from the edge the finger pulls away from.
export function SheetStepPeek({ movie, dragX }) {
  if (!movie || !dragX) return null;
  const posterUrl = movie.poster_path ? getPosterUrl(movie, "w342") : null;
  return (
    <div
      aria-hidden="true"
      className="sheet-step-peek"
      style={{ [dragX < 0 ? "left" : "right"]: "100%", transform: `translateX(${dragX}px)` }}
    >
      {posterUrl ? <img src={posterUrl} alt="" /> : <span>{movie.title}</span>}
    </div>
  );
}
