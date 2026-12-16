import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import WatchHistoryCalendar from "../components/WatchHistoryCalendar";
import { RatingMark } from "../components/MovieThumbs";
import { normalizeRating } from "../utils/thumbRatings";
import { fetchSharedWatchHistory } from "../lib/watchHistoryShare";
import { getPosterUrl } from "../utils/getPosterUrl";
import { getWatchedDate } from "../utils/watchHistoryTimeline";
import { getLatestWatchedMonth, getMonthBounds, getMonthRows, resolveMonth } from "../utils/watchHistoryCalendar";

// What a Watch History link opens: the owner's calendar, read-only, opening
// on the last month they watched something. It shows
// the title, year and day; never which bowl a movie came from or anyone else's
// reason for adding it, and the owner's own comments and thumbs only when
// they chose to.
// There is nothing to tap, follow or answer -- see the share sheet for why.
export default function SharedWatchHistoryPage() {
  const { token } = useParams();
  const [history, setHistory] = useState({ status: "loading" });
  const [selectedMonth, setSelectedMonth] = useState(null);
  const [today] = useState(() => new Date());

  useEffect(() => {
    let active = true;
    fetchSharedWatchHistory(token).then((result) => {
      if (active) setHistory(result);
    });
    return () => {
      active = false;
    };
  }, [token]);

  const rows = useMemo(
    () =>
      (history.entries || []).map((entry, index) => ({
        ...entry,
        key: `${entry.watched_on}-${index}`,
        watchedDate: getWatchedDate(entry.watched_on),
        releaseYear: entry.release_date ? String(entry.release_date).split("-")[0] : "—",
        posterUrl: getPosterUrl(entry, "w200"),
      })),
    [history.entries]
  );
  const bounds = useMemo(() => getMonthBounds(rows, today), [rows, today]);
  const activeMonth = resolveMonth(selectedMonth || getLatestWatchedMonth(rows, today), bounds);
  const monthRows = useMemo(() => getMonthRows(rows, activeMonth), [rows, activeMonth]);
  const whose = history.displayName || "They";

  const heading = history.displayName ? `${history.displayName}’s movies` : "Watch History";

  return (
    <div className="page-container py-8 sm:py-12">
      {/* A link is meant for the people it was sent to, not for search. */}
      <meta name="robots" content="noindex, nofollow" />
      <main className="page-hero mx-auto max-w-5xl">
        <Link to="/about" className="eyebrow text-rose-300">Movie Bowl</Link>

        {history.status === "loading" ? (
          <p className="mt-4 text-sm text-slate-400">Loading…</p>
        ) : history.status === "off" ? (
          <p className="mt-4 text-lg font-medium text-slate-200">This link is off</p>
        ) : history.status === "error" ? (
          <div className="status-error mt-4">Could not load this page. Try again in a moment.</div>
        ) : (
          <>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-50 sm:text-4xl">{heading}</h1>
            {rows.length > 0 ? (
              <>
                <p className="mt-3 mb-7 text-sm font-medium text-slate-400">
                  <span className="font-semibold text-slate-100">{rows.length}</span> watched
                </p>
                <WatchHistoryCalendar
                  rows={rows}
                  month={activeMonth}
                  bounds={bounds}
                  today={today}
                  onMonthChange={setSelectedMonth}
                  ratingFor={history.includeComments ? (movie) => normalizeRating(movie.rating) : null}
                  ratingWhose={whose}
                >
                  {monthRows.length > 0 && (
                    <ol aria-label="Watched this month">
                      {monthRows.map((movie) => (
                        <li key={movie.key} aria-label={movie.title} className="flex items-start gap-3 border-b border-slate-800/80 py-2.5">
                          <span className="w-7 shrink-0 text-center text-lg font-bold text-slate-300" aria-hidden="true">
                            {movie.watchedDate?.getDate()}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-baseline gap-x-2">
                              <h3 className="font-semibold leading-snug text-slate-100">{movie.title}</h3>
                              {movie.releaseYear !== "—" && <span className="text-sm text-slate-400">{movie.releaseYear}</span>}
                            </div>
                            {/* The owner's thumbs and comments, only under the
                                switch they chose. */}
                            {history.includeComments && movie.personal_note && (
                              <p className="mt-1.5 border-l-2 border-rose-800/70 pl-2.5 text-sm italic leading-6 text-slate-300">
                                {movie.personal_note}
                              </p>
                            )}
                          </div>
                          {history.includeComments && (
                            <RatingMark value={normalizeRating(movie.rating)} whose={whose} className="mt-0.5 shrink-0" />
                          )}
                        </li>
                      ))}
                    </ol>
                  )}
                </WatchHistoryCalendar>
              </>
            ) : (
              <p className="mt-4 text-sm text-slate-400">Nothing watched yet.</p>
            )}
          </>
        )}
      </main>
    </div>
  );
}
