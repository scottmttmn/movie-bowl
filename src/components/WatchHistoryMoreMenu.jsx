import { useEffect, useRef, useState } from "react";
import { LinkGlyph } from "./WatchHistoryShareSheet";

export function ImportGlyph({ className = "h-5 w-5" }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 15V4M7 9l5-5 5 5M5 20h14" />
    </svg>
  );
}

function ExportGlyph({ className = "h-5 w-5" }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
    </svg>
  );
}

/**
 * Share, Import and Export behind one ⋯, each with its word: four lookalike
 * icons in a row read as nothing to someone new. While a share link is live
 * the ⋯ wears a rose dot and the row says On, so a shared history still never
 * goes unnoticed with the link one tap further in.
 */
export default function WatchHistoryMoreMenu({
  id,
  shareOn = false,
  shareDisabled = false,
  onShare,
  onImport,
  onExport,
  exportDisabled = false,
  exportTitle = "",
}) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);
  const menu = useRef(null);

  const close = ({ refocus = false } = {}) => {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  };

  useEffect(() => {
    if (!open) return undefined;
    menu.current?.querySelector('[role="menuitem"]:not([disabled])')?.focus();
    const onPointer = (event) => {
      if (!root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  const onMenuKey = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close({ refocus: true });
      return;
    }
    if (event.key === "Tab") {
      setOpen(false);
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const items = [...(menu.current?.querySelectorAll('[role="menuitem"]:not([disabled])') || [])];
    const at = items.indexOf(document.activeElement);
    const next = event.key === "ArrowDown" ? (at + 1) % items.length : (at - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  const choose = (action) => () => {
    setOpen(false);
    action?.();
  };

  const rowClass = "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-slate-100 transition hover:bg-slate-800 focus:bg-slate-800 focus:outline-none disabled:cursor-not-allowed disabled:opacity-45";

  return (
    <div ref={root} className="relative">
      <button
        ref={trigger}
        id={id}
        type="button"
        className={`icon-btn relative ${shareOn ? "border-rose-800/80 text-rose-300" : ""} ${open ? "bg-slate-800" : ""}`}
        aria-label={shareOn ? "More: share, import, export (link on)" : "More: share, import, export"}
        title="Share, import, export"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor">
          <circle cx="5" cy="12" r="1.9" />
          <circle cx="12" cy="12" r="1.9" />
          <circle cx="19" cy="12" r="1.9" />
        </svg>
        {shareOn && <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-slate-900" />}
      </button>
      {open && (
        <div
          ref={menu}
          role="menu"
          aria-label="Watch history"
          onKeyDown={onMenuKey}
          className="absolute right-0 top-full z-40 mt-2 w-64 rounded-2xl border border-slate-700 bg-slate-900 p-1.5 shadow-2xl shadow-black/60"
        >
          <button
            type="button"
            role="menuitem"
            className={rowClass}
            aria-label={shareOn ? "Share watch history (link on)" : "Share watch history"}
            onClick={choose(onShare)}
            disabled={shareDisabled}
          >
            <LinkGlyph className={`h-5 w-5 ${shareOn ? "text-rose-300" : "text-slate-400"}`} />
            <span className="flex-1 text-[15px]">Share</span>
            {shareOn && <span aria-hidden="true" className="rounded-full bg-rose-600/90 px-2 py-0.5 text-[11px] font-semibold text-white">On</span>}
          </button>
          <button type="button" role="menuitem" className={rowClass} aria-label="Import watch history" onClick={choose(onImport)}>
            <ImportGlyph className="h-5 w-5 text-slate-400" />
            <span className="flex-1 text-[15px]">Import</span>
            <span aria-hidden="true" className="whitespace-nowrap text-xs text-slate-500">Letterboxd, IMDb</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className={rowClass}
            aria-label="Export all history CSV"
            title={exportTitle || undefined}
            onClick={choose(onExport)}
            disabled={exportDisabled}
          >
            <ExportGlyph className="h-5 w-5 text-slate-400" />
            <span className="flex-1 text-[15px]">Export</span>
            <span aria-hidden="true" className="text-xs text-slate-500">CSV</span>
          </button>
        </div>
      )}
    </div>
  );
}
