import { useCallback, useMemo, useRef, useState } from "react";
import useModalFocus from "../hooks/useModalFocus";
import { RatingMark } from "./MovieThumbs";
import {
  compareMonths,
  formatWatchedTime,
  getCalendarWeeks,
  getMonthCounts,
  getMonthRows,
  getPickerYears,
  getWatchedMinutes,
  isCustomTitle,
  isSameMonth,
  stepMonth,
} from "../utils/watchHistoryCalendar";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
// A horizontal flick at least this long turns the page; anything shorter, or
// more up than across, is a scroll or a tap.
const SWIPE_DISTANCE = 50;

function monthLabel({ year, month }, options = { month: "long", year: "numeric" }) {
  return new Date(year, month, 1).toLocaleDateString(undefined, options);
}

function dayLabel(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
}

function Chevron({ direction, className = "h-5 w-5" }) {
  const path = direction === "left" ? "M15 5l-7 7 7 7" : direction === "right" ? "M9 5l7 7-7 7" : "M6 9l6 6 6-6";
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d={path} />
    </svg>
  );
}

export function FilmGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M7 4v16M17 4v16M3 8h4M3 12h4M3 16h4M17 8h4M17 12h4M17 16h4" />
    </svg>
  );
}

export function ClockGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

// A custom title has nothing to look up, so it is drawn as the paper slip it
// was in the bowl.
function CellPoster({ movie }) {
  if (isCustomTitle(movie)) {
    return (
      <span className="flex h-full min-w-0 flex-1 items-center justify-center overflow-hidden bg-amber-50 p-0.5 text-center font-serif text-[8px] leading-tight text-slate-800 sm:text-[10px]">
        {movie.title}
      </span>
    );
  }
  return <img src={movie.posterUrl} alt="" className="h-full min-w-0 flex-1 object-cover" />;
}

