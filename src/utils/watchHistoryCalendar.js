// The month-at-a-time wall calendar Watch History is drawn as, and the one a
// share link opens. Months are { year, month } with month counted from 0, the
// way Date counts them.

// A custom title carries no TMDB id (a negative synthetic one, or none): it
// was a wish on a slip, not a catalog movie. A catalog movie that only lacks
// artwork is not one.
export function isCustomTitle(movie) {
  return !(Number(movie?.tmdb_id) > 0);
}

export function monthOf(date) {
  return { year: date.getFullYear(), month: date.getMonth() };
}

export function compareMonths(first, second) {
  return first.year - second.year || first.month - second.month;
}

export function isSameMonth(first, second) {
  return Boolean(first && second) && compareMonths(first, second) === 0;
}

export function stepMonth({ year, month }, delta) {
  return monthOf(new Date(year, month + delta, 1));
}

function clampMonth(value, oldest, newest) {
  if (compareMonths(value, newest) > 0) return newest;
  if (oldest && compareMonths(value, oldest) < 0) return oldest;
  return value;
}

/**
 * The months the arrows can reach: from the oldest month holding a movie to
 * this month. Nothing is watched in the future, so no month after today's is
 * offered even when a date typed into an entry says otherwise.
 */
export function getMonthBounds(rows, today = new Date()) {
  const newest = monthOf(today);
  let oldest = null;

  (rows || []).forEach((movie) => {
    if (!movie?.watchedDate) return;
    const month = monthOf(movie.watchedDate);
    if (!oldest || compareMonths(month, oldest) < 0) oldest = month;
  });

  return { oldest: oldest && compareMonths(oldest, newest) > 0 ? newest : oldest || newest, newest };
}

/** The month a page opens on, kept between the bounds. */
export function resolveMonth(selected, bounds) {
  return clampMonth(selected || bounds.newest, bounds.oldest, bounds.newest);
}

/** The newest month holding a movie, for a viewer who cannot log one. */
export function getLatestWatchedMonth(rows, today = new Date()) {
  const { newest } = getMonthBounds(rows, today);
  let latest = null;

  (rows || []).forEach((movie) => {
    if (!movie?.watchedDate) return;
    const month = clampMonth(monthOf(movie.watchedDate), null, newest);
    if (!latest || compareMonths(month, latest) > 0) latest = month;
  });

  return latest || newest;
}

export function getMonthRows(rows, month) {
  return (rows || []).filter((movie) => movie?.watchedDate && isSameMonth(monthOf(movie.watchedDate), month));
}

/** How many movies each month holds, keyed "year-month". */
export function getMonthCounts(rows) {
  const counts = new Map();
  (rows || []).forEach((movie) => {
    if (!movie?.watchedDate) return;
    const key = `${movie.watchedDate.getFullYear()}-${movie.watchedDate.getMonth()}`;
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  return counts;
}

/** Every year from the newest month back to the oldest, newest first. */
export function getPickerYears(bounds) {
  const years = [];
  for (let year = bounds.newest.year; year >= bounds.oldest.year; year -= 1) years.push(year);
  return years;
}

/** Minutes of the month's movies with a known runtime. */
export function getWatchedMinutes(rows) {
  return (rows || []).reduce((total, movie) => total + (Number(movie?.runtime) > 0 ? Number(movie.runtime) : 0), 0);
}

export function formatWatchedTime(minutes) {
  if (!minutes) return null;
  return minutes < 60 ? `${minutes}m` : `${Math.round(minutes / 60)}h`;
}

function dateKey(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * The month as weeks of seven cells, Sunday first. A cell is null outside the
 * month, otherwise its day, its date and whether it is today or still to
 * come. Weeks that have not started yet are left off: the calendar ends where
 * the history can.
 */
export function getCalendarWeeks({ year, month }, today = new Date()) {
  const todayKey = dateKey(today.getFullYear(), today.getMonth(), today.getDate());
  const firstWeekday = new Date(year, month, 1).getDay();
  const dayCount = new Date(year, month + 1, 0).getDate();
  const cells = Array.from({ length: firstWeekday }, () => null);

  for (let day = 1; day <= dayCount; day += 1) {
    const key = dateKey(year, month, day);
    cells.push({ day, dateKey: key, isToday: key === todayKey, isFuture: key > todayKey });
  }
  while (cells.length % 7) cells.push(null);

  const weeks = [];
  for (let index = 0; index < cells.length; index += 7) weeks.push(cells.slice(index, index + 7));
  while (weeks.length > 1 && weeks[weeks.length - 1].every((cell) => !cell || cell.isFuture)) weeks.pop();
  return weeks;
}
