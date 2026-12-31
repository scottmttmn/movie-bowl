import TicketGlyph from "./TicketGlyph";

/**
 * What "I watched it" just did, with the way back, under My Movies where the
 * movie was. It stays until dismissed: floating, it covered the Watched list
 * it had just added to, and leaving on its own would move the page.
 */
export default function WatchedItNotice({ title, error = "", isUndoing = false, onUndo, onDismiss }) {
  return (
    <div
      role={error ? "alert" : "status"}
      className={`${error ? "status-error" : "status-success"} mt-3 flex items-center gap-3`}
    >
      <TicketGlyph className="h-5 w-5 shrink-0" />
      <span className="min-w-0 flex-1">
        {error || <><span className="sr-only">Watched </span><span className="line-clamp-2 break-words">{title}</span></>}
      </span>
      {onUndo && <button type="button" className="btn btn-ghost shrink-0 px-3 py-1.5" disabled={isUndoing} onClick={onUndo}>Undo</button>}
      <button type="button" className="icon-btn h-9 w-9 shrink-0" aria-label="Dismiss" disabled={isUndoing} onClick={onDismiss}>✕</button>
    </div>
  );
}
