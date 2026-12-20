// Reading someone's watch history out of another app's export. Nothing here
// knows any one app's file by heart: columns are found by what they mean --
// a title, a year, the day it was watched, a rating, an id TMDB or IMDb gave
// it -- so a site that renames, adds or reorders a column still imports, and
// so does a spreadsheet someone kept by hand. Where a file has no column that
// reads as a title or a date, the sheet asks which one it is rather than
// guessing. See output/designs/import-watch-history.md.

// Headers are compared lowercased with everything but letters and digits
// dropped, so "Watched Date", "watched_date" and "WatchedDate" are one name.
export function headerKey(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

// Most specific first: a column called "Title" beats "Original Title".
const TITLE_KEYS = ["title", "name", "film", "movie", "movietitle", "filmtitle", "filmname", "moviename", "originaltitle"];
const YEAR_KEYS = ["year", "releaseyear", "filmyear", "movieyear"];
const RELEASE_KEYS = ["releasedate", "released"];
// The day it was watched beats the day it was rated, which beats whatever
// other day the file kept: Letterboxd's diary has all three.
const DATE_KEYS = [
  ["watcheddate", "watchedon", "watchedat", "datewatched", "lastwatchedat", "viewed", "viewedon", "vieweddate", "seen", "seenon", "dateseen"],
  ["daterated", "ratedat", "ratedon"],
  ["date", "loggeddate", "datelogged", "dateadded", "added", "addedat", "created", "createdat"],
];
const RATING_KEYS = ["yourrating", "myrating", "rating", "stars", "score", "myscore"];
const TMDB_KEYS = ["tmdbid", "tmdb", "themoviedbid"];
const IMDB_KEYS = ["imdbid", "const", "imdb", "imdbconst", "tconst"];
const TYPE_KEYS = ["titletype", "type", "mediatype", "kind"];

const IMDB_ID = /\btt\d{6,10}\b/;
// IMDb ratings files hold shows and games too; only films come in.
const NOT_A_MOVIE = /series|episode|game|podcast|season|show/i;

function findColumn(keys, headerKeys, taken = new Set()) {
  for (const key of keys) {
    const index = headerKeys.findIndex((header, i) => header === key && !taken.has(i));
    if (index !== -1) return index;
  }
  return -1;
}

/**
 * Which column holds what. -1 where the file has nothing that reads as it.
 * `override` lets a person answer for the title or the date by hand.
 */
export function findImportColumns(headers = [], override = {}) {
  const keys = headers.map(headerKey);
  const columns = {
    title: override.title ?? findColumn(TITLE_KEYS, keys),
    year: findColumn(YEAR_KEYS, keys),
    release: findColumn(RELEASE_KEYS, keys),
    date: override.date ?? -1,
    rating: -1,
    tmdb: findColumn(TMDB_KEYS, keys),
    imdb: findColumn(IMDB_KEYS, keys),
    type: findColumn(TYPE_KEYS, keys),
  };
  if (columns.date === -1) {
    for (const tier of DATE_KEYS) {
      columns.date = findColumn(tier, keys);
      if (columns.date !== -1) break;
    }
  }
  // Anything named like the public's rating (IMDb Rating, TMDB rating,
  // average) is not this person's, so it is never read as theirs.
  columns.rating = findColumn(RATING_KEYS, keys.map((key) => (/imdb|tmdb|average|avg|votes|public/.test(key) && key !== "imdbid" ? `x${key}` : key)));
  return columns;
}

// A name for the chip on the file. Cosmetic: nothing reads it back.
export function describeImportSource(headers = [], fileName = "") {
  const keys = new Set(headers.map(headerKey));
  const name = String(fileName || "").toLowerCase();
  if (name.includes("letterboxd") || keys.has("letterboxduri")) return "Letterboxd";
  if (name.startsWith("movie-bowl") || (keys.has("tmdbid") && keys.has("watcheddate"))) return "Movie Bowl";
  if (keys.has("const") || keys.has("imdbrating") || name.includes("imdb")) return "IMDb";
  if (name.includes("trakt")) return "Trakt";
  return "File";
}

/**
 * RFC 4180 CSV, with the delimiter read off the header line so a
 * semicolon or tab export from a spreadsheet works too. Strips a BOM.
 */
export function parseCsv(text) {
  const source = String(text ?? "").replace(/^\uFEFF/, "");
  const firstLine = source.slice(0, source.search(/\r?\n|$/));
  const counts = [",", ";", "\t"].map((delimiter) => [delimiter, firstLine.split(delimiter).length]);
  const delimiter = counts.sort((a, b) => b[1] - a[1])[0][0];

  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"' && field === "") {
      quoted = true;
    } else if (char === delimiter) {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  const nonEmpty = rows.filter((cells) => cells.some((cell) => cell.trim() !== ""));
  return { headers: (nonEmpty[0] || []).map((cell) => cell.trim()), records: nonEmpty.slice(1) };
}

function pad(value) {
  return String(value).padStart(2, "0");
}

function isRealDate(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/**
 * A calendar date, YYYY-MM-DD, from the shapes exports write: ISO dates and
 * timestamps (the date as written, never shifted a day by a time zone),
 * US month/day/year, and day.month.year.
 */
export function parseImportDate(value) {
  const text = String(value ?? "").trim();
  if (!text) return null;
  let match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (match) {
    const [year, month, day] = match.slice(1).map(Number);
    return isRealDate(year, month, day) ? `${year}-${pad(month)}-${pad(day)}` : null;
  }
  match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (match) {
    const [month, day, year] = match.slice(1).map(Number);
    return isRealDate(year, month, day) ? `${year}-${pad(month)}-${pad(day)}` : null;
  }
  match = text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (match) {
    const [day, month, year] = match.slice(1).map(Number);
    return isRealDate(year, month, day) ? `${year}-${pad(month)}-${pad(day)}` : null;
  }
  // "Dec 20, 2026" and the like: read as written, in no time zone.
  if (/[a-z]{3}/i.test(text) && /\d{4}/.test(text)) {
    const parsed = new Date(`${text} 12:00`);
    if (!Number.isNaN(parsed.getTime())) {
      return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
    }
  }
  return null;
}

function parseYear(value) {
  const match = String(value ?? "").match(/\b(18|19|20)\d{2}\b/);
  return match ? Number(match[0]) : null;
}

/**
 * Stars or tens into thumbs. A file whose ratings run past 5 is out of ten
 * (IMDb); otherwise it is stars (Letterboxd, halves allowed). The four
 * bands are even slices of the scale: ½ to 1½ stars is two down, 2 to 2½
 * one down, 3 to 3½ one up, 4 and over two up.
 */
export function toThumbs(value, scale) {
  const number = Number(String(value ?? "").trim());
  if (!Number.isFinite(number) || number <= 0 || !scale) return null;
  const share = Math.min(number, scale) / scale;
  if (share <= 0.3) return -2;
  if (share <= 0.5) return -1;
  if (share <= 0.7) return 1;
  return 2;
}

function ratingScale(records, column, headers) {
  if (column === -1) return null;
  if (headerKey(headers[column]) === "yourrating") return 10;
  const top = records.reduce((max, record) => Math.max(max, Number(record[column]) || 0), 0);
  return top > 5 ? 10 : 5;
}

/**
 * The file's movies, one per row it could read. Rows that are not films, or
 * have no title or no day, are counted rather than guessed at.
 */
export function readImportRows({ headers = [], records = [] } = {}, override = {}) {
  const columns = findImportColumns(headers, override);
  const missing = [];
  if (columns.title === -1) missing.push("title");
  if (columns.date === -1) missing.push("date");
  if (missing.length) return { columns, missing, rows: [], skipped: { notMovies: 0, noDate: 0 } };

  const scale = ratingScale(records, columns.rating, headers);
  const skipped = { notMovies: 0, noDate: 0 };
  const rows = [];
  records.forEach((record, line) => {
    const title = String(record[columns.title] ?? "").trim();
    if (!title) return;
    if (columns.type !== -1 && NOT_A_MOVIE.test(String(record[columns.type] ?? ""))) {
      skipped.notMovies += 1;
      return;
    }
    const watchedOn = parseImportDate(record[columns.date]);
    if (!watchedOn) {
      skipped.noDate += 1;
      return;
    }
    const tmdbId = columns.tmdb === -1 ? null : Number(record[columns.tmdb]);
    // An IMDb id is taken from wherever the row has one -- its own column, a
    // URL -- so a renamed column still matches exactly.
    const imdbId = (columns.imdb !== -1 && String(record[columns.imdb] ?? "").match(IMDB_ID)?.[0])
      || record.map((cell) => String(cell ?? "").match(IMDB_ID)?.[0]).find(Boolean)
      || null;
    rows.push({
      line,
      title,
      year: parseYear(columns.year !== -1 ? record[columns.year] : null) ?? parseYear(columns.release !== -1 ? record[columns.release] : null),
      watchedOn,
      rating: columns.rating === -1 ? null : toThumbs(record[columns.rating], scale),
      tmdbId: Number.isInteger(tmdbId) && tmdbId > 0 ? tmdbId : null,
      imdbId,
    });
  });
  return { columns, missing: [], rows, skipped };
}

function titleYearKey(row) {
  return `${normalizeTitle(row.title)}|${row.year ?? ""}`;
}

/**
 * One table out of several, for a zip of CSVs (Letterboxd's export). The
 * table with the most dated films leads -- its diary, which has rewatches --
 * films only another table names join it, and ratings fill the rows that
 * have none. Tables are read by meaning, so this names no file.
 */
export function combineImportTables(tables = []) {
  const read = tables
    .filter((table) => !isWatchlistFile(table.name))
    .map((table) => ({ table, result: readImportRows(table) }))
    .filter(({ result }) => result.missing.length === 0 && result.rows.length > 0);
  if (read.length === 0) return null;

  const byPreference = [...read].sort((a, b) => {
    const tier = (entry) => {
      const key = headerKey(entry.table.headers[entry.result.columns.date]);
      return DATE_KEYS.findIndex((keys) => keys.includes(key));
    };
    return tier(a) - tier(b) || b.result.rows.length - a.result.rows.length;
  });
  const [lead, ...rest] = byPreference;
  const rows = [...lead.result.rows];
  const seen = new Set(rows.map(titleYearKey));
  const ratings = new Map();
  const skipped = { ...lead.result.skipped };

  for (const { result } of rest) {
    for (const row of result.rows) {
      if (row.rating !== null && !ratings.has(titleYearKey(row))) ratings.set(titleYearKey(row), row.rating);
      if (!seen.has(titleYearKey(row))) {
        seen.add(titleYearKey(row));
        rows.push(row);
      }
    }
  }

  return {
    headers: lead.table.headers,
    rows: rows.map((row) => (row.rating === null && ratings.has(titleYearKey(row))
      ? { ...row, rating: ratings.get(titleYearKey(row)) }
      : row)),
    skipped,
  };
}

// A watchlist is what someone means to watch, not what they watched; both
// Letterboxd and IMDb export one beside the history, with the same columns.
export function isWatchlistFile(name) {
  return /watch\s*-?\s*list|wishlist|to-?watch/i.test(String(name || "").split("/").pop());
}

// For comparing titles: accents, case, punctuation and "&" do not count.
// Letters of every script do, so two Japanese titles never become one.
export function normalizeTitle(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ")
    .trim();
}

function releaseYear(movie) {
  return parseYear(movie?.release_date);
}

function popularity(movie) {
  return Number(movie?.popularity) || 0;
}

/**
 * What TMDB movie a row is. `new` when the file says exactly (a TMDB or IMDb
 * id) or the title and year name one movie; `check` when it found something
 * close but is not sure, with up to two others to offer; `none` when TMDB has
 * nothing close, with any loose guesses in `others`.
 */
export function chooseTmdbMatch(row, results = []) {
  const movies = results.filter((movie) => Number(movie?.id) > 0);
  if (movies.length === 0) return { status: "none", movie: null, others: [] };
  const wanted = normalizeTitle(row.title);
  const sameTitle = movies.filter((movie) => [movie.title, movie.original_title].some((name) => normalizeTitle(name) === wanted));
  // Nearest the file's year first; with no year, the better-known film.
  const distance = (movie) => (row.year ? Math.abs((releaseYear(movie) ?? 0) - row.year) : 0);
  const byYear = (a, b) => distance(a) - distance(b) || popularity(b) - popularity(a);

  if (sameTitle.length > 0) {
    const exact = row.year ? sameTitle.filter((movie) => releaseYear(movie) === row.year) : sameTitle;
    if (exact.length === 1) return { status: "new", movie: exact[0], others: [] };
    const ranked = [...(exact.length ? exact : sameTitle)].sort(byYear);
    const others = sameTitle.filter((movie) => movie !== ranked[0]).sort(byYear).slice(0, 2);
    return { status: "check", movie: ranked[0], others };
  }
  // No exact title: TMDB's best guess is offered only when it shares most of
  // the words, so a title it does not know is never quietly swapped for some
  // other film. Looser guesses are still a tap away under the row.
  const similar = (threshold) => movies
    .filter((movie) => titleSimilarity(row.title, movie.title) >= threshold)
    .sort(byYear);
  const close = similar(0.5);
  if (close.length > 0) {
    return { status: "check", movie: close[0], others: close.slice(1, 3) };
  }
  return { status: "none", movie: null, others: similar(0.25).slice(0, 2) };
}

// How many of the words two titles share, against the longer of the two.
export function titleSimilarity(a, b) {
  const wordsA = normalizeTitle(a).split(" ").filter(Boolean);
  const wordsB = new Set(normalizeTitle(b).split(" ").filter(Boolean));
  if (wordsA.length === 0 || wordsB.size === 0) return 0;
  const shared = new Set(wordsA.filter((word) => wordsB.has(word))).size;
  return shared / Math.max(new Set(wordsA).size, wordsB.size);
}

const FAILED = Symbol("lookup failed");

async function mapWithLimit(items, limit, task) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await task(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * Every row matched to a TMDB movie, through the injected lookups:
 * `searchMovies(title)` returns search results, `findImdb(id)` a movie or
 * null, `getDetails(id)` full details (runtime, genres). A title asked for
 * twice is looked up once. A lookup that fails leaves its row to check by
 * hand rather than failing the import.
 */
export async function matchImportRows(rows, { searchMovies, findImdb, getDetails, onProgress, concurrency = 6, signal } = {}) {
  const searches = new Map();
  const search = (title) => {
    const key = normalizeTitle(title);
    if (!searches.has(key)) searches.set(key, Promise.resolve().then(() => searchMovies(title)).catch(() => FAILED));
    return searches.get(key);
  };
  let done = 0;
  const matched = await mapWithLimit(rows, concurrency, async (row) => {
    if (signal?.aborted) return { ...row, status: "none", movie: null, others: [] };
    let match = null;
    try {
      if (row.tmdbId) {
        const movie = await getDetails(row.tmdbId);
        if (movie?.id) match = { status: "new", movie, others: [] };
      }
      if (!match && row.imdbId && findImdb) {
        const movie = await findImdb(row.imdbId);
        if (movie?.id) match = { status: "new", movie, others: [] };
      }
    } catch {
      match = null;
    }
    if (!match) {
      const results = await search(row.title);
      match = results === FAILED
        ? { status: "none", movie: null, others: [], failed: true }
        : chooseTmdbMatch(row, results || []);
    }
    if (match.movie && match.status !== "none" && !match.movie.runtime) {
      try {
        const details = await getDetails(match.movie.id);
        if (details?.id) match = { ...match, movie: { ...match.movie, ...details } };
      } catch {
        // Without details the entry still saves, without its length.
      }
    }
    done += 1;
    // A row matched again (after a failed lookup) starts from its file values.
    const { status: _status, movie: _movie, others: _others, failed: _failed, ...fileRow } = row;
    const result = { ...fileRow, ...match };
    onProgress?.(done, rows.length, result);
    return result;
  });
  return matched;
}

function genreNames(movie) {
  if (Array.isArray(movie?.genres)) {
    return movie.genres.map((genre) => (typeof genre === "string" ? genre : genre?.name)).filter(Boolean);
  }
  return [];
}

/** What the database is sent for one row: the matched movie, or the row as a custom title. */
export function toImportEntry(row, { movie = row.movie, keepRating = true } = {}) {
  const base = {
    watched_on: row.watchedOn,
    rating: keepRating ? row.rating : null,
  };
  if (!movie) return { ...base, title: row.title, release_date: row.year ? `${row.year}-01-01` : null };
  return {
    ...base,
    title: movie.title || row.title,
    tmdb_id: Number(movie.id),
    poster_path: movie.poster_path || null,
    release_date: movie.release_date || null,
    runtime: Number(movie.runtime) || null,
    genres: genreNames(movie),
    overview: movie.overview || null,
  };
}

/**
 * Whether an entry is already in this history: the same TMDB movie, or the
 * same custom title, on the same day. The database applies the same rule,
 * so the count shown is the count it skips.
 */
export function isAlreadyInHistory(entry, history = []) {
  return history.some((event) => {
    const day = String(event?.watched_on ?? "").slice(0, 10);
    if (day !== entry.watched_on) return false;
    if (entry.tmdb_id) return Number(event.tmdb_id) === entry.tmdb_id;
    return !(Number(event.tmdb_id) > 0)
      && String(event.title ?? "").trim().toLowerCase() === String(entry.title ?? "").trim().toLowerCase();
  });
}

// Batches the database takes at once; the whole import shares one id.
export const IMPORT_BATCH_SIZE = 200;

export function chunk(items, size = IMPORT_BATCH_SIZE) {
  const chunks = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}
