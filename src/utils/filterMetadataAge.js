// The nightly refresh passes over bowls with no add or draw in a month, so a
// row older than any night should leave it means the bowl was skipped. Vercel
// fires the cron anywhere in its hour, so a row the run does cover can be just
// over 25 hours old; 26 is the same allowance the daily API check gives it.
export const FILTER_METADATA_SKIPPED_AGE_MS = 26 * 60 * 60 * 1000;

export function hasSkippedFilterMetadata(rows, now = Date.now()) {
  return (rows || []).some((row) => {
    const fetchedAt = Date.parse(row?.fetched_at || "");
    return Number.isFinite(fetchedAt) && now - fetchedAt > FILTER_METADATA_SKIPPED_AGE_MS;
  });
}
