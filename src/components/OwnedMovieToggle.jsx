import useOwnedMovie from "../hooks/useOwnedMovies";
import { OWNED_SERVICE, OWNED_SERVICE_LOGO_URL } from "../utils/ownedMovies";

// "I have it": one tap says you can watch this movie without a service --
// a disc, a copy you bought, a free service the movie data does not know --
// and from then on it counts as one of your services. Pressed, it sits with
// your services in green; tap it again to take it back. On a watched movie's
// sheet it is a smaller pill beside Wikipedia, which is where you mark a
// movie you bought after seeing it. See output/designs/i-have-it.md.
export default function OwnedMovieToggle({ tmdbId, compact = false, className = "" }) {
  const { owned, toggle, isSaving, error } = useOwnedMovie(tmdbId);
  const shape = compact
    ? "rounded-full py-1 pl-1 pr-3"
    : "rounded-lg py-1.5 pl-1.5 pr-3";
  const look = owned
    ? "border-emerald-800/60 bg-emerald-950/30 text-emerald-300"
    : "border-dashed border-slate-600 text-slate-300 hover:border-emerald-700 hover:text-emerald-200";

  return (
    <div className={className}>
      <button
        type="button"
        aria-pressed={owned}
        disabled={isSaving}
        className={`inline-flex items-center gap-2 border text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/70 ${shape} ${look}`}
        onClick={toggle}
      >
        <img
          src={OWNED_SERVICE_LOGO_URL}
          alt=""
          className={`${compact ? "h-5 w-5 rounded-full" : "h-7 w-7 rounded-md"} ${owned ? "" : "opacity-70"}`}
        />
        <span>{OWNED_SERVICE}</span>
        {owned ? (
          <span aria-hidden="true">✓</span>
        ) : (
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
        )}
      </button>
      {error && <p className="mt-2 text-sm text-rose-300" role="alert">{error}</p>}
    </div>
  );
}
