import useOwnedMovie from "../hooks/useOwnedMovies";
import { COPY_PLACES, OWNED_SERVICE, OWNED_SERVICE_LOGO_URL } from "../utils/ownedMovies";
import ServiceLogo from "./ServiceLogo";

const PLACE_GLYPHS = {
  disc: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2.5" /></>,
  other: <path d="M6 12h.01M12 12h.01M18 12h.01" strokeWidth="3.6" />,
};

// Where your copy is, asked only once you have one: a disc, one of the two
// stores the app can open, or somewhere else. Never required, and pressing the
// chosen one again takes it back.
function CopyPlacePicker({ place, onChoose, disabled }) {
  return (
    <div role="group" aria-label="Where your copy is" className="mt-2 flex flex-wrap gap-1.5">
      {COPY_PLACES.map(({ id, label, store }) => (
        <button
          key={id}
          type="button"
          aria-pressed={place === id}
          aria-label={label}
          title={label}
          disabled={disabled}
          onClick={() => onChoose(id)}
          className={`rounded-xl border p-1.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/70 ${
            place === id
              ? "border-emerald-500 bg-emerald-950/40 ring-1 ring-emerald-500/60"
              : "border-slate-700 opacity-60 hover:opacity-100"
          }`}
        >
          {store ? (
            <ServiceLogo service={store} className="h-8 w-8" />
          ) : (
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-700 text-slate-100">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">{PLACE_GLYPHS[id]}</svg>
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

// "I have it": one tap says you can watch this movie without a service --
// a disc, a copy you bought, a free service the movie data does not know --
// and from then on it counts as one of your services. Pressed, it sits with
// your services in green; tap it again to take it back. On a watched movie's
// sheet it is a smaller pill beside Wikipedia, which is where you mark a
// movie you bought after seeing it, and it does not ask where. See
// output/designs/i-have-it.md.
export default function OwnedMovieToggle({ tmdbId, compact = false, className = "" }) {
  const { owned, place, toggle, choosePlace, isSaving, error } = useOwnedMovie(tmdbId);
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
      {owned && !compact && <CopyPlacePicker place={place} onChoose={choosePlace} disabled={isSaving} />}
      {error && <p className="mt-2 text-sm text-rose-300" role="alert">{error}</p>}
    </div>
  );
}
