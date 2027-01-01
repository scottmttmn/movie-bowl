import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AddMovieModal from "../components/AddMovieModal";
import RemoveFromBowlsModal from "../components/RemoveFromBowlsModal";
import WatchHistoryEntryModal from "../components/WatchHistoryEntryModal";
import WatchHistoryCalendar from "../components/WatchHistoryCalendar";
import WatchHistoryDiary from "../components/WatchHistoryDiary";
import WatchHistorySkeleton from "../components/WatchHistorySkeleton";
import WatchHistoryViewToggle from "../components/WatchHistoryViewToggle";
import WatchedYearLine from "../components/WatchedYearLine";
import { ListSearchField, SearchGlyph, StripNoMatch as StripNoMatchGlyph } from "../components/ListSearch";
import { LIST_SEARCH_THRESHOLD, filterByListQuery } from "../utils/listSearch";
import WatchHistoryShareSheet from "../components/WatchHistoryShareSheet";
import WatchHistoryMoreMenu, { ImportGlyph } from "../components/WatchHistoryMoreMenu";
import ImportHistorySheet from "../components/ImportHistorySheet";
import { undoImport } from "../lib/watchHistoryImport";
import { getPosterUrl } from "../utils/getPosterUrl";
import { notifyBowlChange } from "../lib/bowlChanges";
import { findOwnUndrawnBowlCopies, removeOwnBowlCopies } from "../lib/ownBowlCopies";
import {
  describeSkippedRestores,
  fetchSoloDrawRemovedCopies,
  undoSoloDraw,
} from "../lib/soloDraw";
import { isWithinSoloUndoWindow } from "../utils/watchHistory";
import { supabase } from "../lib/supabase";
import { readAllRows } from "../lib/readAllRows";
import { getTmdbMovieDetails } from "../lib/tmdbApi";
import { getMovieNoteValidationError, normalizeMovieNote } from "../utils/movieNote";
import { updateOwnWatchComment } from "../lib/watchComments";
import { fetchMyMovieRatings, saveMyMovieRating } from "../lib/thumbRatings";
import { getEntryRating, indexRatings, ratingKeyFor, withEntryRating } from "../utils/thumbRatings";
import { getWatchedDate, getWatchedYears, groupWatchHistoryByMonth } from "../utils/watchHistoryTimeline";
import { getLatestWatchedMonth, getMonthBounds, monthOf, resolveMonth } from "../utils/watchHistoryCalendar";
import { readWatchHistoryView, saveWatchHistoryView } from "../utils/watchHistoryView";
import { fetchMyWatchHistoryShareLink } from "../lib/watchHistoryShare";
import {
  buildLetterboxdWatchedCsv,
  getLetterboxdWatchedExportFileName,
} from "../utils/letterboxdExport";

function formatWatchedDate(value) {
  const date = getWatchedDate(value);
  return date ? date.toLocaleDateString() : null;
}

