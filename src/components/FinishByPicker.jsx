import FinishFlagGlyph from "./FinishFlagGlyph";
import { finishByChoices, formatFinishTime } from "../utils/finishBy";

/**
 * When tonight's movie has to be over: Any, or one of the next half hours.
 * It is the Length filter's longest end read off the clock (utils/finishBy.js),
 * so `endsAt` is when the limit in force runs out, however it was set, and a
 * length that ends between the half hours shows in the row as its own time.
 */
export default function FinishByPicker({ now, endsAt = null, onChange, className = "" }) {
  const choices = finishByChoices(now, endsAt);
  return (
    <div
      role="group"
      aria-label="Finish by"
      className={`flex items-center gap-2 rounded-2xl border border-slate-800 bg-slate-900/60 p-2 ${className}`}
    >
      <span className={`shrink-0 pl-1 ${endsAt ? "text-rose-300" : "text-slate-500"}`}>
        <FinishFlagGlyph />
      </span>
      <div className="flex min-w-0 flex-1 gap-1">
        {[null, ...choices].map((choice) => {
          const isOn = choice === null ? endsAt === null : endsAt === choice;
          return (
            <button
              key={choice ?? "any"}
              type="button"
              aria-pressed={isOn}
              aria-label={choice === null ? "Finish by any time" : `Finish by ${formatFinishTime(choice)}`}
              onClick={() => onChange(choice)}
              className={`min-h-9 flex-1 rounded-full border px-1 text-sm font-semibold tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-800/60 ${isOn
                ? "border-rose-500 bg-rose-600/90 text-white"
                : "border-slate-700 text-slate-300 hover:border-slate-500"}`}
            >
              {choice === null ? "Any" : formatFinishTime(choice)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
