import { RUNTIME_FILTER_MAX_MINUTES } from "../../utils/drawSettings";
import { describeTvLength, nextTvLength } from "../utils/tvLength";

function ClockGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="tv-theater-glyph" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

/**
 * The longest a drawn movie may run, on the television. One button rather
 * than a slider, because a remote has one gesture: each press walks Any,
 * 2 hr, 2½ hr, 3 hr and back to Any. It leaves the shortest length alone.
 * Off, it is the bare clock, like the curtain switch beside it; on, it lights
 * and names the limit.
 */
export default function TvLengthButton({ maxMinutes, minMinutes = 0, isOverridden = false, onChange }) {
  const value = Number(maxMinutes);
  const isLimited = Number.isFinite(value) && value > 0 && value < RUNTIME_FILTER_MAX_MINUTES;
  const label = isLimited ? `Length up to ${describeTvLength(value)}` : "Length, any";
  return (
    <button
      type="button"
      aria-label={`${label}, change${isOverridden ? ", set on this TV" : ""}`}
      className="tv-theater-switch tv-length-button"
      data-on={isLimited ? "true" : undefined}
      data-tv-focusable
      onClick={() => onChange("runtimeMaxMinutes", nextTvLength(value, minMinutes))}
    >
      <ClockGlyph />
      {isLimited && <span className="tv-length-value">{describeTvLength(value)}</span>}
    </button>
  );
}
