import { useCallback, useRef, useState } from "react";
import MovieThumbs from "./MovieThumbs";
import TicketGlyph from "./TicketGlyph";
import useModalFocus from "../hooks/useModalFocus";
import { createSoloDrawRequestId } from "../lib/soloDraw";
import { getPosterUrl } from "../utils/getPosterUrl";
import { formatLocalCalendarDate } from "../utils/letterboxdExport";

function Face({ row, on, disabled, onToggle }) {
  const Tag = row.isYou ? "div" : "button";
  return (
    <Tag
      {...(row.isYou ? {} : {
        type: "button",
        "aria-pressed": on,
        "aria-label": `${row.name} watched it`,
        disabled,
        onClick: onToggle,
      })}
      className="flex w-16 flex-col items-center gap-1.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-800/60"
    >
      <span
        aria-hidden="true"
        className={`relative grid h-12 w-12 place-items-center rounded-full border-2 text-base font-semibold uppercase transition ${
          on ? "border-rose-500 bg-rose-950/50 text-white" : "border-slate-700 bg-slate-950/60 text-slate-400"
        }`}
      >
        {row.initial}
        {on && (
          <span className="absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full bg-rose-600 text-white ring-2 ring-slate-900">
            <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </span>
        )}
      </span>
      <span className={`w-full truncate text-center text-xs font-medium ${on ? "text-slate-100" : "text-slate-400"}`}>
        {row.isYou ? "You" : row.name}
      </span>
    </Tag>
  );
}

/**
 * "I watched it": one of your own movies, out of the bowl without a draw. The
 * faces decide where it lands: just you, and it is yours alone; anyone else
 * lit, and the bowl watched it. The line under the button says which.
 *
 * `people` are the bowl's members; until they have loaded their places are
 * held and the button waits, because saving then would answer for them.
 */
export default function WatchedItSheet({ movie, people = [], isLoadingPeople = false, peopleCount = 1, bowlName, onSave, onClose }) {
  const dialog = useRef(null);
  const invoker = useRef(document.activeElement);
  const getInvoker = useCallback(() => invoker.current, []);
  const [today] = useState(() => formatLocalCalendarDate(new Date()));
  const [watchedOn, setWatchedOn] = useState(today);
  const [withKeys, setWithKeys] = useState([]);
  const [rating, setRating] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const close = () => { if (!isSaving) onClose(); };
  useModalFocus(dialog, { onEscape: close, getInvoker });

  const withPeople = people.filter((row) => !row.isYou && withKeys.includes(row.key));
  // One id per set of choices: retrying the same ones is the same save.
  const request = useRef({ choices: null, id: null });

  const save = async (event) => {
    event.preventDefault();
    if (isSaving || !watchedOn) return;
    const withUserIds = withPeople.map((row) => row.key.slice("user:".length));
    const choices = JSON.stringify([watchedOn, withUserIds, rating]);
    if (request.current.choices !== choices) request.current = { choices, id: createSoloDrawRequestId() };
    setIsSaving(true);
    setError("");
    const result = await onSave({ watchedOn, withUserIds, rating, requestId: request.current.id });
    // Saved, the sheet is gone with its movie.
    if (!result.ok) {
      setError(result.message);
      setIsSaving(false);
    }
  };

  return (
    <div className="modal-overlay modal-overlay-rise z-[70]" role="presentation" onClick={close}>
      <form
        ref={dialog}
        tabIndex={-1}
        className="modal-surface max-h-[92dvh] max-w-md overflow-y-auto p-5 sm:p-6"
        role="dialog"
        aria-modal="true"
        aria-labelledby="watched-it-title"
        onClick={(event) => event.stopPropagation()}
        onSubmit={save}
      >
        <div className="flex items-start gap-4">
          {movie.poster_path && (
            <img src={getPosterUrl(movie, "w200")} alt="" className="h-24 w-16 shrink-0 rounded-lg object-cover shadow-lg shadow-black/40" />
          )}
          <div className="min-w-0 flex-1 pt-1">
            <h2 id="watched-it-title" className="line-clamp-2 break-words text-xl font-semibold tracking-tight text-slate-100">{movie.title}</h2>
            <input
              type="date"
              aria-label="Watched on"
              value={watchedOn}
              max={today}
              required
              disabled={isSaving}
              onChange={(event) => setWatchedOn(event.target.value)}
              className="input-field mt-2 min-h-0 w-auto py-1.5 text-sm"
            />
          </div>
          {/* Focus starts here rather than on the date, which on a phone would
              open its picker over the sheet. */}
          <button type="button" className="icon-btn -mr-1 -mt-1 shrink-0" aria-label="Close" disabled={isSaving} onClick={close} autoFocus>✕</button>
        </div>

        {isLoadingPeople && peopleCount > 1 ? (
          <div className="mt-5 flex flex-wrap gap-2" aria-hidden="true" data-testid="watched-it-faces-loading">
            {Array.from({ length: Math.min(peopleCount, 8) }, (_, index) => (
              <span key={index} className="flex w-16 flex-col items-center gap-1.5">
                <span className="skeleton-block h-12 w-12 rounded-full" />
                <span className="skeleton-block h-4 w-10 rounded" />
              </span>
            ))}
          </div>
        ) : people.length > 1 && (
          <div role="group" aria-label="Who watched it" className="mt-5 flex flex-wrap gap-2">
            {people.map((row) => (
              <Face
                key={row.key}
                row={row}
                on={row.isYou || withKeys.includes(row.key)}
                disabled={isSaving}
                onToggle={() => setWithKeys((keys) => (keys.includes(row.key) ? keys.filter((key) => key !== row.key) : [...keys, row.key]))}
              />
            ))}
          </div>
        )}

        <div className="mt-5">
          <MovieThumbs title={movie.title} value={rating} onChange={setRating} disabled={isSaving} />
        </div>

        {error && <p className="status-error mt-5 text-sm" role="alert">{error}</p>}
        <button type="submit" className="btn btn-primary mt-6 w-full" disabled={isSaving || isLoadingPeople || !watchedOn}>
          <TicketGlyph />
          {isSaving ? "Saving..." : "Watched it"}
        </button>
        <p className="mt-3 text-center text-sm text-slate-400" role="status">
          {withPeople.length > 0
            ? <>Moves to <span className="text-slate-200">{bowlName || "this bowl"}</span>&apos;s Watched</>
            : <>Moves to <span className="text-slate-200">your Watch History</span></>}
        </p>
      </form>
    </div>
  );
}
