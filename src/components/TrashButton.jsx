// The quiet way out of a bowl, beside a sheet's ✕. It never deletes on its
// own: whatever it opens asks first.
export default function TrashButton({ label, onClick, disabled = false }) {
  return (
    <button type="button" className="icon-btn icon-btn-quiet shrink-0" aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5" />
      </svg>
    </button>
  );
}
