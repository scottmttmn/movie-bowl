/**
 * The first cards of a settings screen, while its values load. Same panels and
 * spacing as the real ones, so the page below the header does not jump when
 * they arrive.
 */
export default function SettingsSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading…">
      {["h-28", "h-56"].map((height) => (
        <div key={height} className="panel" aria-hidden="true">
          <div className="skeleton-block h-5 w-28 rounded" />
          <div className={`skeleton-block mt-4 w-full rounded-xl ${height}`} />
        </div>
      ))}
    </div>
  );
}
