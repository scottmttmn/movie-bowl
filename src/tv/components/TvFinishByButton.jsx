import FinishFlagGlyph from "../../components/FinishFlagGlyph";
import { formatFinishTime, nextFinishBy } from "../../utils/finishBy";

/**
 * When tonight's movie has to be over, on the television. One button rather
 * than the phone's row of times, because a remote has one gesture: each press
 * walks the next half hours and back to none (utils/finishBy.js). Off, it is
 * the bare flag, like the curtain switch beside it; on, it lights and names
 * the time. `endsAt` is when the limit in force runs out, so an account's
 * saved Length shows here as the time it would end. The walk follows only the
 * time chosen here (`chosenEndsAt`): starting from a saved length could leave
 * it past every half hour on offer, and the button could never pick one.
 */
export default function TvFinishByButton({ now, endsAt = null, chosenEndsAt = null, onChange }) {
  const label = endsAt ? `Finish by ${formatFinishTime(endsAt)}` : "Finish by any time";
  return (
    <button
      type="button"
      aria-label={`${label}, change`}
      className="tv-theater-switch tv-finish-by-button"
      data-on={endsAt ? "true" : undefined}
      data-tv-focusable
      onClick={() => onChange(nextFinishBy(now, chosenEndsAt))}
    >
      <FinishFlagGlyph className="tv-theater-glyph" />
      {endsAt && <span className="tv-finish-by-value">{formatFinishTime(endsAt)}</span>}
    </button>
  );
}