function MonthPickerSheet({ bounds, current, counts, onPick, onClose }) {
  const dialog = useRef(null);
  const [opener] = useState(() => (typeof document === "undefined" ? null : document.activeElement));
  // Stable, or the focus trap would release and retake the page on every render.
  const getInvoker = useCallback(() => opener, [opener]);
  useModalFocus(dialog, { getInvoker, onEscape: onClose });

  return (
    <div className="modal-overlay modal-overlay-rise z-50" role="presentation" onClick={onClose}>
      <div
        ref={dialog}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Pick a month"
        className="modal-surface max-h-[85vh] max-w-sm overflow-y-auto p-5"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="space-y-5">
          {getPickerYears(bounds).map((year) => (
            <section key={year} aria-label={String(year)}>
              <p className="mb-2 text-sm font-semibold text-slate-400">{year}</p>
              <div className="grid grid-cols-6 gap-1.5">
                {Array.from({ length: 12 }, (_, month) => {
                  const value = { year, month };
                  const count = counts.get(`${year}-${month}`) || 0;
                  const outside = compareMonths(value, bounds.newest) > 0 || compareMonths(value, bounds.oldest) < 0;
                  const isCurrent = isSameMonth(value, current);
                  return (
                    <button
                      key={month}
                      type="button"
                      disabled={outside}
                      aria-current={isCurrent ? "date" : undefined}
                      aria-label={`${monthLabel(value)}${count ? `, ${count} watched` : ""}`}
                      onClick={() => onPick(value)}
                      className={`flex h-12 flex-col items-center justify-center rounded-xl text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300 ${
                        isCurrent ? "ring-2 ring-rose-400" : ""
                      } ${
                        count
                          ? "bg-rose-600/90 text-white hover:bg-rose-500"
                          : outside
                            ? "text-slate-700"
                            : "bg-slate-950/60 text-slate-400 hover:text-slate-100"
                      }`}
                    >
                      <span aria-hidden="true">{monthLabel(value, { month: "short" })}</span>
                      {count > 0 && <span aria-hidden="true" className="text-[10px] font-bold text-rose-100/90">{count}</span>}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * One month of Watch History as a wall calendar: each watched day wears the
 * poster of what was watched. The page decides what a tap does -- open the
 * movie, log one on an empty day -- and leaving those out makes the calendar
 * read-only, which is what a share link shows. The month's movies as a list
 * are the page's other view, the diary, not a part of this one.
 */
export default function WatchHistoryCalendar({
  rows,
  month,
  bounds,
  onMonthChange,
  today: todayProp = null,
  ratingFor = null,
  ratingWhose = "You",
  onOpenMovie = null,
  onLogDay = null,
}) {
  const [isPicking, setIsPicking] = useState(false);
  const [mountedOn] = useState(() => new Date());
  const today = todayProp || mountedOn;
  const swipeStart = useRef(null);
  const monthRows = useMemo(() => getMonthRows(rows, month), [rows, month]);
  const counts = useMemo(() => getMonthCounts(rows), [rows]);
  const byDay = useMemo(() => {
    const map = new Map();
    monthRows.forEach((movie) => {
      const date = movie.watchedDate;
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
      // Rows come newest first; a day reads left to right, first watched first.
      map.set(key, [movie, ...(map.get(key) || [])]);
    });
    return map;
  }, [monthRows]);
  const weeks = useMemo(() => getCalendarWeeks(month, today), [month, today]);
  const canGoBack = compareMonths(month, bounds.oldest) > 0;
  const canGoForward = compareMonths(month, bounds.newest) < 0;
  const watchedTime = formatWatchedTime(getWatchedMinutes(monthRows));

  const go = (delta) => {
    if (delta < 0 ? canGoBack : canGoForward) onMonthChange(stepMonth(month, delta));
  };

  const handleTouchStart = (event) => {
    const touch = event.touches?.[0];
    swipeStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
  };
  const handleTouchEnd = (event) => {
    const start = swipeStart.current;
    const touch = event.changedTouches?.[0];
    swipeStart.current = null;
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < SWIPE_DISTANCE || Math.abs(dx) < Math.abs(dy)) return;
    go(dx < 0 ? 1 : -1);
  };

  return (
    <div className="mx-auto max-w-2xl">
      <section aria-label={monthLabel(month)}>
        <div className="-mx-2 mb-2 flex items-center gap-1 sm:mx-0">
          <button type="button" className="icon-btn h-10 w-10 disabled:opacity-30" aria-label="Previous month" disabled={!canGoBack} onClick={() => go(-1)}>
            <Chevron direction="left" />
          </button>
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 py-1 text-2xl font-semibold tracking-tight text-slate-100 transition hover:bg-slate-800/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-800/60"
            aria-haspopup="dialog"
            aria-label={`${monthLabel(month)}, pick a month`}
            onClick={() => setIsPicking(true)}
          >
            <span aria-hidden="true" className="truncate">{monthLabel(month)}</span>
            <Chevron direction="down" className="h-4 w-4 shrink-0 text-rose-300" />
          </button>
          <button type="button" className="icon-btn h-10 w-10 disabled:opacity-30" aria-label="Next month" disabled={!canGoForward} onClick={() => go(1)}>
            <Chevron direction="right" />
          </button>
        </div>

        <p className="mb-4 flex justify-center gap-3 text-sm font-semibold text-slate-400" data-testid="month-tally">
          <span className="flex items-center gap-1" title="Movies">
            <FilmGlyph />
            <span aria-label={`${monthRows.length} watched`}>{monthRows.length}</span>
          </span>
          {watchedTime && (
            <span className="flex items-center gap-1" title="Time watched">
              <ClockGlyph />
              {watchedTime}
            </span>
          )}
        </p>

        <div className="-mx-2 sm:mx-0" onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5" role="grid" aria-label={monthLabel(month)}>
            <div role="row" className="contents">
              {WEEKDAYS.map((weekday, index) => (
                <span
                  key={weekday}
                  role="columnheader"
                  aria-label={weekday}
                  className={`pb-1 text-center text-[10px] font-semibold tracking-wider ${index === 0 || index === 6 ? "text-rose-300/80" : "text-slate-500"}`}
                >
                  {weekday[0]}
                </span>
              ))}
            </div>
            {weeks.map((week, weekIndex) => (
              <div key={weekIndex} role="row" className="contents">
                {week.map((cell, cellIndex) => {
                  if (!cell) return <span key={cellIndex} role="gridcell" />;
                  const movies = byDay.get(cell.dateKey) || [];
                  const rating = movies.length === 1 && ratingFor ? ratingFor(movies[0]) : null;

                  if (movies.length > 0) {
                    const label = `${dayLabel(cell.dateKey)}: ${movies.map((movie) => movie.title).join(", ")}`;
                    const face = (
                      <>
                        {movies.slice(0, 2).map((movie) => <CellPoster key={movie.id ?? movie.key} movie={movie} />)}
                        <span aria-hidden="true" className="absolute left-0.5 top-0.5 rounded bg-slate-950/80 px-1 text-[10px] font-bold leading-4 text-slate-50 sm:text-xs sm:leading-5">
                          {cell.day}
                        </span>
                        {movies.length > 2 && (
                          <span aria-hidden="true" className="absolute right-0.5 top-0.5 rounded bg-slate-950/80 px-1 text-[10px] font-bold leading-4 text-rose-200">
                            +{movies.length - 2}
                          </span>
                        )}
                        {rating != null && (
                          <RatingMark value={rating} whose={ratingWhose} className="absolute bottom-0.5 right-0.5 !h-4 !px-1 [&_svg]:!h-2.5" />
                        )}
                      </>
                    );
                    const shape = `relative flex aspect-[2/3] overflow-hidden rounded-md shadow-md shadow-black/40 ring-1 ${cell.isToday ? "ring-2 ring-rose-400" : "ring-white/10"}`;
                    return (
                      <div key={cellIndex} role="gridcell">
                        {onOpenMovie ? (
                          <button
                            type="button"
                            aria-label={label}
                            onClick={() => onOpenMovie(movies[0], movies)}
                            className={`${shape} w-full transition hover:-translate-y-0.5 hover:ring-rose-400/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300`}
                          >
                            {face}
                          </button>
                        ) : (
                          <div role="img" aria-label={label} className={shape}>{face}</div>
                        )}
                      </div>
                    );
                  }

                  const emptyShape = `relative block aspect-[2/3] w-full rounded-md border ${
                    cell.isToday ? "border-rose-500/80" : "border-slate-800/70"
                  } ${cell.isFuture ? "opacity-30" : "bg-slate-950/40"}`;
                  const number = (
                    <span aria-hidden="true" className={`absolute left-1 top-0.5 text-[10px] font-semibold sm:text-xs ${cell.isToday ? "text-rose-300" : "text-slate-600"}`}>
                      {cell.day}
                    </span>
                  );
                  return (
                    <div key={cellIndex} role="gridcell" aria-label={onLogDay && !cell.isFuture ? undefined : dayLabel(cell.dateKey)}>
                      {onLogDay && !cell.isFuture ? (
                        <button
                          type="button"
                          aria-label={`Log a movie on ${dayLabel(cell.dateKey)}`}
                          onClick={() => onLogDay(cell.dateKey)}
                          className={`${emptyShape} group transition hover:border-rose-800/70 hover:bg-slate-900/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300`}
                        >
                          {number}
                          {/* Pointers only (hover is gated to devices that
                              hover): the + says this day takes a movie. */}
                          <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center text-rose-300 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                              <path d="M12 5v14M5 12h14" />
                            </svg>
                          </span>
                        </button>
                      ) : (
                        <span className={emptyShape}>{number}</span>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </section>

      {isPicking && (
        <MonthPickerSheet
          bounds={bounds}
          current={month}
          counts={counts}
          onClose={() => setIsPicking(false)}
          onPick={(next) => {
            setIsPicking(false);
            onMonthChange(next);
          }}
        />
      )}
    </div>
  );
}
