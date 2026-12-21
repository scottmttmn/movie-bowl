// "Dec 19", with the year only when it isn't this one. A bare YYYY-MM-DD is a
// day rather than a moment, so it is read at noon local time: read as UTC
// midnight it lands on the day before anywhere west of Greenwich.
export function formatShortDate(value, { now = new Date() } = {}) {
  if (!value) return null;
  const dateOnly = String(value).match(/^\d{4}-\d{2}-\d{2}$/);
  const date = dateOnly ? new Date(`${dateOnly[0]}T12:00:00`) : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}
