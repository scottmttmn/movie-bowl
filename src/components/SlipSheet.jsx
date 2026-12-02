import { useEffect, useRef, useState } from "react";
import PaperSlip from "./PaperSlip";
import { getMovieAttributionLabel } from "../utils/drawBuckets";
import { describeSlipLink } from "../utils/slips";

function Icon({ children }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

function LinkIcon({ kind }) {
  if (kind === "website") {
    return (
      <Icon>
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" />
      </Icon>
    );
  }
  return (
    <Icon>
      <path d="M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </Icon>
  );
}

// A slip opened: the drawn pick, or one from the bowl's own slips or its
// drawn list. Its link is its one button, Directions for a Maps link and the
// site's name for anything else, and it never asks anyone for more.
export default function SlipSheet({
  slip,
  onClose,
  onDelete = null,
  deleteLabel = "Remove from bowl",
  primaryActionLabel = null,
  onPrimaryAction = null,
  primaryActionNote = null,
}) {
  const closeButton = useRef(null);
  const [isWorking, setIsWorking] = useState(false);
  const [actionError, setActionError] = useState("");
  const addedByLabel = getMovieAttributionLabel(slip);
  const initial = (addedByLabel || "").trim().charAt(0).toUpperCase();
  const link = describeSlipLink(slip?.link);

  useEffect(() => {
    closeButton.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !event.defaultPrevented) onClose?.();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const run = async (action) => {
    setActionError("");
    setIsWorking(true);
    try {
      const result = await action(slip);
      if (result && result.ok === false && result.message) setActionError(result.message);
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <div className="modal-overlay z-50" role="presentation">
      <div
        className="modal-surface flex max-h-[92dvh] w-full max-w-xl flex-col overflow-clip"
        role="dialog"
        aria-modal="true"
        aria-labelledby="slip-sheet-title"
      >
        <div className="flex shrink-0 items-center justify-end gap-4 px-5 py-3 sm:px-7 sm:py-4">
          <button ref={closeButton} type="button" className="icon-btn shrink-0" aria-label="Close" onClick={onClose}>✕</button>
        </div>
        <div className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-5 pb-7 sm:px-7">
          <div className="grid grid-cols-[minmax(96px,1fr)_minmax(0,2fr)] items-start gap-4 sm:grid-cols-[176px_minmax(0,1fr)] sm:gap-6">
            <PaperSlip slip={slip} size="big" />
            <div className="min-w-0 py-1">
              <h2 id="slip-sheet-title" className="break-words text-2xl font-semibold leading-tight tracking-tight text-slate-100 sm:text-3xl">
                {slip.title}
              </h2>
              {slip.cuisine && <p className="mt-2 text-sm text-slate-400">{slip.cuisine}</p>}
              {slip.note ? (
                <figure className="tonight-slip mt-3">
                  {initial && <span className="tonight-slip-avatar" title={addedByLabel}>{initial}</span>}
                  <blockquote>{slip.note}</blockquote>
                </figure>
              ) : addedByLabel ? (
                <p className="mt-3 text-sm text-slate-400">Added by <span className="text-slate-200">{addedByLabel}</span></p>
              ) : null}
            </div>
          </div>

          <div className="space-y-2.5">
            {link && (
              <a className="btn btn-primary w-full" href={link.href} target="_blank" rel="noreferrer">
                <LinkIcon kind={link.kind} />
                {link.label}
              </a>
            )}
            {primaryActionLabel && onPrimaryAction && (
              <button type="button" className="btn btn-secondary w-full" disabled={isWorking} onClick={() => run(onPrimaryAction)}>
                {primaryActionLabel}
              </button>
            )}
            {primaryActionNote && <p className="text-sm text-slate-400">{primaryActionNote}</p>}
            {onDelete && (
              <button type="button" className="btn btn-ghost w-full text-sm text-rose-300" disabled={isWorking} onClick={() => run(onDelete)}>
                {deleteLabel}
              </button>
            )}
            {actionError && <p className="text-sm text-rose-300" role="alert">{actionError}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
