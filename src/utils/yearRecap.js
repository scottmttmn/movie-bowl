import { getContributorBucketKey, getMovieAttributionLabel } from "./drawBuckets";

// Keep the completed recap around for January, using the viewer's calendar.
export function recapYear(now) {
  if (now.getMonth() === 11) return now.getFullYear();
  if (now.getMonth() === 0) return now.getFullYear() - 1;
  return null;
}

function record(groups, key, movie) {
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(movie);
}

function peak(groups) {
  // Chronological insertion order breaks ties in favor of the earlier pick.
  return [...groups].sort((a, b) => b[1].length - a[1].length)[0] || [];
}

export function buildYearRecap(watched, now = new Date()) {
  const year = recapYear(now);
  if (!year) return null;
  const dates = watched.map(movie => {
    const value = movie.drawn_at || movie.drawnAt;
    const date = new Date(/^\d{4}-\d\d-\d\d$/.test(value) ? value + "T00:00:00" : value);
    return { movie, date };
  }).filter(({ date }) => date.getFullYear() === year && date <= now)
    .sort((a, b) => a.date - b.date);
  if (!dates.length) return null;

  const months = new Map();
  const genres = new Map();
  const people = new Map();
  let minutes = 0;
  let timed = 0;
  for (const { movie, date } of dates) {
    record(months, date.toLocaleString("en-US", { month: "long" }), movie);
    const names = Array.isArray(movie.genres) ? movie.genres : [];
    for (const name of new Set(names.map(g => (typeof g === "string" ? g : g?.name)?.trim()).filter(Boolean))) {
      record(genres, name, movie);
    }
    const key = getContributorBucketKey(movie);
    const label = getMovieAttributionLabel(movie);
    if (key && label) {
      if (!people.has(key)) people.set(key, { label, count: 0 });
      people.get(key).count++;
    }
    if (Number.isFinite(movie.runtime) && movie.runtime > 0) {
      minutes += movie.runtime;
      timed++;
    }
  }

  const movies = dates.map(({ movie }) => movie);
  const [month, busiest] = peak(months);
  const [genre, favorites] = peak(genres);
  const duration = [minutes >= 60 && Math.floor(minutes / 60) + "h", minutes % 60 && minutes % 60 + "m"].filter(Boolean).join(" ");
  const end = now.getFullYear() === year ? now : new Date(year, 11, 31);
  return {
    year, movies, month, busiest, genre, favorites, duration, timed,
    contributors: [...people.values()],
    through: end.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
  };
}
