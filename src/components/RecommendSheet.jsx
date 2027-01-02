import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import PaperPlaneGlyph from "./PaperPlaneGlyph";
import useModalFocus from "../hooks/useModalFocus";
import { createRecommendation } from "../lib/recommendations";
import { MAX_RECOMMENDATION_NOTE_LENGTH } from "../utils/recommendations";
import { getPosterUrl } from "../utils/getPosterUrl";

/**
 * Recommend one movie to someone: a line on a slip, then a link handed to the
 * phone's own share sheet. The slip always opens empty. Your comment on the
 * movie is private, so it is never put here for you.
 */
export default function RecommendSheet({ movie, onClose }) {
  const [note, setNote] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [failure, setFailure] = useState("");
  // The link already made, and the words it was made with.
  const [made, setMade] = useState(null);
  const [copied, setCopied] = useState(false);
  const [showLink, setShowLink] = useState(false);
  const dialog = useRef(null);
  const noteField = useRef(null);
  useModalFocus(dialog, { onEscape: onClose });
  const year = movie.release_date ? String(movie.release_date).slice(0, 4) : null;

  const share = async () => {
    if (isBusy) return;
    setIsBusy(true);
    setFailure("");
    setCopied(false);
    setShowLink(false);
    try {
      let url = made?.note === note ? made.url : null;
      if (!url) {
        const result = await createRecommendation({ tmdbId: movie.tmdb_id, note });
        if (!result.ok) {
          setFailure(result.message);
          return;
        }
        url = result.url;
        setMade({ note, url });
      }
      if (navigator.share) {
        try {
          await navigator.share({ url });
          onClose();
          return;
        } catch (error) {
          // Dismissing the share sheet is not a failure worth showing.
          if (error?.name === "AbortError") return;
        }
      }
      try {
        await navigator.clipboard.writeText(url);
        setCopied(true);
      } catch {
        // Neither sharing nor copying was allowed: the link itself is left,
        // to select by hand.
        setShowLink(true);
      }
    } finally {
      setIsBusy(false);
    }
  };

  return createPortal(
    <div className="modal-overlay modal-overlay-type z-[70]" role="presentation">
      <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="recommend-title" className="modal-surface max-w-md overflow-y-auto p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id="recommend-title" className="section-title text-xl">Recommend</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>✕</button>
        </div>
        <div className="flex items-start gap-4">
          {movie.poster_path && (
            <img src={getPosterUrl(movie, "w200")} alt="" className="aspect-[2/3] w-24 shrink-0 rounded-xl object-cover shadow-lg shadow-black/30" />
          )}
          <div className="min-w-0 flex-1">
            <p className="break-words text-lg font-semibold leading-tight text-slate-100">{movie.title}</p>
            {year && <p className="text-sm text-slate-400">{year}</p>}
            <div className="tonight-slip mt-3" onClick={() => noteField.current?.focus()}>
              <textarea
                ref={noteField}
                className="tonight-slip-field"
                aria-label="Why they should watch it (optional)"
                placeholder="Why this one?"
                rows={4}
                maxLength={MAX_RECOMMENDATION_NOTE_LENGTH}
                value={note}
                disabled={isBusy}
                onChange={(event) => {
                  setNote(event.target.value);
                  setCopied(false);
                  setShowLink(false);
                }}
              />
            </div>
          </div>
        </div>
        {failure && <p className="status-error mt-5" role="alert">{failure}</p>}
        {showLink && made && (
          <input
            type="text"
            readOnly
            className="input-field mt-5 text-sm"
            aria-label="Link"
            value={made.url}
            onFocus={(event) => event.target.select()}
          />
        )}
        <button type="button" className="btn btn-primary mt-6 w-full gap-2" onClick={share} disabled={isBusy}>
          <PaperPlaneGlyph className="h-4 w-4" />
          {copied ? "Copied" : "Share link"}
        </button>
        <span className="sr-only" role="status">{copied ? "Link copied" : ""}</span>
      </div>
    </div>,
    document.body
  );
}
