/**
 * The diary's first rows while the history loads: a month heading and rows the
 * height of the real ones, so the page takes its shape once.
 */
export default function WatchHistorySkeleton() {
  return (
    <div className="mx-auto max-w-3xl" role="status" aria-label="Loading your watch history…">
      <div aria-hidden="true">
        <div className="mb-1 flex h-9 items-center border-b border-slate-800 pb-2">
          <div className="skeleton-block h-4 w-28 rounded" />
        </div>
        {[0, 1, 2, 3, 4].map((row) => (
          <div key={row} className="flex items-center gap-3 border-b border-slate-800/70 py-2.5 sm:gap-4">
            <div className="flex w-9 shrink-0 justify-center sm:w-12">
              <div className="skeleton-block h-7 w-7 rounded" />
            </div>
            <div className="skeleton-block h-[60px] w-10 shrink-0 rounded-md" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="skeleton-block h-4 w-40 max-w-full rounded" />
              <div className="skeleton-block h-3 w-24 rounded" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
