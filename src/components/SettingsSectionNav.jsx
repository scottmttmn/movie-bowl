// Header nav for the settings screens: each tile reads back one section's
// current state and jumps to it, so the page is legible before anything is
// opened and needs no separate table of contents.

// Spelled out rather than interpolated — Tailwind only generates classes it can
// find as literal text in the source.
const COLUMN_CLASSES = {
  1: "sm:grid-cols-1",
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-3",
  4: "sm:grid-cols-2 lg:grid-cols-4",
  5: "sm:grid-cols-2 lg:grid-cols-5",
};

function jumpToSection(event) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const href = event.currentTarget.getAttribute("href");
  if (!href?.startsWith("#")) return;
  const section = document.getElementById(href.slice(1));
  if (!section) return;

  // Section jumps should not become extra stops for the page's Back button.
  // Keep href for copying a section link or opening it in another tab.
  event.preventDefault();
  section.focus({ preventScroll: true });
  section.scrollIntoView({ block: "start" });
}

export default function SettingsSectionNav({
  items,
  ariaLabel = "Settings sections",
  className = "",
  // The tiles are known before their values are, so they take their places
  // first and only the readouts arrive.
  isLoading = false,
}) {
  if (!items || items.length === 0) return null;

  const columns = COLUMN_CLASSES[items.length] || COLUMN_CLASSES[3];

  if (isLoading) {
    return (
      <div aria-hidden="true" className={`grid gap-2 ${columns} ${className}`.trim()}>
        {items.map((item) => (
          <div key={item.href} className="surface-card min-w-0 py-3 pl-3.5 pr-10">
            <span className="eyebrow block text-[0.65rem]">{item.label}</span>
            <span className="mt-1.5 flex h-5 items-center">
              <span className="skeleton-block h-3 w-24 max-w-full rounded" />
            </span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <nav aria-label={ariaLabel} className={`grid gap-2 ${columns} ${className}`.trim()}>
      {items.map((item) => (
        <a
          key={item.href}
          href={item.href}
          onClick={jumpToSection}
          className="surface-card group relative block min-w-0 py-3 pl-3.5 pr-10 transition hover:border-slate-600 hover:bg-slate-900/60"
        >
          {/* An arrow, not a chevron: a chevron would say the tile expands, and it
              jumps down the page to its section instead. */}
          <svg aria-hidden="true" viewBox="0 0 24 24" className="absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500 transition group-hover:translate-y-[-35%] group-hover:text-slate-300" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M6 13l6 6 6-6" /></svg>
          <span className="eyebrow block text-[0.65rem]">{item.label}</span>
          {/* A value can be one unbroken word -- the Account tile's is an email
              address -- and a grid item will not shrink below that on its own,
              so it breaks where it has to rather than running past the card. */}
          <span className="mt-1.5 block text-sm text-slate-200 [overflow-wrap:anywhere]">{item.value}</span>
        </a>
      ))}
    </nav>
  );
}
