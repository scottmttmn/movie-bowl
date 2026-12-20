import MovieThumbs, { RatingMark, ThumbGlyph } from "./MovieThumbs";
import { ClockGlyph, FilmGlyph } from "./WatchHistoryCalendar";
import { formatWatchedTime, getWatchedMinutes, isCustomTitle } from "../utils/watchHistoryCalendar";

// A custom title has nothing to look up, so it is drawn as the paper slip it
// was in the bowl.
function Poster({ movie }) {
  const shape = "h-[60px] w-10 shrink-0 rounded-md shadow-md shadow-black/40";
  if (isCustomTitle(movie)) {
    return (
      <span aria-hidden="true" className={`${shape} flex items-center justify-center overflow-hidden bg-amber-50 p-0.5 text-center font-serif text-[8px] leading-tight text-slate-800`}>
        {movie.title}
      </span>
    );
  }
  return <img src={movie.posterUrl} alt="" className={`${shape} object-cover`} />;
}

// Where the movie came from, in a word: the bowl it was drawn in, a draw for
// yourself, or a movie you logged.
function sourceOf(movie) {
  if (movie.source_kind === "solo_draw") return "Just me";
  return movie.bowlName || "Logged";
}

function MonthTally({ movies }) {
  const time = formatWatchedTime(getWatchedMinutes(movies));
  return (
    <span className="flex items-center gap-3 text-sm font-semibold text-slate-400">
      <span className="flex items-center gap-1" title="Movies">
        <FilmGlyph />
        <span aria-label={`${movies.length} watched`}>{movies.length}</span>
      </span>
      {time && (
        <span className="flex items-center gap-1" title="Time watched">
          <ClockGlyph />
          {time}
        </span>
      )}
    </span>
  );
}

/**
 * Watch History as a diary: months, and in each the movies newest first, the
 * day leading the first movie watched on it. The calendar is the other view,
 * so this one is a list and nothing else -- no rail, no cards.
 *
 * Your own page passes `onOpen` and `onRate`, and `showSource` to say which
 * bowl each came from. A share link passes neither: its rows are read-only,
 * carry no bowl names, and show the owner's thumbs (`ratingFor`) and comments
 * only when they chose to share them.
 */
export default function WatchHistoryDiary({
  groups,
  onOpen = null,
  ratingFor = null,
  onRate = null,
  ratingWhose = "You",
  showSource = false,
  showComments = false,
}) {
  return (
    <div className="mx-auto max-w-3xl space-y-8" data-testid="watch-diary">
      {groups.map((group) => {
        const movies = group.dayGroups.flatMap((day) => day.movies);
        return (
          <section key={group.key} aria-labelledby={`month-${group.key}`}>
            <div className="mb-1 flex items-baseline justify-between gap-3 border-b border-slate-800 pb-2">
              <h2 id={`month-${group.key}`} className="text-xl font-semibold tracking-tight text-slate-100">
                {group.label}
              </h2>
              <MonthTally movies={movies} />
            </div>
            <ol aria-label={group.label}>
              {group.dayGroups.map((day) =>
                day.movies.map((movie, index) => {
                  const rating = ratingFor ? ratingFor(movie) : null;
                  return (
                    <li key={movie.id ?? movie.key} aria-label={movie.title} className="relative flex items-center gap-3 border-b border-slate-800/70 py-2.5 sm:gap-4">
                      <span className="w-9 shrink-0 text-center sm:w-12">
                        {index === 0 && (
                          <time dateTime={day.dateTime} aria-label={day.dayLabel}>
                            <span aria-hidden="true" className="block text-[10px] font-semibold uppercase tracking-wider text-rose-300">
                              {day.weekdayLabel}
                            </span>
                            <span aria-hidden="true" className="block text-2xl font-bold leading-none text-slate-50 sm:text-3xl">
                              {day.dayNumber}
                            </span>
                          </time>
                        )}
                      </span>
                      <Poster movie={movie} />
                      <div className="min-w-0 flex-1">
                        <h3 className="line-clamp-2 font-semibold leading-snug text-slate-100">
                          {onOpen ? (
                            // Stretched over the row, so the thumbs beside it
                            // stay buttons of their own.
                            <button
                              type="button"
                              onClick={() => onOpen(movie)}
                              className="text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-rose-800/60"
                            >
                              {movie.title}
                            </button>
                          ) : (
                            movie.title
                          )}
                        </h3>
                        <p className="truncate text-sm text-slate-400">
                          {isCustomTitle(movie) ? "Custom" : movie.releaseYear}
                          {showSource && (
                            <>
                              <span aria-hidden="true" className="text-slate-600"> · </span>
                              {sourceOf(movie)}
                            </>
                          )}
                        </p>
                        {showComments && movie.personal_note && (
                          <p className="mt-1.5 border-l-2 border-rose-800/70 pl-2.5 text-sm italic leading-6 text-slate-300">
                            {movie.personal_note}
                          </p>
                        )}
                      </div>
                      {onRate ? (
                        <>
                          {/* All four thumbs where there is room; a phone shows
                              the one given, and the sheet rates. */}
                          <div className="relative z-10 hidden sm:block">
                            <MovieThumbs title={movie.title} value={rating} onChange={(next) => onRate(movie, next)} size="sm" quiet />
                          </div>
                          <span className="relative z-10 shrink-0 sm:hidden">
                            {rating != null ? (
                              <RatingMark value={rating} />
                            ) : (
                              <span aria-hidden="true" className="flex h-6 items-center px-1.5 text-slate-600">
                                <ThumbGlyph value={1} className="h-3.5" />
                              </span>
                            )}
                          </span>
                        </>
                      ) : (
                        ratingFor && <RatingMark value={rating} whose={ratingWhose} className="shrink-0" />
                      )}
                    </li>
                  );
                })
              )}
            </ol>
          </section>
        );
      })}
    </div>
  );
}
