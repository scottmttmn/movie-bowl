import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import BowlAddStatusBanner from "../components/BowlAddStatusBanner";
import BowlIllustration from "../components/BowlIllustration";
import TrailerEmbed from "../components/TrailerEmbed";
import useAuth from "../hooks/useAuth";
import useBowlAdd from "../hooks/useBowlAdd";
import useCreateBowl from "../hooks/useCreateBowl";
import useUserBowls from "../hooks/useUserBowls";
import { fetchRecommendation } from "../lib/recommendations";
import { getTmdbMovieDetails } from "../lib/tmdbApi";
import { getPosterUrl } from "../utils/getPosterUrl";
import { getDisplayInitial } from "../utils/profileIdentity";
import { buildRecommendedNote } from "../utils/recommendations";
import { isSlipKind } from "../utils/slips";

/**
 * What a recommendation link opens: one movie and why someone thinks you would
 * like it. Looking takes no account. Adding it makes it your own slip in your
 * own bowl, with their words on it, and nothing is ever reported back to them.
 */
export default function RecommendationPage() {
  const { token } = useParams();
  const { session, loading: authLoading } = useAuth();
  const [page, setPage] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [isTrailerOpen, setIsTrailerOpen] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const recommendation = await fetchRecommendation(token);
      if (!active) return;
      if (recommendation.status !== "ready") {
        setPage(recommendation);
        return;
      }
      try {
        const movie = await getTmdbMovieDetails(recommendation.tmdbId);
        if (active) setPage({ ...recommendation, movie });
      } catch (error) {
        console.error("[RecommendationPage] Failed to load the movie", error);
        if (active) setPage({ status: "error" });
      }
    })();
    return () => {
      active = false;
    };
  }, [token, attempt]);

  const { movie, note, fromName } = page;
  const year = movie?.release_date ? movie.release_date.slice(0, 4) : null;

  return (
    <div className="page-container max-w-lg pb-16 pt-8">
      {/* A link is meant for the person it was sent to, not for search. */}
      <meta name="robots" content="noindex, nofollow" />
      <main className="page-hero">
        <Link to="/about" className="eyebrow text-rose-300">Movie Bowl</Link>
        {page.status === "loading" ? (
          <p className="mt-4 text-sm text-slate-400" role="status">Loading…</p>
        ) : page.status === "off" ? (
          <p className="mt-4 text-lg font-medium text-slate-200">This link doesn&apos;t go anywhere.</p>
        ) : page.status === "error" ? (
          <div className="mt-4 space-y-3">
            <p className="status-error" role="alert">Could not load this movie.</p>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setPage({ status: "loading" });
                setAttempt((count) => count + 1);
              }}
            >
              Try again
            </button>
          </div>
        ) : (
          <>
            <div className="mt-5 grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-start gap-5">
              <img
                src={getPosterUrl(movie, "w500")}
                alt=""
                className="aspect-[2/3] w-full rounded-xl object-cover shadow-lg shadow-black/40"
              />
              <div className="min-w-0">
                <h1 className="break-words text-2xl font-semibold leading-tight tracking-tight text-slate-50 sm:text-3xl">{movie.title}</h1>
                <p className="mt-2 flex gap-3 text-sm text-slate-400">
                  {year && <span>{year}</span>}
                  {Number(movie.runtime) > 0 && <span>{movie.runtime} min</span>}
                </p>
                {movie.trailer && (
                  <button
                    type="button"
                    className="icon-btn mt-3"
                    aria-label={isTrailerOpen ? "Hide trailer" : "Watch trailer"}
                    aria-expanded={isTrailerOpen}
                    onClick={() => setIsTrailerOpen((open) => !open)}
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor"><path d="M8 4.5v15l12-7.5z" /></svg>
                  </button>
                )}
              </div>
            </div>
            {isTrailerOpen && (
              <div className="surface-card mt-5 aspect-video overflow-hidden">
                <TrailerEmbed trailer={movie.trailer} title={`${movie.title} trailer`} className="h-full w-full" />
              </div>
            )}
            {(note || fromName) && (
              <figure className="tonight-slip mx-1 mt-6 px-5 py-4">
                {fromName && <span aria-hidden="true" className="tonight-slip-avatar">{getDisplayInitial(fromName)}</span>}
                {note && <blockquote>{note}</blockquote>}
                {fromName && (
                  <figcaption className={note ? "mt-2 text-right text-sm font-semibold opacity-70" : "font-semibold"}>
                    {note ? fromName : `Recommended by ${fromName}`}
                  </figcaption>
                )}
              </figure>
            )}
            <div className="mt-7">
              {authLoading ? (
                <span aria-hidden="true" className="skeleton-block block h-12 rounded-xl" />
              ) : session ? (
                <AddToBowl key={token} movie={movie} note={buildRecommendedNote({ note, fromName })} />
              ) : (
                <SignInToAdd />
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function AddButton({ children, ...props }) {
  return (
    <button type="button" className="btn btn-primary w-full gap-3 py-3 text-base" {...props}>
      <BowlIllustration className="h-7 w-10 shrink-0" />
      <span className="min-w-0 truncate">{children}</span>
    </button>
  );
}

// Signing in comes back to this page, where the same button adds it.
function SignInToAdd() {
  const navigate = useNavigate();
  const location = useLocation();
  return <AddButton onClick={() => navigate("/login", { state: { from: location } })}>Add to my bowl</AddButton>;
}

function AddToBowl({ movie, note }) {
  const { bowls, defaultBowlId, loading, isRemembered, error, refresh } = useUserBowls();
  const { setDestination, submit, pending, additions, unresolved } = useBowlAdd();
  const [chosenId, setChosenId] = useState(null);
  // An anything bowl holds no movies.
  const movieBowls = bowls.filter((bowl) => !isSlipKind(bowl.kind));
  const bowl = movieBowls.find(({ id }) => id === chosenId)
    || movieBowls.find(({ id }) => id === defaultBowlId)
    || movieBowls[0]
    || null;
  // The add session outlives this page, so a copy added before it opened, to
  // whichever bowl, is not this recommendation being added.
  const [earlierIds] = useState(() => new Set(additions.map((entry) => entry.movie.id)));
  const added = additions.find((entry) => !earlierIds.has(entry.movie.id) && Number(entry.movie.tmdb_id) === Number(movie.id));
  const isUnsettled = unresolved.some(({ operation }) => operation.bowlId === bowl?.id && Number(operation.movie.id) === Number(movie.id));

  const add = () => {
    setDestination(bowl);
    void submit({ ...movie, note });
  };

  if (added) {
    return (
      <Link to={`/bowl/${added.bowlId}`} className="btn btn-secondary w-full gap-3 py-3 text-base">
        <BowlIllustration className="h-7 w-10 shrink-0" />
        <span className="min-w-0 truncate"><span aria-hidden="true">✓ </span>In {added.bowlName}</span>
      </Link>
    );
  }
  // The list this device remembers can name a bowl that is gone, and "none"
  // before the first answer is not an answer.
  if (loading && (isRemembered || bowls.length === 0)) {
    return <span aria-hidden="true" className="skeleton-block block h-12 rounded-xl" />;
  }
  if (error && !bowl) {
    return (
      <div className="space-y-3">
        <p className="status-error" role="alert">{error}</p>
        <button type="button" className="btn btn-secondary" onClick={() => refresh({ force: true })}>Retry</button>
      </div>
    );
  }
  if (!bowl) return <FirstBowl bowls={bowls} refresh={refresh} />;
  return (
    <div className="space-y-3">
      {movieBowls.length > 1 && (
        <select
          className="input-field"
          aria-label="Bowl"
          value={bowl.id}
          disabled={pending}
          onChange={(event) => setChosenId(event.target.value)}
        >
          {movieBowls.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      )}
      <AddButton onClick={add} disabled={pending || isUnsettled}>{pending ? "Adding…" : `Add to ${bowl.name}`}</AddButton>
      {/* A refused or unconfirmed add, said the way the rest of the app says
          it. Without the top nav, this page is where it has to show. */}
      <div className="-mx-4"><BowlAddStatusBanner /></div>
    </div>
  );
}

// Someone new has no bowl to put it in yet, so naming one comes first.
function FirstBowl({ bowls, refresh }) {
  const ownedBowlCount = bowls.filter(({ role }) => role === "Owner").length;
  const { bowlName, setBowlName, create, isCreating, errorMessage } = useCreateBowl({ ownedBowlCount, refresh });
  const handleSubmit = useCallback((event) => {
    event.preventDefault();
    void create();
  }, [create]);
  return (
    <form className="space-y-3" onSubmit={handleSubmit}>
      <input
        type="text"
        className="input-field"
        aria-label="Bowl name"
        placeholder="Name your bowl"
        value={bowlName}
        disabled={isCreating}
        onChange={(event) => setBowlName(event.target.value)}
      />
      <button type="submit" className="btn btn-primary w-full" disabled={isCreating || !bowlName.trim()}>
        {isCreating ? "Creating…" : "Create bowl"}
      </button>
      {errorMessage && <p className="status-error" role="alert">{errorMessage}</p>}
    </form>
  );
}
