import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import WatchHistoryCalendar from "../components/WatchHistoryCalendar";
import WatchHistoryDiary from "../components/WatchHistoryDiary";
import WatchHistoryViewToggle from "../components/WatchHistoryViewToggle";
import WatchedYearLine from "../components/WatchedYearLine";
import { normalizeRating } from "../utils/thumbRatings";
import { fetchSharedWatchHistory } from "../lib/watchHistoryShare";
import { getPosterUrl } from "../utils/getPosterUrl";
import { getWatchedDate, getWatchedYears, groupWatchHistoryByMonth } from "../utils/watchHistoryTimeline";
import { getLatestWatchedMonth, getMonthBounds, resolveMonth } from "../utils/watchHistoryCalendar";
import { readWatchHistoryView, saveWatchHistoryView } from "../utils/watchHistoryView";

// What a Watch History link opens: the owner's history, read-only, as the same
// diary or calendar the owner sees (the viewer's own choice, remembered on
// their device); the calendar opens on the last month watched. It shows
// the title, year and day; never which bowl a movie came from or anyone else's
// reason for adding it, and the owner's own comments and thumbs only when
// they chose to.
// There is nothing to tap, follow or answer -- see the share sheet for why.
export default function SharedWatchHistoryPage() {
  const { token } = useParams();
  const [history, setHistory] = useState({ status: "loading" });
  const [selectedMonth, setSelectedMonth] = useState(null);
  const [selectedYear, setSelectedYear] = useState(null);
  const [view, setView] = useState(() => readWatchHistoryView());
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
  const years = useMemo(() => getWatchedYears(rows), [rows]);
  const activeYear = view === "calendar" ? activeMonth.year : selectedYear ?? years[0];
  const yearRows = useMemo(() => rows.filter((movie) => movie.watchedDate?.getFullYear() === activeYear), [rows, activeYear]);
  const yearGroups = useMemo(() => groupWatchHistoryByMonth(yearRows), [yearRows]);
  const whose = history.displayName || "They";
  const showMonth = (month) => {
    setSelectedMonth(month);
    setSelectedYear(month.year);
  };
  const showYear = (year) => {
    setSelectedYear(year);
    const latest = getLatestWatchedMonth(rows.filter((movie) => movie.watchedDate?.getFullYear() === year), today);
    if (latest) setSelectedMonth(latest);
  };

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
                <WatchedYearLine
                  className="mt-3 mb-7"
                  count={yearRows.length}
                  years={years.includes(activeYear) ? years : [...years, activeYear].sort((a, b) => b - a)}
                  activeYear={activeYear}
                  onYearChange={showYear}
                  allTimeCount={rows.length}
                >
                  <WatchHistoryViewToggle
                    view={view}
                    onChange={(next) => {
                      setView(next);
                      saveWatchHistoryView(next);
                    }}
                  />
                </WatchedYearLine>
                {view === "calendar" ? (
                  <WatchHistoryCalendar
                    rows={rows}
                    month={activeMonth}
                    bounds={bounds}
                    today={today}
                    onMonthChange={showMonth}
                    ratingFor={history.includeComments ? (movie) => normalizeRating(movie.rating) : null}
                    ratingWhose={whose}
                  />
                ) : (
                  // The owner's thumbs and comments, only under the switch
                  // they chose.
                  <WatchHistoryDiary
                    groups={yearGroups}
                    ratingFor={history.includeComments ? (movie) => normalizeRating(movie.rating) : null}
                    ratingWhose={whose}
                    showComments={history.includeComments}
                  />
                )}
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
