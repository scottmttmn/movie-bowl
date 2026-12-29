import BowlCountGlyph from "./BowlCountGlyph";
import SeenGlyph from "./SeenGlyph";
import { describeSkipSeen, SKIP_SEEN_FAILED, SKIP_SEEN_LABEL } from "../utils/skipSeen";

/**
 * With a friend here, whether the draw leaves out what someone in the room has
 * watched in the past year. It says how many, never which or who: everyone's
 * Watch History is their own.
 */
export default function SkipSeenToggle({ on, count = null, failed = false, onChange, onRetry, className = "" }) {
  return (
    <div className={className}>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={describeSkipSeen(on, count)}
        onClick={() => onChange(!on)}
        className="flex min-h-[3.35rem] w-full items-center gap-2 rounded-2xl border border-slate-800 bg-slate-900/60 p-2 text-left text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-800/60"
      >
        <span className={`shrink-0 pl-1 ${on ? "text-rose-300" : "text-slate-500"}`}><SeenGlyph /></span>
        <span className={`min-w-0 flex-1 ${on ? "text-slate-100" : "text-slate-300"}`}>{SKIP_SEEN_LABEL}</span>
        {on && !failed && (
          <span aria-hidden="true" data-testid="skip-seen-count" className="inline-flex shrink-0 items-center gap-1 text-rose-200">
            <BowlCountGlyph kind="movies" className="h-4 w-4" />
            {count ?? <span className="skeleton-block inline-block h-3 w-3 rounded" />}
          </span>
        )}
        <span
          aria-hidden="true"
          className={`relative mr-1 inline-block h-6 w-10 shrink-0 rounded-full transition ${on ? "bg-rose-600" : "bg-slate-700"}`}
        >
          <span className={`absolute top-1 h-4 w-4 rounded-full bg-white transition-all ${on ? "left-5" : "left-1"}`} />
        </span>
      </button>
      {on && failed && (
        <div role="alert" className="status-warning mt-2 flex items-center justify-between gap-3 rounded-2xl px-3 py-2 text-sm">
          <span>{SKIP_SEEN_FAILED}</span>
          <button type="button" className="btn btn-secondary shrink-0" onClick={onRetry}>Try again</button>
        </div>
      )}
    </div>
  );
}
