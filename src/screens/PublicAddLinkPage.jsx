import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import bowlImage from "../assets/movie-bowl.webp";
import MovieSearch from "../components/MovieSearch";
import { consumeAddLink, getAddLinkMetadata } from "../lib/addLinks";

const MAX_SLIPS_SHOWN = 8;
const SLIP_TILTS = [-4, 3, -2, 5];

// One blank paper slip for each movie the guest can still add.
function SlipsLeft({ count }) {
  const extra = count - MAX_SLIPS_SHOWN;
  return (
    <div className="mt-4 flex items-center gap-2" role="img" aria-label={`${count} ${count === 1 ? "movie" : "movies"} left to add`}>
      {Array.from({ length: Math.min(count, MAX_SLIPS_SHOWN) }, (_, index) => (
        <span
          key={index}
          className="h-5 w-8 rounded-[3px] bg-[#fbf8f1] shadow-md shadow-black/50"
          style={{ transform: `rotate(${SLIP_TILTS[index % SLIP_TILTS.length]}deg)` }}
        />
      ))}
      {extra > 0 && <span className="ml-1 text-sm font-semibold text-slate-300">+{extra}</span>}
    </div>
  );
}

export default function PublicAddLinkPage() {
  const { token } = useParams();
  const [metadata, setMetadata] = useState({
    status: "loading",
    bowlName: "Movie Bowl",
    remainingAdds: 0,
    defaultContributorName: "",
  });
  const [errorMessage, setErrorMessage] = useState(null);
  const [actionMessage, setActionMessage] = useState(null);
  const [contributorName, setContributorName] = useState("");
  // Movies this visit added, so their rows show it while the search stays.
  const [addedIds, setAddedIds] = useState(() => new Set());

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (!token) {
        setMetadata({ status: "not_found", bowlName: "Movie Bowl", remainingAdds: 0, defaultContributorName: "" });
        return;
      }

      setErrorMessage(null);

      try {
        const next = await getAddLinkMetadata(token);
        if (!cancelled) {
          setMetadata(next);
          setContributorName(next.defaultContributorName || "");
        }
      } catch {
        if (!cancelled) {
          setErrorMessage("Could not load this add link.");
          setMetadata({ status: "not_found", bowlName: "Movie Bowl", remainingAdds: 0, defaultContributorName: "" });
        }
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const isLinkActive = metadata.status === "active" && metadata.remainingAdds > 0;

  const statusText = useMemo(() => {
    if (metadata.status === "loading") return "Loading add link…";
    if (metadata.status === "exhausted") return "This add link has already been used up.";
    if (metadata.status === "not_found") return "This add link is not valid.";
    return null;
  }, [metadata.status]);

  const handleAddMovie = async (movie) => {
    if (!token) return false;

    setActionMessage(null);
    setErrorMessage(null);

    try {
      const result = await consumeAddLink(token, movie, contributorName);
      if (Number(movie?.id) > 0) setAddedIds((previous) => new Set(previous).add(Number(movie.id)));
      setMetadata((prev) => ({
        ...prev,
        status: result.remainingAdds > 0 ? "active" : "exhausted",
        bowlName: result.bowlName || prev.bowlName,
        remainingAdds: Number(result.remainingAdds || 0),
        defaultContributorName: prev.defaultContributorName || "",
      }));
      setActionMessage(
        result.remainingAdds > 0
          ? `Movie added as ${result.addedByName}. ${result.remainingAdds} add${result.remainingAdds === 1 ? "" : "s"} remaining.`
          : `Movie added as ${result.addedByName}. This link is now used up.`
      );
      return { ok: true };
    } catch (error) {
      const message = error?.message || "Failed to add movie through link.";
      setErrorMessage(message);
      const normalized = message.toLowerCase();
      if (normalized.includes("exhausted")) {
        setMetadata((prev) => ({ ...prev, status: "exhausted", remainingAdds: 0 }));
      } else if (normalized.includes("not found")) {
        setMetadata((prev) => ({ ...prev, status: "not_found", remainingAdds: 0 }));
      }
      return {
        ok: false,
        code: error?.code || "add_failed",
        message,
      };
    }
  };

  return (
    <div className="page-container py-8 sm:py-12">
      <main className="page-hero mx-auto max-w-4xl">
        <div className="flex flex-col items-center text-center">
          <img src={bowlImage} alt="" className="h-28 w-28 object-contain" />
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-50 sm:text-4xl">{metadata.bowlName}</h1>
          {isLinkActive && (
            <>
              <p className="mt-1.5 text-slate-300">What should we watch?</p>
              <SlipsLeft count={metadata.remainingAdds} />
            </>
          )}
        </div>

        {actionMessage && <div className="status-success mt-4">{actionMessage}</div>}
        {errorMessage && <div className="status-error mt-4">{errorMessage}</div>}

        {!isLinkActive ? (
          // The last add's own message already says the link is used up.
          !actionMessage && (
            <p className="mt-6 rounded-2xl border border-slate-700 bg-slate-950/60 p-5 text-center text-sm text-slate-300">
              {statusText || "This add link is unavailable."}
            </p>
          )
        ) : (
          <div className="mt-6">
            <MovieSearch onAddMovie={handleAddMovie} userStreamingServices={[]} keepResultsAfterAdd justAddedIds={addedIds} />
            <div className="mt-5 flex items-center gap-3 border-t border-slate-800 pt-5">
              <label htmlFor="public-add-link-contributor-name" className="text-sm text-slate-400">From</label>
              <input
                id="public-add-link-contributor-name"
                name="public_add_link_contributor_name"
                type="text"
                autoComplete="name"
                value={contributorName}
                onChange={(event) => setContributorName(event.target.value)}
                placeholder="Your name"
                className="input-field max-w-xs"
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
