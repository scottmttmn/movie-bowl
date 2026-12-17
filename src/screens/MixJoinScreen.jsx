import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import BowlArt from "../components/BowlArt";
import BowlCountGlyph from "../components/BowlCountGlyph";
import BowlIllustration from "../components/BowlIllustration";
import useAuth from "../hooks/useAuth";
import useMixJoin from "../hooks/useMixJoin";
import useUserBowls from "../hooks/useUserBowls";
import { getPosterUrl } from "../utils/getPosterUrl";
import { summarizeOwnMovies } from "../utils/bowlMix";
import { getDisplayInitial } from "../utils/profileIdentity";

function Check({ on }) {
  return (
    <span
      aria-hidden="true"
      className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 transition ${
        on ? "border-sky-500 bg-sky-600 text-white" : "border-slate-600 bg-transparent text-transparent"
      }`}
    >
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
    </span>
  );
}

function Poster({ movie, className, style }) {
  const url = getPosterUrl(movie, "w185");
  return url ? (
    <img src={url} alt="" className={`rounded-lg object-cover ${className}`} style={style} />
  ) : (
    <span className={`grid place-items-center rounded-lg bg-slate-800 p-1 text-center text-[0.6rem] leading-tight text-slate-300 ${className}`} style={style}>
      {movie.title}
    </span>
  );
}

/**
 * What a friend sees after scanning a bowl's code (the one-night mix): whose
 * bowl it is, their own movie bowls with how many of their own titles each
 * holds, the posters that would come along, and one button. Once in, the same
 * page shows them in, and takes the movies back.
 */
export default function MixJoinScreen() {
  const { token } = useParams();
  const { session } = useAuth();
  const userId = session?.user?.id || null;
  const { bowls, loading: bowlsLoading } = useUserBowls();
  const mix = useMixJoin(token, userId);
  const [off, setOff] = useState(() => new Set());

  const ownBowls = useMemo(() => {
    const hostId = mix.invite?.bowlId;
    return (bowls || []).filter((bowl) => bowl.kind === "movies" && bowl.id !== hostId);
  }, [bowls, mix.invite?.bowlId]);
  const ownBowlIds = useMemo(() => new Set(ownBowls.map((bowl) => bowl.id)), [ownBowls]);
  const ownMovies = useMemo(() => mix.ownMovies.filter((row) => ownBowlIds.has(row.bowl_id)), [mix.ownMovies, ownBowlIds]);
  const summary = useMemo(() => summarizeOwnMovies(ownMovies, []), [ownMovies]);
  const bowlsWithMovies = ownBowls.filter((bowl) => summary.countFor(bowl.id) > 0);
  const chosenIds = bowlsWithMovies.map((bowl) => bowl.id).filter((id) => !off.has(id));
  const coming = summarizeOwnMovies(ownMovies, chosenIds).titles;
  const joinedIds = mix.invite?.joinedBowlIds || null;
  const joinedTitles = joinedIds ? summarizeOwnMovies(ownMovies, joinedIds).titles : [];

  const toggle = (bowlId) => setOff((previous) => {
    const next = new Set(previous);
    if (next.has(bowlId)) next.delete(bowlId);
    else next.add(bowlId);
    return next;
  });

  const isLoading = mix.status === "loading" || bowlsLoading;
  const hostInitial = getDisplayInitial(mix.invite?.hostName || mix.invite?.bowlName || "");

  return (
    <div className="page-container max-w-lg pb-16">
      {mix.status === "error" ? (
        <div className="mt-10 flex flex-col items-center gap-4 text-center">
          <BowlIllustration className="h-20 w-28 opacity-60" />
          <p role="alert" className="text-slate-300">{mix.error}</p>
          <Link to="/" className="btn btn-secondary">Open Movie Bowl</Link>
        </div>
      ) : (
        <>
          <div className="mt-2 flex flex-col items-center text-center">
            <div className="relative">
              <BowlIllustration className="h-20 w-28" />
              {mix.invite?.hostName && (
                <span aria-hidden="true" className="absolute -right-3 -top-1 inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-700 bg-slate-950 text-sm font-semibold uppercase text-slate-200">
                  {hostInitial}
                </span>
              )}
            </div>
            <h1 className="mt-2 text-2xl font-semibold text-slate-100">
              {mix.invite?.bowlName || <span className="skeleton-block inline-block h-7 w-40 rounded" />}
            </h1>
            {mix.invite?.hostName && <p className="mt-1 text-sm text-slate-400">{mix.invite.hostName}</p>}
          </div>

          {isLoading ? (
            <div className="panel mt-6 space-y-3 p-4" aria-busy="true">
              <span className="skeleton-block block h-10 rounded-xl" />
              <span className="skeleton-block block h-10 rounded-xl" />
            </div>
          ) : mix.invite?.isMember ? (
            <div className="mt-8 flex flex-col items-center gap-4 text-center">
              <p className="text-slate-300">You&apos;re already in this bowl.</p>
              <Link to={`/bowl/${mix.invite.bowlId}`} className="btn btn-primary">Open it</Link>
            </div>
          ) : joinedIds ? (
            <div className="mt-8 flex flex-col items-center gap-5">
              <span className="grid h-16 w-16 place-items-center rounded-full bg-sky-600 text-white shadow-lg shadow-sky-900/50">
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                <span className="sr-only">Your movies are in</span>
              </span>
              <div className="flex -space-x-6" aria-hidden="true">
                {joinedTitles.slice(0, 6).map((movie, index, shown) => (
                  <Poster
                    key={movie.id}
                    movie={movie}
                    className="h-24 w-16 ring-2 ring-slate-950"
                    style={{ transform: `rotate(${(index - (shown.length - 1) / 2) * 4}deg)` }}
                  />
                ))}
              </div>
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-300">
                <BowlCountGlyph kind="movies" className="h-4 w-4" />{mix.joinedCount ?? joinedTitles.length}
              </span>
              <button type="button" className="btn btn-ghost text-slate-400" onClick={() => mix.leave()} disabled={mix.busy}>
                Take them back
              </button>
            </div>
          ) : bowlsWithMovies.length === 0 ? (
            <div className="mt-8 flex flex-col items-center gap-4 text-center">
              <p className="text-slate-300">You don&apos;t have any movies in a bowl to bring yet.</p>
              <Link to="/bowls" className="btn btn-secondary">Your bowls</Link>
            </div>
          ) : (
            <>
              <ul className="panel mt-6 divide-y divide-slate-800/80 p-2">
                {bowlsWithMovies.map((bowl) => {
                  const on = !off.has(bowl.id);
                  const count = summary.countFor(bowl.id);
                  return (
                    <li key={bowl.id}>
                      <button
                        type="button"
                        aria-pressed={on}
                        aria-label={`${bowl.name}, ${count === 1 ? "1 of your movies" : `${count} of your movies`}`}
                        onClick={() => toggle(bowl.id)}
                        className="flex w-full items-center gap-3 rounded-xl px-2 py-3 text-left transition hover:bg-slate-800/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-800/60"
                      >
                        <BowlArt kind={bowl.kind} emoji={bowl.emoji} className="h-8 w-8" />
                        <span aria-hidden="true" className={`min-w-0 flex-1 truncate font-medium ${on ? "text-slate-100" : "text-slate-500"}`}>{bowl.name}</span>
                        <span aria-hidden="true" className={`inline-flex items-center gap-1 text-sm font-semibold ${on ? "text-slate-300" : "text-slate-600"}`}>
                          <BowlCountGlyph kind="movies" className="h-4 w-4" />{count}
                        </span>
                        <Check on={on} />
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-5 flex gap-2 overflow-hidden" aria-hidden="true">
                {coming.slice(0, 8).map((movie) => (
                  <Poster key={movie.id} movie={movie} className="h-24 w-16 shrink-0" />
                ))}
              </div>
              {mix.actionError && <p role="alert" className="status-error mt-4 rounded-2xl px-3 py-2 text-sm">{mix.actionError}</p>}
              <button
                type="button"
                className="btn btn-primary mt-6 w-full gap-2 py-3 text-base"
                disabled={chosenIds.length === 0 || mix.busy}
                onClick={() => mix.join(chosenIds)}
                aria-label={`Bring ${coming.length === 1 ? "1 movie" : `${coming.length} movies`}`}
              >
                Bring
                <span aria-hidden="true" className="inline-flex items-center gap-1">
                  <BowlCountGlyph kind="movies" className="h-4 w-4" />{coming.length}
                </span>
              </button>
            </>
          )}
        </>
      )}
    </div>
  );
}
