import { BowlThumbs } from "./MovieThumbs";
import { getPosterUrl } from "../utils/getPosterUrl";

/**
 * The bowl's last draw, asking for your thumb. The same thumbs, and the same
 * rate to reveal, as the movie's sheet in Watched: whoever has rated sits face
 * down until you pick. One phrase and the poster say what it is about.
 */
export default function HowWasItCard({ movie, value = null, others = [], me = null, onChange, onDismiss, error = "" }) {
  if (!movie) return null;
  const hasPoster = Boolean(movie.poster_path);

  return (
    <section
      aria-label={`How was ${movie.title}?`}
      className="panel how-was-it-card mt-5 w-full max-w-full min-w-0"
    >
      <div className="flex items-start gap-4">
        {hasPoster ? (
          <img
            src={getPosterUrl(movie, "w200")}
            alt=""
            className="h-28 w-[4.7rem] flex-shrink-0 rounded-lg object-cover shadow-lg shadow-black/40"
          />
        ) : (
          <div className="flex h-28 w-[4.7rem] flex-shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 p-1.5">
            <p className="line-clamp-4 text-center text-[11px] font-semibold text-slate-200">{movie.title}</p>
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-base font-semibold text-white">How was it?</p>
              <p className="truncate text-sm text-slate-400">{movie.title}</p>
            </div>
            <button
              type="button"
              className="icon-btn -mr-1 -mt-1 h-9 w-9 flex-shrink-0 text-slate-400"
              aria-label="Not now"
              onClick={onDismiss}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <div className="mt-3">
            <BowlThumbs title={movie.title} value={value} onChange={onChange} others={others} me={me} />
          </div>
          {error && <p className="mt-2 text-sm text-rose-300" role="alert">{error}</p>}
        </div>
      </div>
    </section>
  );
}
