import { useId, useState } from "react";
import { HeaderSearchButton, ListSearchField, StripNoMatch } from "./ListSearch";
import { LIST_SEARCH_THRESHOLD, filterByListQuery } from "../utils/listSearch";
import WatchedMovieCard from "./WatchedMovieCard";
import MovieStripSkeleton from "./MovieStripSkeleton";
import SectionChevron from "./SectionChevron";
import { useBowlKind } from "../context/BowlKindContext";
import { getBowlKindWords, isSlipKind } from "../utils/slips";
import { getBowlVerdict } from "../utils/thumbRatings";

export default function WatchedMoviesStrip({
  movies = [],
  onSelectMovie,
  // Thumbs by draw, from useBowlWatchedRatings; null shows none.
  ratings = null,
  isExpanded = true,
  isLoading = false,
  // What the count read last time, shown while loading instead of a zero that
  // only means "not loaded yet". Null shows no count until the rows arrive.
  heldCount = null,
  onToggleExpanded,
}) {
  const kind = useBowlKind();
  const [isSearching, setIsSearching] = useState(false);
  const [query, setQuery] = useState("");
  const canSearch = movies.length > LIST_SEARCH_THRESHOLD;
  const shownMovies = isSearching ? filterByListQuery(movies, query) : movies;
  const heading = getBowlKindWords(kind).drawn;
  // Nothing watched last time is shown the same way while loading: it is the
  // likeliest answer, and the strip does not open itself a second later.
  const isEmpty = isLoading ? heldCount === 0 : movies.length === 0;
  // Empty is shown by the empty card, so it carries no "0 watched" either.
  const watchedCount = isEmpty ? null : isLoading ? heldCount : movies.length;
  const watchedCountLabel = typeof watchedCount !== "number"
    ? ""
    : isSlipKind(kind)
      ? String(watchedCount)
      : watchedCount === 1 ? "1 watched" : `${watchedCount} watched`;
  const listId = useId();
  const isCollapsible = typeof onToggleExpanded === "function";

  return (
    <section className="watched-movies-strip mt-1 w-full min-w-0">
      <div className={`${isExpanded || isEmpty ? "mb-3" : ""} flex items-center gap-1`}>
        {isCollapsible && !isEmpty ? (
          <h3 className="min-w-0">
            <button
              type="button"
              className="section-toggle"
              aria-expanded={isExpanded}
              aria-controls={listId}
              onClick={() => {
                // Folding the strip away ends the search with it.
                setIsSearching(false);
                setQuery("");
                onToggleExpanded();
              }}
            >
              <TicketGlyph />
              <span className="section-title text-base">{heading}</span>
              <span className="text-xs font-semibold text-slate-400">{watchedCountLabel}</span>
              <SectionChevron open={isExpanded} />
            </button>
          </h3>
        ) : (
          <div className="flex items-baseline gap-2">
            <TicketGlyph />
            <h3 className="section-title text-base">{heading}</h3>
            <span className="text-xs font-semibold text-slate-400">{watchedCountLabel}</span>
          </div>
        )}
        {isExpanded && canSearch && !isSearching && (
          <HeaderSearchButton label="Search watched movies" onClick={() => setIsSearching(true)} />
        )}
      </div>
      {/* An empty list while the bowl is still loading is indistinguishable
          from a bowl nobody has watched from, and it collapses to nothing --
          so the cards arriving push everything below them down. */}
      {isExpanded && isLoading && !isEmpty && (
        <div className="pb-3 pt-1">
          <MovieStripSkeleton count={3} label="Loading watched movies…" />
        </div>
      )}
      {isEmpty && (
        <div className="pb-3 pt-1">
          <div className="watched-empty" role="img" aria-label={isSlipKind(kind) ? "Nothing drawn yet" : "Nothing watched yet"}>
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z" /><path d="M9 6v12" strokeDasharray="2 2" /></svg>
          </div>
        </div>
      )}
      {isExpanded && !isLoading && !isEmpty && (
        <>
        {isSearching && (
          <ListSearchField
            className="mb-2 max-w-sm"
            label="Search watched movies"
            value={query}
            onChange={setQuery}
            onClose={() => {
              setIsSearching(false);
              setQuery("");
            }}
          />
        )}
        <div id={listId} className="flex flex-nowrap gap-3 overflow-x-auto pb-3 pt-1">
          {isSearching && shownMovies.length === 0 && <StripNoMatch />}
          {shownMovies.map((movie) => (
            <WatchedMovieCard
              key={movie.id}
              movie={movie}
              onClick={(selected) => onSelectMovie?.(selected, shownMovies)}
              myRating={ratings?.get(movie.drawEventId ?? movie.id)?.mine ?? null}
              verdict={getBowlVerdict(ratings?.get(movie.drawEventId ?? movie.id))}
            />
          ))}
        </div>
        </>
      )}
    </section>
  );
}

function TicketGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="section-glyph section-glyph-watched" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"><path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z" /><path d="M9 6v12" strokeDasharray="2 2" /></svg>
  );
}
