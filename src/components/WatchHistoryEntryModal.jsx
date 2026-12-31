import { useMemo, useState } from "react";
import MovieSearch from "./MovieSearch";
import MovieThumbs from "./MovieThumbs";
import { getPosterUrl } from "../utils/getPosterUrl";
import { formatLocalCalendarDate } from "../utils/letterboxdExport";
import { MAX_MOVIE_NOTE_LENGTH, normalizeMovieNote } from "../utils/movieNote";
import { isWithinSoloUndoWindow } from "../utils/watchHistory";

function getToday() {
  return formatLocalCalendarDate(new Date());
}

function normalizeDateInput(value) {
  const text = String(value || "");
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
}

export default function WatchHistoryEntryModal({
  entry = null,
  // A new entry's date when it was started from a day on the calendar.
  defaultWatchedOn = null,
  onClose,
  onSave,
  onDelete,
  onRemoveFromBowls = null,
  restorableCopies = [],
  // The rating a movie already has, asked again whenever the movie changes, so
  // a rewatch opens on the thumbs it was given. Undefined leaves the thumbs
  // out: the page could not read your ratings.
  ratingFor,
  isSaving = false,
  errorMessage = "",
}) {
  const [selectedMovie, setSelectedMovie] = useState(entry);
  const [title, setTitle] = useState(entry?.title || "");
  const [watchedOn, setWatchedOn] = useState(normalizeDateInput(entry?.watched_on) || normalizeDateInput(defaultWatchedOn) || getToday());
  const [releaseDate, setReleaseDate] = useState(normalizeDateInput(entry?.release_date));
  const [note, setNote] = useState(entry?.personal_note || "");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [editingRelease, setEditingRelease] = useState(false);
  const canRate = typeof ratingFor === "function";
  const [ratingDraft, setRatingDraft] = useState(() => (canRate && entry ? ratingFor(entry) ?? null : null));

  const isEditing = Boolean(entry?.id);
  const startDay = isEditing ? "" : normalizeDateInput(defaultWatchedOn);
  const startDayLabel = startDay
    ? new Date(...startDay.split("-").map((part, index) => Number(part) - (index === 1 ? 1 : 0))).toLocaleDateString(undefined, {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "";
  const canUndoSolo = isWithinSoloUndoWindow(entry);
  // Marked "I watched it" from a bowl: the same undo, but nothing was drawn.
  const undoLabel = entry?.marked_watched ? "Undo" : "Undo draw";
  // Only the entries whose draw actually took copies away have something to put
  // back, so the confirmation promises a restore only when one is coming.
  const restoreCount = canUndoSolo ? (restorableCopies || []).length : 0;
  const posterUrl = useMemo(
    () => (selectedMovie ? getPosterUrl(selectedMovie, "w200") : null),
    [selectedMovie]
  );

  const chooseMovie = async (movie) => {
    setSelectedMovie(movie);
    if (canRate) setRatingDraft(ratingFor(movie) ?? null);
    setTitle(movie?.title || "");
    setReleaseDate(normalizeDateInput(movie?.release_date));
    setEditingRelease(false);
    return { ok: true };
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!selectedMovie || isSaving) return;

    await onSave?.({
      ...selectedMovie,
      title: title.trim(),
      watched_on: watchedOn,
      release_date: releaseDate || null,
      personal_note: normalizeMovieNote(note),
      ...(canRate ? { rating: ratingDraft } : {}),
    });
  };

  return (
    <div className="modal-overlay modal-overlay-type z-[70]" role="presentation">
      <div
        className="modal-surface max-h-[92vh] max-w-2xl overflow-y-auto p-5 sm:p-6"
        role="dialog"
        aria-modal="true"
        aria-labelledby="watch-history-entry-title"
      >
        <button
          type="button"
          onClick={onClose}
          className="icon-btn absolute right-4 top-4"
          aria-label="Close"
          disabled={isSaving}
        >
          ✕
        </button>

        <h2 id="watch-history-entry-title" className="pr-12 text-2xl font-semibold tracking-tight text-slate-100">
          {isEditing ? "Edit watch history" : "Log a watched movie"}
        </h2>

        {!selectedMovie ? (
          <>
            {/* Started from a day on the calendar: that day, so the search
                below reads as filling it. */}
            {startDayLabel ? (
              <p className="mt-2 text-sm font-semibold text-rose-300" data-testid="log-day">{startDayLabel}</p>
            ) : (
              <p className="mt-2 text-sm text-slate-400">
                Search for a movie, or add a custom title you watched.
              </p>
            )}
            <MovieSearch onAddMovie={chooseMovie} includeComment={false} />
          </>
        ) : (
          <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
            <div className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-950/45 p-3">
              {posterUrl ? (
                <img
                  src={posterUrl}
                  alt=""
                  className="h-20 w-14 rounded-lg object-cover shadow-md shadow-black/30"
                />
              ) : (
                <div className="flex h-20 w-14 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 p-1 text-center text-[10px] font-semibold text-slate-300">
                  {selectedMovie.title}
                </div>
              )}
              <div className="min-w-0 flex-1">
                {/* The release date is almost never wrong, so it rides beside the
                    title as a year and only becomes a field when tapped; the
                    watched date below is the one people come here to change. */}
                <p className="flex min-w-0 items-baseline gap-2">
                  <span className="truncate font-semibold text-slate-100">{selectedMovie.title}</span>
                  {!editingRelease && (
                    <button
                      type="button"
                      className="shrink-0 border-b border-dashed border-slate-600 text-sm text-slate-400 hover:border-slate-400 hover:text-slate-200"
                      aria-label={releaseDate ? `Release date ${releaseDate}` : "Add release date"}
                      onClick={() => setEditingRelease(true)}
                      disabled={isSaving}
                    >
                      {releaseDate ? releaseDate.slice(0, 4) : "＋"}
                    </button>
                  )}
                </p>
                {editingRelease && (
                  <div>
                    <input
                      type="date"
                      className="input-field mt-1.5 min-h-0 w-auto py-1 text-sm text-slate-300"
                      aria-label="Release date"
                      value={releaseDate}
                      onChange={(event) => setReleaseDate(event.target.value)}
                      disabled={isSaving}
                      autoFocus
                    />
                  </div>
                )}
                {!isEditing && (
                  <button
                    type="button"
                    className="mt-1 text-sm font-medium text-rose-300 hover:text-rose-200"
                    onClick={() => setSelectedMovie(null)}
                    disabled={isSaving}
                  >
                    Choose a different movie
                  </button>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-rose-400/35 bg-rose-500/[0.06] p-3">
              <label className="block text-sm font-semibold text-rose-100" htmlFor="watch-history-watched-on">
                Watched on
              </label>
              <input
                id="watch-history-watched-on"
                type="date"
                className="input-field mt-2 text-lg font-semibold text-slate-50"
                value={watchedOn}
                onChange={(event) => setWatchedOn(event.target.value)}
                required
                disabled={isSaving}
              />
              {canRate && (
                <div className="mt-3">
                  <MovieThumbs
                    title={title || "this movie"}
                    value={ratingDraft}
                    onChange={setRatingDraft}
                    disabled={isSaving}
                  />
                </div>
              )}
            </div>

            <label className="block text-sm font-medium text-slate-300">
              Title
              <input
                className="input-field mt-1.5"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                required
                disabled={isSaving}
              />
            </label>

            <label className="block text-sm font-medium text-slate-300">
              Your comment (optional)
              <textarea
                className="input-field mt-1.5 min-h-28 resize-y whitespace-pre-wrap"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                maxLength={MAX_MOVIE_NOTE_LENGTH}
                placeholder="What made this one memorable?"
                disabled={isSaving}
              />
              <span className="mt-1 flex items-start justify-between gap-3 text-xs font-normal text-slate-400">
                <span>Only you can see this.</span>
                <span className="shrink-0">{note.length}/{MAX_MOVIE_NOTE_LENGTH}</span>
              </span>
            </label>

            {errorMessage && (
              <div className="status-error" role="alert">
                {errorMessage}
              </div>
            )}

            {isEditing && confirmingDelete ? (
              <div className="rounded-xl border border-rose-900/60 bg-rose-950/40 p-3">
                <p className="text-sm text-rose-100">
                  {restoreCount > 0
                    ? `${entry?.marked_watched ? "Undo this?" : "Undo this draw?"} ${
                        restoreCount === 1
                          ? "The copy it removed goes back to your bowl."
                          : `The ${restoreCount} copies it removed go back to your bowls.`
                      }`
                    : "Remove this watch history entry?"}
                </p>
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setConfirmingDelete(false)}
                    disabled={isSaving}
                  >
                    Keep entry
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => onDelete?.(entry)}
                    disabled={isSaving}
                  >
                    {canUndoSolo ? undoLabel : "Remove entry"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                {isEditing ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className="btn btn-ghost px-3 py-2 text-sm text-rose-300 hover:text-rose-200"
                      onClick={() => setConfirmingDelete(true)}
                      disabled={isSaving}
                    >
                      {canUndoSolo ? undoLabel : "Remove from history"}
                    </button>
                    {onRemoveFromBowls && (
                      <button
                        type="button"
                        className="btn btn-ghost px-3 py-2 text-sm"
                        onClick={() => onRemoveFromBowls(entry)}
                        disabled={isSaving}
                      >
                        Remove from my bowls…
                      </button>
                    )}
                  </div>
                ) : (
                  <span />
                )}
                <div className="flex flex-col-reverse gap-2 sm:flex-row">
                  <button type="button" className="btn btn-secondary" onClick={onClose} disabled={isSaving}>
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={isSaving}>
                    {isSaving ? "Saving..." : isEditing ? "Save changes" : "Add to history"}
                  </button>
                </div>
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
