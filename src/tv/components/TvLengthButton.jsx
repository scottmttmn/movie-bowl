import { RUNTIME_FILTER_MAX_MINUTES } from "../../utils/drawSettings";
import { DEVICE_LENGTH_LIMITS } from "../../utils/deviceDrawSettings";
import { formatMinutes } from "../../utils/filterSummaries";

// The steps a press walks through, and the only values this TV may store.
const TV_LENGTH_STEPS = DEVICE_LENGTH_LIMITS;

function ClockGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="tv-theater-glyph" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

function describe(minutes) {
  if (minutes === 150) return "2½ hr";
  return formatMinutes(minutes);
}

export function nextTvLength(maxMinutes) {
  const current = Number(maxMinutes);
  if (!Number.isFinite(current) || current <= 0 || current >= RUNTIME_FILTER_MAX_MINUTES) return TV_LENGTH_STEPS[1];
  // A limit the phone set between the steps moves up to the next one, so a
  // press never makes the draw narrower than it was by surprise.
  const next = TV_LENGTH_STEPS.slice(1).find((step) => step > current);
  return next ?? RUNTIME_FILTER_MAX_MINUTES;
}

/**
 * The longest a drawn movie may run, on the television. One button rather
 * than a slider, because a remote has one gesture: each press walks Any,
 * 2 hr, 2½ hr, 3 hr and back to Any. It leaves the shortest length alone.
 * Off, it is the bare clock, like the curtain switch beside it; on, it lights
 * and names the limit.
 */
export default function TvLengthButton({ maxMinutes, isOverridden = false, onChange }) {
  const value = Number(maxMinutes);
  const isLimited = Number.isFinite(value) && value > 0 && value < RUNTIME_FILTER_MAX_MINUTES;
  const label = isLimited ? `Length up to ${describe(value)}` : "Length, any";
  return (
    <button
      type="button"
      aria-label={`${label}, change${isOverridden ? ", set on this TV" : ""}`}
      className="tv-theater-switch tv-length-button"
      data-on={isLimited ? "true" : undefined}
      data-tv-focusable
      onClick={() => onChange("runtimeMaxMinutes", nextTvLength(value))}
    >
      <ClockGlyph />
      {isLimited && <span className="tv-length-value">{describe(value)}</span>}
    </button>
  );
}
