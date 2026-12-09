import MovieActionCard from "./MovieActionCard";
import { ListSearchField, StripNoMatch } from "./ListSearch";
import { filterByListQuery } from "../utils/listSearch";
import StarterPackMark from "./StarterPackMark";
import { MY_MOVIE_ELIGIBILITY_STATUS } from "../hooks/useMyMovieEligibility";
import { DEFAULT_DRAW_METHOD, getDrawMethod } from "../utils/drawMethods";
import { useBowlKind } from "../context/BowlKindContext";
import { inBowlWords } from "../utils/slips";

export default function MyMoviesStrip({
  movies,
  bowlId = null,
  onViewMovie,
  eligibilityStatus = MY_MOVIE_ELIGIBILITY_STATUS.idle,
  eligibleMovieIds = [],
  onRunEligibilityLookups,
  drawMethod = DEFAULT_DRAW_METHOD,
  onTogglePin,
  packPeople = {},
  userStreamingServices = [],
  fetchProviders,
  // Opened from the magnifier in the section header, which the dashboard owns.
  isSearching = false,
  query = "",
  onQueryChange,
  onCloseSearch,
}) {
  const kind = useBowlKind();
  const hasResolvedEligibility = eligibilityStatus === MY_MOVIE_ELIGIBILITY_STATUS.ready;
  const eligibleIdSet = new Set((eligibleMovieIds || []).map((id) => String(id)));
  const method = getDrawMethod(drawMethod);
  const ownMovies = movies.filter((movie) => movie.source !== "pack");
  const packMovies = movies.filter((movie) => movie.source === "pack");
  const persistedMovies = ownMovies.filter((movie) => movie.local_status !== "syncing");
  const syncingMovies = ownMovies.filter((movie) => movie.local_status === "syncing");
  const isEligible = (movie) => eligibleIdSet.has(String(movie.id));
  // The person's own picks lead and the pack follows them, each eligible first.
  const orderedMovies = hasResolvedEligibility
    ? [
        ...persistedMovies.filter((movie) => movie.is_pinned && isEligible(movie)),
        ...persistedMovies.filter((movie) => !movie.is_pinned && isEligible(movie)),
        ...persistedMovies.filter((movie) => !isEligible(movie)),
        ...syncingMovies,
        ...packMovies.filter(isEligible),
        ...packMovies.filter((movie) => !isEligible(movie)),
      ]
    : [
        ...persistedMovies.filter((movie) => movie.is_pinned),
        ...persistedMovies.filter((movie) => !movie.is_pinned),
        ...syncingMovies,
        ...packMovies,
      ];

  const shownMovies = isSearching ? filterByListQuery(orderedMovies, query) : orderedMovies;

  // The cards a sheet opened from this strip can step through: what is
  // showing, in order, less any still saving, which has no sheet yet.
  const steppableMovies = shownMovies.filter((movie) => movie.local_status !== "syncing");

  return (
    <section className="my-movies-strip mt-1 w-full min-w-0">
      {method.pinNote && (
        <p className="mb-3 text-xs text-slate-400">{inBowlWords(kind, method.pinNote)}</p>
      )}
      {eligibilityStatus === MY_MOVIE_ELIGIBILITY_STATUS.manual && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2">
          <p className="text-xs text-slate-300">{inBowlWords(kind, "Check more than 100 movies against the current filters.")}</p>
          <button
            type="button"
            className="text-sm font-medium text-rose-300 hover:text-rose-200"
            onClick={onRunEligibilityLookups}
          >
            Check filter matches
          </button>
        </div>
      )}
      {eligibilityStatus === MY_MOVIE_ELIGIBILITY_STATUS.checking && (
        <p className="mb-2 text-xs text-slate-400" role="status">
          Previewing filter matches…
        </p>
      )}
      {isSearching && (
        <ListSearchField
          className="mb-2 max-w-sm"
          label="Search my movies"
          value={query}
          onChange={onQueryChange}
          onClose={onCloseSearch}
        />
      )}
      <div className="flex flex-nowrap gap-3 overflow-x-auto pb-3 pt-1">
        {isSearching && shownMovies.length === 0 && <StripNoMatch />}
        {shownMovies.map((movie) => {
          const isPack = movie.source === "pack";
          const isFilterExcluded =
            hasResolvedEligibility && movie.local_status !== "syncing" && !isEligible(movie);

          return (
            <MovieActionCard
              key={`${movie.source}:${movie.id}`}
              movie={movie}
              bowlId={bowlId}
              onViewDetails={(viewed) => onViewMovie?.(viewed, steppableMovies)}
              disableWhileSyncing
              userStreamingServices={userStreamingServices}
              fetchProviders={fetchProviders}
              isFilterExcluded={isFilterExcluded}
              isPinned={!isPack && Boolean(movie.is_pinned)}
              onTogglePin={method.honorsPin && !isFilterExcluded && !isPack ? onTogglePin : undefined}
              cornerMark={isPack ? <StarterPackMark movie={movie} people={packPeople} /> : null}
            />
          );
        })}
      </div>
    </section>
  );
}
