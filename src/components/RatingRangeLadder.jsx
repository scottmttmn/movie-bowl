import { RATING_LADDER, getRatingRange, getRatingsInRange } from "../utils/movieRatings";

// The Rating filter: four steps, G to R+, with a floor and a ceiling. Two
// overlaid native range inputs carry the keyboard, touch and screen-reader
// behaviour, the same way the Length slider does; only their thumbs take the
// pointer. Above each step, one square per remaining title of that rating,
// lit while the range keeps it -- titles only, never odds.
const MAX_STACK = 6;
const LABELS = { R: "R+" };

function stepLabel(rating) {
  return LABELS[rating] || rating;
}

export default function RatingRangeLadder({
  selectedRatings,
  includeUnknown,
  onChange,
  onToggleUnknown,
  counts = null,
}) {
  const { low, high } = getRatingRange(selectedRatings);
  const top = RATING_LADDER.length - 1;

  const setLow = (value) => onChange(getRatingsInRange(Math.min(Number(value), high), high));
  const setHigh = (value) => onChange(getRatingsInRange(low, Math.max(Number(value), low)));

  const tallest = counts
    ? Math.max(1, ...RATING_LADDER.map((rating) => counts[rating] || 0), counts.unknown || 0)
    : 1;
  // A big bowl scales its stacks down rather than cutting the tall ones off;
  // any rating that has a title still shows at least one square.
  const squares = (count) =>
    !count ? 0 : Math.max(1, Math.round((count * Math.min(tallest, MAX_STACK)) / tallest));
  const stack = (count, lit, extraClass = "") =>
    Array.from({ length: squares(count) }, (_, index) => (
      <span key={index} className={`runtime-range-dot ${lit ? "is-in" : ""} ${extraClass}`.trim()} />
    ));

  return (
    <div className="rating-ladder">
      <div className="flex items-end gap-3">
        <div className="min-w-0 flex-1">
          {/* Always the full height, so the stacks arriving moves nothing. */}
          <div className="rating-ladder-grid rating-ladder-stacks" aria-hidden="true">
            {RATING_LADDER.map((rating, step) => (
              <span key={rating} className="rating-ladder-stack">
                {counts && stack(counts[rating], step >= low && step <= high)}
              </span>
            ))}
          </div>
          <div className="relative">
            <div className="rating-ladder-grid" aria-hidden="true">
              {RATING_LADDER.map((rating, step) => (
                <span key={rating} className={`rating-ladder-step ${step >= low && step <= high ? "is-in" : ""}`} />
              ))}
            </div>
            <div className="rating-ladder-inputs">
              <input
                type="range"
                aria-label="Lowest rating"
                aria-valuetext={RATING_LADDER[low]}
                min={0}
                max={top}
                step={1}
                value={low}
                onChange={(event) => setLow(event.target.value)}
                className="runtime-range-input"
                // Where the thumbs meet, the one that can still move goes on
                // top, as on the Length slider.
                style={{ zIndex: low > top / 2 ? 3 : 1 }}
              />
              <input
                type="range"
                aria-label="Highest rating"
                aria-valuetext={high === top ? "R or NC-17" : RATING_LADDER[high]}
                min={0}
                max={top}
                step={1}
                value={high}
                onChange={(event) => setHigh(event.target.value)}
                className="runtime-range-input"
                style={{ zIndex: 2 }}
              />
            </div>
          </div>
          <div className="rating-ladder-grid rating-ladder-labels" aria-hidden="true">
            {RATING_LADDER.map((rating, step) => (
              <span
                key={rating}
                className={step === low || step === high ? "is-end" : step > low && step < high ? "is-in" : ""}
              >
                {stepLabel(rating)}
              </span>
            ))}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-center">
          {counts && counts.unknown > 0 && (
            <span className="runtime-range-column is-static mb-1" aria-hidden="true">
              {stack(counts.unknown, includeUnknown, "is-unknown")}
            </span>
          )}
          <button
            type="button"
            aria-pressed={includeUnknown}
            aria-label="Unrated"
            title="Unrated"
            onClick={() => onToggleUnknown(!includeUnknown)}
            className={`runtime-range-unknown ${includeUnknown ? "is-on" : ""}`}
          >
            ?
          </button>
          <span className="rating-ladder-labels-spacer" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}
