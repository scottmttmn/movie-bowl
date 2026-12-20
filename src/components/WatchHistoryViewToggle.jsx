const VIEWS = [
  {
    id: "list",
    label: "List",
    glyph: <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />,
  },
  {
    id: "calendar",
    label: "Calendar",
    glyph: (
      <>
        <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
        <path d="M3.5 10h17M8 3v4M16 3v4" />
      </>
    ),
  },
];

function Glyph({ children, className }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

// List or calendar, at the end of the count line. A wide screen shows both
// with the one in use lit; a phone has room for one button, which shows the
// view it goes to.
export default function WatchHistoryViewToggle({ view, onChange, id }) {
  const other = VIEWS.find((option) => option.id !== view);

  return (
    <span id={id} className="ml-auto inline-flex rounded-xl">
      <button
        type="button"
        aria-label={`${other.label} view`}
        title={`${other.label} view`}
        onClick={() => onChange(other.id)}
        className="-my-1 inline-flex h-8 w-8 items-center justify-center rounded-lg text-rose-300 hover:text-rose-200 sm:hidden"
      >
        <Glyph className="h-5 w-5">{other.glyph}</Glyph>
      </button>
      <span role="radiogroup" aria-label="View" className="hidden rounded-xl border border-slate-800 bg-slate-950/60 p-0.5 sm:inline-flex">
        {VIEWS.map((option) => {
          const active = view === option.id;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={option.label}
              title={option.label}
              onClick={() => onChange(option.id)}
              className={`inline-flex h-8 w-9 items-center justify-center rounded-[10px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-800/60 ${
                active ? "bg-rose-950/80 text-rose-200" : "text-slate-500 hover:text-slate-200"
              }`}
            >
              <Glyph className="h-[18px] w-[18px]">{option.glyph}</Glyph>
            </button>
          );
        })}
      </span>
    </span>
  );
}