export default function WatchListPage() {
  const [movies, setMovies] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState(null);
  const [selectedDetailMovie, setSelectedDetailMovie] = useState(null);
  // Each open supersedes the last, and closing supersedes them all: a movie
  // answered late must not replace a later one or reopen a closed sheet.
  const detailRequest = useRef(0);
  // Null follows this month. Read once: a page left open past midnight keeps
  // the day it opened on rather than moving under someone's finger.
  const [selectedMonth, setSelectedMonth] = useState(null);
  // Null follows the newest year anything was watched in.
  const [selectedYear, setSelectedYear] = useState(null);
  const [view, setView] = useState(() => readWatchHistoryView());
  const [today] = useState(() => new Date());
  const [isSearching, setIsSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [isEntryEditorOpen, setIsEntryEditorOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState(null);
  // The day tapped on the calendar, which a new entry starts on.
  const [logDate, setLogDate] = useState(null);
  const [entryEditorError, setEntryEditorError] = useState("");
  const [isSavingEntry, setIsSavingEntry] = useState(false);
  const [bowlRemoval, setBowlRemoval] = useState(null);
  const [bowlRemovalError, setBowlRemovalError] = useState("");
  const [isRemovingFromBowls, setIsRemovingFromBowls] = useState(false);
  const [restorableCopies, setRestorableCopies] = useState([]);
  const [restoreNotice, setRestoreNotice] = useState("");
  const [exportNotice, setExportNotice] = useState("");
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  // The import just made, kept so one tap can take it all back out.
  const [lastImport, setLastImport] = useState(null);
  const [isUndoingImport, setIsUndoingImport] = useState(false);
  const [shareLink, setShareLink] = useState(null);
  // "loading", "known" or "failed". Only "known" means the link is what
  // shareLink says: a failed read must never look like having no link.
  const [shareLinkStatus, setShareLinkStatus] = useState("loading");
  // Null until read, and after a failed read: the thumbs stay out rather than
  // show a rated movie as unrated.
  const [ratings, setRatings] = useState(null);
  const [ratingNotice, setRatingNotice] = useState("");
  const rateTaps = useRef(new Map());

  const loadWatchList = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const { data: authData, error: authError } = await supabase.auth.getSession();
      const user = authData?.session?.user;

      if (authError || !user) {
        setMovies([]);
        return;
      }

      const ratingsRequest = fetchMyMovieRatings();
      const { data: watchedRows, error: watchedError } = await readAllRows(() =>
        supabase
          .from("user_watch_events")
          .select(
            "id, source_draw_event_id, source_kind, source_bowl_movie_id, bowl_name, tmdb_id, title, poster_path, release_date, runtime, genres, overview, note, personal_note, watched_on, created_at, updated_at, marked_watched"
          )
          .eq("user_id", user.id)
          .order("watched_on", { ascending: false })
          .order("created_at", { ascending: false })
          .order("id", { ascending: true })
      );

      if (watchedError) {
        console.error("[WatchListPage] Failed to load watch history", watchedError);
        setMovies([]);
        setErrorMessage("Failed to load your watch history.");
        return;
      }

      setMovies(watchedRows || []);
      // Read beside the entries: deleting an entry can take its rating with it.
      const ratingRows = await ratingsRequest;
      setRatings(ratingRows ? indexRatings(ratingRows) : null);
    } catch (error) {
      console.error("[WatchListPage] Unexpected error", error);
      setMovies([]);
      setErrorMessage("Unexpected error loading your watch history.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWatchList();
  }, [loadWatchList]);

  // The sheet offers its controls only once this has answered: before then,
  // or after a failed read, it would show comments as private on a link that
  // shares them and offer to make a link that already exists.
  const loadShareLink = useCallback(async () => {
    setShareLinkStatus("loading");
    const result = await fetchMyWatchHistoryShareLink();
    setShareLink(result.link);
    setShareLinkStatus(result.ok ? "known" : "failed");
  }, []);

  useEffect(() => {
    let active = true;
    fetchMyWatchHistoryShareLink().then((result) => {
      if (!active) return;
      setShareLink(result.link);
      setShareLinkStatus(result.ok ? "known" : "failed");
    });
    return () => {
      active = false;
    };
  }, []);

  const buildDetailMovie = async (movie) => {
    const tmdbId = Number(movie?.tmdb_id ?? movie?.id);
    const shouldFetchTmdbDetails = Number.isInteger(tmdbId) && tmdbId > 0;

    if (!shouldFetchTmdbDetails) {
      return { ...movie };
    }

    let details = null;
    try {
      details = await getTmdbMovieDetails(tmdbId);
    } catch (error) {
      console.error("[WatchListPage] Failed to load TMDB detail enrichment", error);
    }

    return {
      ...(details || {}),
      ...movie,
      bowlMovieId: movie?.id ?? null,
    };
  };

  const rows = useMemo(
    () =>
      (movies || [])
        .map((movie) => {
          const watchedDate = getWatchedDate(movie?.watched_on ?? movie?.drawn_at);

          return {
            ...movie,
            bowlName: movie?.bowl_name || null,
            watchedDate,
            watchedDateLabel: formatWatchedDate(movie?.watched_on ?? movie?.drawn_at),
            createdAt: getWatchedDate(movie?.created_at),
            releaseYear: movie?.release_date ? String(movie.release_date).split("-")[0] : "—",
            posterUrl: getPosterUrl(movie, "w200"),
          };
        })
        .sort(
          (firstMovie, secondMovie) =>
            (secondMovie.watchedDate?.getTime() ?? 0) - (firstMovie.watchedDate?.getTime() ?? 0) ||
            (secondMovie.createdAt?.getTime() ?? 0) - (firstMovie.createdAt?.getTime() ?? 0)
        ),
    [movies]
  );
  const monthBounds = useMemo(() => getMonthBounds(rows, today), [rows, today]);
  const activeMonth = resolveMonth(selectedMonth, monthBounds);
  const watchedYears = useMemo(() => getWatchedYears(rows), [rows]);
  // The calendar's year is the month it is showing; the list's is the one
  // picked. Turning the calendar into another year carries the list along.
  const activeYear =
    view === "calendar" ? activeMonth.year : selectedYear ?? watchedYears[0] ?? today.getFullYear();
  const pickerYears = watchedYears.includes(activeYear)
    ? watchedYears
    : [...watchedYears, activeYear].sort((first, second) => second - first);
  const yearRows = useMemo(
    () => rows.filter((movie) => movie.watchedDate?.getFullYear() === activeYear),
    [rows, activeYear]
  );
  const yearGroups = useMemo(() => groupWatchHistoryByMonth(yearRows), [yearRows]);
  const showMonth = (month) => {
    setSelectedMonth(month);
    setSelectedYear(month.year);
  };
  const showYear = (year) => {
    setSelectedYear(year);
    // The calendar turns to the last month of that year something was watched.
    const latest = getLatestWatchedMonth(
      rows.filter((movie) => movie.watchedDate?.getFullYear() === year),
      today
    );
    if (latest) setSelectedMonth(latest);
  };
  const chooseView = (next) => {
    setView(next);
    saveWatchHistoryView(next);
  };
  // A search spans every month and year: you are looking for a film, not a
  // date. Its results are the diary, with the year on each month.
  const hasQuery = isSearching && query.trim() !== "";
  const searchRows = useMemo(() => (hasQuery ? filterByListQuery(rows, query) : []), [hasQuery, query, rows]);
  const searchGroups = useMemo(() => groupWatchHistoryByMonth(searchRows, { withYear: true }), [searchRows]);
  const canSearch = rows.length > LIST_SEARCH_THRESHOLD;
  const letterboxdExport = useMemo(() => buildLetterboxdWatchedCsv(rows), [rows]);
  const canExportLetterboxd =
    !isLoading && !errorMessage && letterboxdExport.exportedCount > 0;

  // Everything dated, oldest first: a step to the right is a step later, the
  // way the calendar itself turns.
  const timeline = useMemo(() => rows.filter((row) => row.watchedDate).reverse(), [rows]);
  const openMovie = async (movie) => {
    const request = detailRequest.current + 1;
    detailRequest.current = request;
    const detail = await buildDetailMovie(movie);
    if (detailRequest.current !== request) return;
    setSelectedDetailMovie(detail);
    // Read ahead into the details cache, so a swipe lands at once.
    const index = timeline.findIndex((row) => row.id === movie.id);
    [timeline[index + 1], timeline[index - 1]].forEach((row) => row && buildDetailMovie(row));
  };
  const closeMovie = () => {
    detailRequest.current += 1;
    setSelectedDetailMovie(null);
  };
  const detailIndex = selectedDetailMovie ? timeline.findIndex((row) => row.id === selectedDetailMovie.id) : -1;
  const detailPosition = (() => {
    if (detailIndex < 0) return null;
    const date = timeline[detailIndex].watchedDate;
    const sameDay = timeline.filter((row) => row.watchedDate.getTime() === date.getTime());
    return {
      index: detailIndex,
      count: timeline.length,
      day: {
        label: date.toLocaleDateString(undefined, {
          weekday: "short", month: "short", day: "numeric",
          ...(date.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }),
        }),
        index: sameDay.indexOf(timeline[detailIndex]),
        count: sameDay.length,
      },
    };
  })();
  const stepMovie = (direction) => {
    const next = timeline[detailIndex + direction];
    if (!next) return;
    // The page behind turns too, so closing lands beside the movie last seen.
    showMonth(monthOf(next.watchedDate));
    openMovie(next);
  };

  const handleExportLetterboxd = () => {
    if (!canExportLetterboxd) return;

    const blob = new Blob([letterboxdExport.csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = getLetterboxdWatchedExportFileName();
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    // The tooltip cannot be read on a phone, so an export that left titles
    // out says so where everyone sees it.
    const { exportedCount, skippedCount } = letterboxdExport;
    setExportNotice(
      skippedCount > 0
        ? `Exported ${exportedCount} ${exportedCount === 1 ? "movie" : "movies"}. ` +
            `${skippedCount} custom ${skippedCount === 1 ? "title was" : "titles were"} skipped, ` +
            "because Letterboxd can only match movies from the search."
        : ""
    );
  };

  const normalizeGenres = (genres) =>
    Array.isArray(genres)
      ? genres
          .map((genre) => (typeof genre === "string" ? genre : genre?.name))
          .filter(Boolean)
      : [];

  // The rating of the movie the entry sheet is on. An edit asks after the entry
  // itself; a new entry after its movie, so logging a rewatch shows -- and can
  // change or clear -- the thumbs that movie already has.
  const ratingForMovie = (movie) => {
    if (!ratings || !movie) return null;
    if (editingEntry?.id) return getEntryRating(ratings, editingEntry);
    return getEntryRating(ratings, { tmdb_id: Number(movie.tmdb_id ?? movie.id) });
  };

  const handleSaveEntry = async (entry) => {
    const title = String(entry?.title || "").trim();
    if (!title || !entry?.watched_on) {
      setEntryEditorError("Add a title and the date you watched it.");
      return;
    }
    const noteValidationError = getMovieNoteValidationError(entry?.personal_note);
    if (noteValidationError) {
      setEntryEditorError(noteValidationError);
      return;
    }

    setIsSavingEntry(true);
    setEntryEditorError("");

    try {
      let error;
      let data = null;
      let createdTmdbId = null;

      if (editingEntry?.id) {
        ({ error } = await supabase.rpc("update_user_watch_event", {
          p_event_id: editingEntry.id,
          p_title: title,
          p_watched_on: entry.watched_on,
          p_release_date: entry.release_date || null,
          p_note: normalizeMovieNote(entry.personal_note),
          p_set_personal_note: true,
        }));
      } else {
        const tmdbId = Number(entry?.tmdb_id ?? entry?.id);
        createdTmdbId = Number.isInteger(tmdbId) && tmdbId > 0 ? tmdbId : null;
        ({ data, error } = await supabase.rpc("create_manual_watch_event", {
          p_title: title,
          p_watched_on: entry.watched_on,
          p_tmdb_id: createdTmdbId,
          p_poster_path: entry?.poster_path || null,
          p_release_date: entry.release_date || null,
          p_runtime: entry?.runtime || null,
          p_genres: normalizeGenres(entry?.genres),
          p_overview: entry?.overview || null,
          p_note: normalizeMovieNote(entry?.personal_note),
        }));
      }

      if (error) {
        console.error("[WatchListPage] Failed to save watch history entry", error);
        setEntryEditorError(error.message || "Could not save this history entry. Please try again.");
        return;
      }

      // The entry is saved either way; a rating that fails to save is said on
      // the page, where the thumbs it left unset can be tapped again.
      const savedEntry = editingEntry?.id
        ? { ...editingEntry, title }
        : { ...(Array.isArray(data) ? data[0] : data), tmdb_id: createdTmdbId };
      const previousRating = ratingForMovie(entry);
      let ratingFailed = false;
      if (ratings && savedEntry?.id && "rating" in entry && entry.rating !== previousRating) {
        const ratingResult = await saveMyMovieRating(savedEntry.id, entry.rating);
        ratingFailed = !ratingResult.ok;
      }

      setIsEntryEditorOpen(false);
      setEditingEntry(null);
      setLogDate(null);
      // Land on the month the movie went into, so the save is seen happening.
      const savedOn = getWatchedDate(entry.watched_on);
      if (savedOn) showMonth(monthOf(savedOn));
      await loadWatchList();
      setRatingNotice(ratingFailed ? "Saved, but your rating did not. Tap the thumbs to try again." : "");

      if (createdTmdbId) {
        const matches = await findOwnUndrawnBowlCopies({ tmdbId: createdTmdbId });

        if (matches.length > 0) {
          setBowlRemovalError("");
          setBowlRemoval({ title, matches });
        }
      }
    } catch (error) {
      console.error("[WatchListPage] Unexpected error saving watch history entry", error);
      setEntryEditorError("Could not save this history entry. Please try again.");
    } finally {
      setIsSavingEntry(false);
    }
  };

  // Optimistic, because a tap that waits reads as a tap that missed. A failed
  // save puts back that one movie's thumbs and says so -- not the whole index,
  // which would also undo another card rated while this one was saving -- and
  // only when no later tap on the same movie has replaced it.
  const handleRate = async (entry, rating) => {
    if (!ratings || !entry?.id) return;

    const key = ratingKeyFor(entry);
    const tap = (rateTaps.current.get(key) || 0) + 1;
    rateTaps.current.set(key, tap);
    const before = getEntryRating(ratings, entry);
    setRatings((current) => withEntryRating(current, entry, rating));
    setRatingNotice("");

    const result = await saveMyMovieRating(entry.id, rating);
    if (!result.ok && rateTaps.current.get(key) === tap) {
      setRatings((current) => withEntryRating(current, entry, before));
      setRatingNotice(result.message);
    }
  };

  const handleSavePersonalNote = async (entryId, note) => {
    const result = await updateOwnWatchComment(entryId, note);
    if (result.ok) {
      const patch = (row) => (row?.id === entryId ? { ...row, personal_note: result.note } : row);
      setMovies((current) => current.map(patch));
      setSelectedDetailMovie((current) => patch(current));
    }
    return result;
  };

  // Offered from a solo entry rather than at the reveal: drawing alone does not
  // decide anything for the groups you share those copies with, and the lookup
  // has to answer for the bowls as they are now, not as they were that night.
  const handleOfferBowlRemoval = async (entry) => {
    if (!entry?.id || isSavingEntry) return;

    setEntryEditorError("");
    const matches = await findOwnUndrawnBowlCopies({
      tmdbId: Number(entry.tmdb_id),
      bowlMovieId: entry.source_bowl_movie_id || null,
    });

    if (matches.length === 0) {
      setEntryEditorError("This movie is no longer in any of your bowls.");
      return;
    }

    setIsEntryEditorOpen(false);
    setEditingEntry(null);
    setBowlRemovalError("");
    setBowlRemoval({ title: entry.title, matches });
  };

  const handleRemoveFromBowls = async (bowlMovieIds) => {
    if (isRemovingFromBowls) return;

    setIsRemovingFromBowls(true);
    setBowlRemovalError("");

    try {
      const removal = await removeOwnBowlCopies(bowlMovieIds);

      if (!removal.ok) {
        setBowlRemovalError(removal.message);
        return;
      }

      notifyBowlChange({ userId: removal.userId });
      setBowlRemoval(null);
    } finally {
      setIsRemovingFromBowls(false);
    }
  };

  // Read when the editor opens rather than with the list: only this one entry
  // needs it, and only while it is young enough for undo to mean a restore.
  useEffect(() => {
    if (!isEntryEditorOpen || !isWithinSoloUndoWindow(editingEntry)) {
      setRestorableCopies([]);
      return;
    }

    let active = true;
    fetchSoloDrawRemovedCopies(editingEntry.id).then((copies) => {
      if (active) setRestorableCopies(copies);
    });

    return () => {
      active = false;
    };
  }, [isEntryEditorOpen, editingEntry]);

  const handleKeepInBowls = () => {
    if (isRemovingFromBowls) return;

    setBowlRemoval(null);
    setBowlRemovalError("");
  };

  const handleDeleteEntry = async (entry) => {
    if (!entry?.id || isSavingEntry) return;

    setIsSavingEntry(true);
    setEntryEditorError("");
    setRestoreNotice("");

    try {
      // Inside the window a solo entry undoes rather than deletes. With the
      // automatic-removal setting off the two do the same thing; with it on,
      // only undo puts the copies back, and the server refuses the plain
      // deletion for exactly that reason.
      if (isWithinSoloUndoWindow(entry)) {
        const undo = await undoSoloDraw(entry.id);

        if (!undo.ok) {
          setEntryEditorError(undo.message);
          return;
        }

        setIsEntryEditorOpen(false);
        setEditingEntry(null);
        setSelectedDetailMovie(null);
        setRestoreNotice(describeSkippedRestores(undo.skipped));
        if (undo.restored > 0) notifyBowlChange({});
        await loadWatchList();
        return;
      }

      const { error } = await supabase.rpc("delete_user_watch_event", {
        p_event_id: entry.id,
      });

      if (error) {
        console.error("[WatchListPage] Failed to delete watch history entry", error);
        setEntryEditorError(error.message || "Could not remove this history entry. Please try again.");
        return;
      }

      setIsEntryEditorOpen(false);
      setEditingEntry(null);
      setSelectedDetailMovie(null);
      await loadWatchList();
    } catch (error) {
      console.error("[WatchListPage] Unexpected error deleting watch history entry", error);
      setEntryEditorError("Could not remove this history entry. Please try again.");
    } finally {
      setIsSavingEntry(false);
    }
  };

  const handleImported = async (result) => {
    setIsImportOpen(false);
    setLastImport({ ...result, undoError: "" });
    // Land on the month (and year) of the newest movie it brought, so the
    // import is seen in either view.
    const newest = (result.entries || []).map((entry) => entry.watched_on).sort().pop();
    const newestDate = newest ? getWatchedDate(newest) : null;
    if (newestDate) showMonth(monthOf(newestDate));
    await loadWatchList();
  };

  const handleUndoImport = async () => {
    if (!lastImport || isUndoingImport) return;
    setIsUndoingImport(true);
    const result = await undoImport(lastImport.batchId);
    setIsUndoingImport(false);
    if (!result.ok) {
      setLastImport((current) => (current ? { ...current, undoError: result.message } : current));
      return;
    }
    setLastImport(null);
    setSelectedMonth(null);
    setSelectedYear(null);
    await loadWatchList();
  };

  return (
    <div className="page-container py-6 sm:py-8">
      <section className="page-hero mx-auto max-w-5xl">
        {/* The count runs the full width under the title and its buttons, so a
            phone does not break the sentence into a column beside them. */}
        <div className="mb-7 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 border-b border-slate-800 pb-6">
          <div className="contents">
            <h1 className="col-start-1 row-start-1 text-3xl font-semibold tracking-tight text-slate-50 sm:text-4xl">
              Watch History
            </h1>
            {isSearching && (
              <ListSearchField
                className="col-span-2 row-start-2 mt-3 w-full max-w-sm"
                label="Search watch history"
                value={query}
                onChange={setQuery}
                onClose={() => {
                  setIsSearching(false);
                  setQuery("");
                }}
              />
            )}
            {isLoading && !isSearching && (
              <div aria-hidden="true" className="col-span-2 row-start-2 mt-3 flex h-7 items-center">
                <div className="skeleton-block h-3.5 w-36 rounded" />
              </div>
            )}
            {!isSearching && !isLoading && !errorMessage && rows.length > 0 && (
              <WatchedYearLine
                className="col-span-2 row-start-2 mt-3"
                count={yearRows.length}
                years={pickerYears}
                activeYear={activeYear}
                onYearChange={showYear}
                allTimeCount={rows.length}
              >
                {canSearch && (
                  <button
                    type="button"
                    className="-my-1 ml-1 inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-slate-100"
                    aria-label="Search watch history"
                    title="Search watch history"
                    onClick={() => setIsSearching(true)}
                  >
                    <SearchGlyph className="h-[18px] w-[18px]" />
                  </button>
                )}
                <WatchHistoryViewToggle id="watch-history-view" view={view} onChange={chooseView} />
              </WatchedYearLine>
            )}
          </div>
          <div className="col-start-2 row-start-1 flex shrink-0 items-center gap-2">
            <button
              type="button"
              className="icon-btn"
              aria-label="Log a watched movie"
              title="Log a watched movie"
              onClick={() => {
                setEntryEditorError("");
                setEditingEntry(null);
                setLogDate(null);
                setIsEntryEditorOpen(true);
              }}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>
            {/* The skipped count is detail, not status: custom titles have no
                TMDB id for Letterboxd to match, so it rides on the tooltip. */}
            <WatchHistoryMoreMenu
              id="watch-history-more"
              shareOn={Boolean(shareLink)}
              shareDisabled={shareLinkStatus === "loading" && !isShareOpen}
              onShare={() => setIsShareOpen(true)}
              onImport={() => setIsImportOpen(true)}
              onExport={handleExportLetterboxd}
              exportDisabled={!canExportLetterboxd}
              exportTitle={
                letterboxdExport.skippedCount > 0
                  ? `Export all history CSV (${letterboxdExport.exportedCount} exportable, ${letterboxdExport.skippedCount} skipped)`
                  : "Export all history CSV"
              }
            />
          </div>
        </div>

        {lastImport && (
          <div
            className={`${lastImport.partial || lastImport.undoError ? "status-warning" : "status-success"} mb-4 flex flex-wrap items-center justify-between gap-3`}
            role="status"
          >
            <p className="flex items-center gap-2">
              <ImportGlyph className="h-4 w-4 shrink-0" />
              {lastImport.undoError
                || (lastImport.partial
                  ? `${lastImport.imported} from ${lastImport.source} so far. Import the file again for the rest.`
                  : `${lastImport.imported} from ${lastImport.source}`)}
            </p>
            <div className="flex gap-2">
              <button type="button" className="btn btn-ghost" onClick={handleUndoImport} disabled={isUndoingImport}>
                Undo
              </button>
              <button type="button" className="btn btn-ghost" aria-label="Dismiss" onClick={() => setLastImport(null)}>
                ✕
              </button>
            </div>
          </div>
        )}

        {exportNotice && (
          <div className="status-warning mb-4 flex flex-wrap items-center justify-between gap-3" role="status">
            <p>{exportNotice}</p>
            <button type="button" className="btn btn-ghost" onClick={() => setExportNotice("")}>
              Dismiss
            </button>
          </div>
        )}

        {ratingNotice && (
          <div className="status-warning mb-4 flex flex-wrap items-center justify-between gap-3" role="status">
            <p>{ratingNotice}</p>
            <button type="button" className="btn btn-ghost" onClick={() => setRatingNotice("")}>
              Dismiss
            </button>
          </div>
        )}

        {restoreNotice && (
          <div className="status-warning mb-4 flex flex-wrap items-center justify-between gap-3" role="status">
            <p>{restoreNotice}</p>
            <button type="button" className="btn btn-ghost" onClick={() => setRestoreNotice("")}>
              Dismiss
            </button>
          </div>
        )}

        {isLoading ? (
          <WatchHistorySkeleton />
        ) : errorMessage ? (
          <div className="status-error">{errorMessage}</div>
        ) : rows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/35 px-5 py-10 text-center">
            <p className="text-lg font-medium text-slate-200">No watched movies yet</p>
            <p className="mt-2 text-sm text-slate-400">
              Add a movie yourself, or draw one from a bowl to record it automatically.
            </p>
            {/* The person who most needs an import is someone new, and this is
                what they see; once there is a history it waits behind ⋯. */}
            <button type="button" className="btn btn-secondary mt-5" onClick={() => setIsImportOpen(true)}>
              <ImportGlyph className="h-4 w-4" />
              Bring your history from Letterboxd or IMDb
            </button>
          </div>
        ) : hasQuery && searchRows.length === 0 ? (
          <div className="flex justify-center py-10">
            <StripNoMatchGlyph />
          </div>
        ) : !hasQuery && view === "calendar" ? (
          <WatchHistoryCalendar
            rows={rows}
            month={activeMonth}
            bounds={monthBounds}
            today={today}
            onMonthChange={showMonth}
            ratingFor={ratings ? (movie) => getEntryRating(ratings, movie) : null}
            onOpenMovie={openMovie}
            onLogDay={(dateKey) => {
              setEntryEditorError("");
              setEditingEntry(null);
              setLogDate(dateKey);
              setIsEntryEditorOpen(true);
            }}
          />
        ) : (
          <WatchHistoryDiary
            groups={hasQuery ? searchGroups : yearGroups}
            onOpen={(movie) => openMovie(movie)}
            ratingFor={ratings ? (movie) => getEntryRating(ratings, movie) : null}
            showSource
          />
        )}
      </section>

      {selectedDetailMovie && (
        <AddMovieModal
          movie={selectedDetailMovie}
          onStep={detailPosition ? stepMovie : null}
          position={detailPosition}
          neighbors={detailPosition ? { prev: timeline[detailIndex - 1], next: timeline[detailIndex + 1] } : null}
          showWhereToWatch={false}
          showWikipediaLink
          noteHeading="Why it was in the bowl"
          noteCollapsed
          rating={ratings ? {
            value: getEntryRating(ratings, selectedDetailMovie),
            onChange: (next) => handleRate(selectedDetailMovie, next),
          } : null}
          personalComment={{
            entryId: selectedDetailMovie.id,
            note: selectedDetailMovie.personal_note,
            onSave: (note) => handleSavePersonalNote(selectedDetailMovie.id, note),
          }}
          detailPrimaryActionLabel="Edit history"
          onDetailPrimaryAction={async (movie) => {
            setEntryEditorError("");
            closeMovie();
            setEditingEntry(movie);
            setIsEntryEditorOpen(true);
          }}
          onClose={closeMovie}
        />
      )}

      {isShareOpen && (
        <WatchHistoryShareSheet
          key={shareLinkStatus}
          link={shareLink}
          lookupStatus={shareLinkStatus}
          onRetryLookup={loadShareLink}
          posters={rows.slice(0, 5).map((movie) => movie.posterUrl)}
          onLinkChange={setShareLink}
          onClose={() => setIsShareOpen(false)}
        />
      )}

      {isImportOpen && (
        <ImportHistorySheet
          history={movies}
          onClose={() => setIsImportOpen(false)}
          onImported={handleImported}
        />
      )}

      {isEntryEditorOpen && (
        <WatchHistoryEntryModal
          entry={editingEntry}
          defaultWatchedOn={logDate}
          ratingFor={ratings ? ratingForMovie : undefined}
          onClose={() => {
            if (isSavingEntry) return;
            setEntryEditorError("");
            setIsEntryEditorOpen(false);
            setEditingEntry(null);
            setLogDate(null);
          }}
          onSave={handleSaveEntry}
          onDelete={handleDeleteEntry}
          onRemoveFromBowls={
            editingEntry?.source_kind === "solo_draw" ? handleOfferBowlRemoval : null
          }
          restorableCopies={restorableCopies}
          isSaving={isSavingEntry}
          errorMessage={entryEditorError}
        />
      )}

      {bowlRemoval && (
        <RemoveFromBowlsModal
          title={bowlRemoval.title}
          matches={bowlRemoval.matches}
          onKeep={handleKeepInBowls}
          onRemove={handleRemoveFromBowls}
          isRemoving={isRemovingFromBowls}
          errorMessage={bowlRemovalError}
        />
      )}
    </div>
  );
}
