import { GENRE_MODES } from "../utils/genreModes";

// The Genre filter. Two ways to narrow, and the two that come up: leave a
// genre out ("no horror") or keep only one ("just comedy"). The switch picks
// which a tap means; changing it starts over rather than reinterpreting the
// chips already tapped, which would turn "no horror" into "only horror".

function ModeSwitch({ mode, onChange }) {
  const options = [
    [GENRE_MODES.skip, "Skip", "✕"],
    [GENRE_MODES.only, "Only", "●"],
  ];
  return (
    <div className="genre-mode-switch" role="radiogroup" aria-label="Genre mode">
      {options.map(([value, label, mark]) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={mode === value}
          className={`genre-mode-option ${mode === value ? "is-on" : ""}`}
          onClick={() => onChange(value)}
        >
          <span aria-hidden="true" className="genre-mode-mark">{mark}</span>
          {label}
        </button>
      ))}
    </div>
  );
}

export default function GenreFilterChips({
  genres,
  mode,
  picked,
  includeUnknown,
  onModeChange,
  onToggle,
  onToggleUnknown,
}) {
  const pickedSet = new Set(picked || []);
  const anyPicked = pickedSet.size > 0;

  return (
    <div className="space-y-3">
      <ModeSwitch mode={mode} onChange={onModeChange} />
      <div className="flex flex-wrap gap-2">
        {genres.map((genre) => {
          const isPicked = pickedSet.has(genre);
          let state = "is-in";
          if (mode === GENRE_MODES.skip && isPicked) state = "is-skipped";
          else if (mode === GENRE_MODES.only && isPicked) state = "is-only";
          else if (mode === GENRE_MODES.only && anyPicked) state = "is-out";
          return (
            <button
              key={genre}
              type="button"
              aria-pressed={isPicked}
              className={`genre-chip ${state}`}
              onClick={() => onToggle(genre)}
            >
              {mode === GENRE_MODES.skip && isPicked && (
                <span aria-hidden="true" className="genre-chip-x">✕</span>
              )}
              <span className="genre-chip-label">{genre}</span>
            </button>
          );
        })}
        <button
          type="button"
          aria-pressed={includeUnknown}
          aria-label="Uncategorized"
          title="Uncategorized"
          className={`genre-chip genre-chip-unknown ${includeUnknown ? "is-on" : ""}`}
          onClick={() => onToggleUnknown(!includeUnknown)}
        >
          ?
        </button>
      </div>
    </div>
  );
}
