import { describe, expect, it, vi } from "vitest";
import {
  chooseTmdbMatch,
  chunk,
  combineImportTables,
  describeImportSource,
  findImportColumns,
  isAlreadyInHistory,
  isWatchlistFile,
  matchImportRows,
  parseCsv,
  parseImportDate,
  readImportRows,
  toImportEntry,
  toThumbs,
} from "../watchHistoryImport";

// Shaped like the real exports, as of December 2026.
const LETTERBOXD_DIARY = `Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date
2026-12-19,Past Lives,2023,https://boxd.it/a1,5,,,2026-12-18
2026-12-20,"Crouching Tiger, Hidden Dragon",2000,https://boxd.it/a2,3.5,Yes,,2026-12-20
2026-11-02,Past Lives,2023,https://boxd.it/a3,4.5,Yes,,2026-11-01
`;
const LETTERBOXD_WATCHED = `Date,Name,Year,Letterboxd URI
2024-01-05,Past Lives,2023,https://boxd.it/f1
2024-01-06,Ran,1985,https://boxd.it/f2
`;
const LETTERBOXD_RATINGS = `Date,Name,Year,Letterboxd URI,Rating
2024-01-06,Ran,1985,https://boxd.it/f2,1.5
`;
const LETTERBOXD_WATCHLIST = `Date,Name,Year,Letterboxd URI
2024-02-01,Solaris,1972,https://boxd.it/f3
`;
const IMDB_RATINGS = `Const,Your Rating,Date Rated,Title,Original Title,URL,Title Type,IMDb Rating,Runtime (mins),Year,Genres,Num Votes,Release Date,Directors
tt0111161,9,2025-05-04,The Shawshank Redemption,The Shawshank Redemption,https://www.imdb.com/title/tt0111161/,Movie,9.3,142,1994,Drama,3000000,1994-09-23,Frank Darabont
tt0903747,10,2025-05-05,Breaking Bad,Breaking Bad,https://www.imdb.com/title/tt0903747/,TV Series,9.5,49,2008,Drama,2000000,2008-01-20,
tt0089881,4,2025-06-01,Ran,Ran,https://www.imdb.com/title/tt0089881/,Movie,8.2,162,1985,Drama,130000,1985-06-01,Akira Kurosawa
`;
const MOVIE_BOWL = `tmdbID,Title,Year,WatchedDate
949,Heat,1995,2026-12-18
`;

describe("parseCsv", () => {
  it("reads quoted fields, doubled quotes, CRLF and a byte-order mark", () => {
    const table = parseCsv('\uFEFFTitle,Note\r\n"Crouching Tiger, Hidden Dragon","said ""wow"""\r\nRan,\r\n\r\n');
    expect(table.headers).toEqual(["Title", "Note"]);
    expect(table.records).toEqual([["Crouching Tiger, Hidden Dragon", 'said "wow"'], ["Ran", ""]]);
  });

  it("reads a semicolon or tab spreadsheet the same way", () => {
    expect(parseCsv("Film;Seen\nRan;2024-01-06").records).toEqual([["Ran", "2024-01-06"]]);
    expect(parseCsv("Film\tSeen\nRan\t2024-01-06").records).toEqual([["Ran", "2024-01-06"]]);
  });
});

describe("findImportColumns", () => {
  it("prefers the day it was watched over the day it was logged", () => {
    const { headers } = parseCsv(LETTERBOXD_DIARY);
    const columns = findImportColumns(headers);
    expect(headers[columns.title]).toBe("Name");
    expect(headers[columns.date]).toBe("Watched Date");
    expect(headers[columns.rating]).toBe("Rating");
  });

  it("reads IMDb's own rating as the person's, never the public IMDb Rating", () => {
    const { headers } = parseCsv(IMDB_RATINGS);
    const columns = findImportColumns(headers);
    expect(headers[columns.rating]).toBe("Your Rating");
    expect(headers[columns.date]).toBe("Date Rated");
    expect(headers[columns.imdb]).toBe("Const");
  });

  it("still finds columns a site has renamed and reordered", () => {
    const columns = findImportColumns(["Seen On", "My Score", "Film Title", "Release Year"]);
    expect(columns).toMatchObject({ date: 0, rating: 1, title: 2, year: 3 });
  });

  it("reports nothing where nothing reads as a title or a date", () => {
    const columns = findImportColumns(["Foo", "Bar"]);
    expect(columns.title).toBe(-1);
    expect(columns.date).toBe(-1);
  });
});

describe("parseImportDate", () => {
  it("reads the shapes exports write, as the calendar day written", () => {
    expect(parseImportDate("2026-12-20")).toBe("2026-12-20");
    expect(parseImportDate("2026-12-20T23:30:00.000Z")).toBe("2026-12-20");
    expect(parseImportDate("12/20/2026")).toBe("2026-12-20");
    expect(parseImportDate("20.12.2026")).toBe("2026-12-20");
    expect(parseImportDate("Dec 20, 2026")).toBe("2026-12-20");
  });

  it("refuses what is not a real day", () => {
    expect(parseImportDate("2026-02-30")).toBeNull();
    expect(parseImportDate("someday")).toBeNull();
    expect(parseImportDate("")).toBeNull();
  });
});

describe("toThumbs", () => {
  it("turns stars into thumbs in four even bands", () => {
    expect([0.5, 1.5, 2, 2.5, 3, 3.5, 4, 5].map((stars) => toThumbs(stars, 5))).toEqual([-2, -2, -1, -1, 1, 1, 2, 2]);
  });

  it("turns tens into the same bands", () => {
    expect([1, 3, 4, 5, 6, 7, 8, 10].map((score) => toThumbs(score, 10))).toEqual([-2, -2, -1, -1, 1, 1, 2, 2]);
  });

  it("leaves an unrated row unrated", () => {
    expect(toThumbs("", 5)).toBeNull();
    expect(toThumbs("0", 5)).toBeNull();
  });
});

describe("readImportRows", () => {
  it("reads IMDb: shows left out, tens as thumbs, the id kept", () => {
    const { rows, skipped } = readImportRows(parseCsv(IMDB_RATINGS));
    expect(skipped.notMovies).toBe(1);
    expect(rows.map((row) => [row.title, row.year, row.watchedOn, row.rating, row.imdbId])).toEqual([
      ["The Shawshank Redemption", 1994, "2025-05-04", 2, "tt0111161"],
      ["Ran", 1985, "2025-06-01", -1, "tt0089881"],
    ]);
  });

  it("reads Movie Bowl's own export by its TMDB ids", () => {
    const { rows } = readImportRows(parseCsv(MOVIE_BOWL));
    expect(rows).toEqual([expect.objectContaining({ title: "Heat", tmdbId: 949, watchedOn: "2026-12-18", rating: null })]);
  });

  it("finds an IMDb id in any cell when its column was renamed", () => {
    const { rows } = readImportRows(parseCsv("Movie,Seen,Link\nRan,2025-01-01,https://www.imdb.com/title/tt0089881/\n"));
    expect(rows[0].imdbId).toBe("tt0089881");
  });

  it("counts rows with no date instead of guessing one", () => {
    const { rows, skipped } = readImportRows(parseCsv("Title,Date\nRan,\nHeat,2025-01-01\n"));
    expect(rows.map((row) => row.title)).toEqual(["Heat"]);
    expect(skipped.noDate).toBe(1);
  });

  it("asks for what it cannot find, and takes a column pointed out by hand", () => {
    const table = parseCsv("Thing,Seen\nRan,2025-01-01\n");
    expect(readImportRows(table).missing).toEqual(["title"]);
    expect(readImportRows(table, { title: 0 }).rows[0]).toMatchObject({ title: "Ran", watchedOn: "2025-01-01" });
  });
});

describe("combineImportTables", () => {
  const tables = [
    { name: "watched.csv", ...parseCsv(LETTERBOXD_WATCHED) },
    { name: "ratings.csv", ...parseCsv(LETTERBOXD_RATINGS) },
    { name: "watchlist.csv", ...parseCsv(LETTERBOXD_WATCHLIST) },
    { name: "diary.csv", ...parseCsv(LETTERBOXD_DIARY) },
  ];

  it("leads with the diary, rewatches and all, adds films only watched names, and fills ratings", () => {
    const { rows } = combineImportTables(tables);
    expect(rows.map((row) => [row.title, row.watchedOn, row.rating])).toEqual([
      ["Past Lives", "2026-12-18", 2],
      ["Crouching Tiger, Hidden Dragon", "2026-12-20", 1],
      ["Past Lives", "2026-11-01", 2],
      ["Ran", "2024-01-06", -2],
    ]);
  });

  it("never imports a watchlist as watched", () => {
    expect(isWatchlistFile("watchlist.csv")).toBe(true);
    expect(isWatchlistFile("WATCHLIST.csv")).toBe(true);
    expect(isWatchlistFile("diary.csv")).toBe(false);
    expect(combineImportTables(tables).rows.some((row) => row.title === "Solaris")).toBe(false);
  });

  it("is nothing when no table has a title and a date", () => {
    expect(combineImportTables([{ name: "x.csv", ...parseCsv("A,B\n1,2\n") }])).toBeNull();
  });
});

describe("describeImportSource", () => {
  it("names the app the columns came from", () => {
    expect(describeImportSource(parseCsv(LETTERBOXD_DIARY).headers)).toBe("Letterboxd");
    expect(describeImportSource(parseCsv(IMDB_RATINGS).headers)).toBe("IMDb");
    expect(describeImportSource(parseCsv(MOVIE_BOWL).headers)).toBe("Movie Bowl");
    expect(describeImportSource(["Movie", "Seen"])).toBe("File");
  });
});

const solaris72 = { id: 593, title: "Solaris", release_date: "1972-03-20", popularity: 9 };
const solaris02 = { id: 2103, title: "Solaris", release_date: "2002-11-27", popularity: 20 };

describe("chooseTmdbMatch", () => {
  it("takes the one movie with that title and year", () => {
    expect(chooseTmdbMatch({ title: "Solaris", year: 1972 }, [solaris02, solaris72])).toMatchObject({ status: "new", movie: solaris72 });
  });

  it("asks when the title names more than one movie and there is no year", () => {
    expect(chooseTmdbMatch({ title: "Solaris", year: null }, [solaris72, solaris02])).toEqual({
      status: "check", movie: solaris02, others: [solaris72],
    });
  });

  it("asks when only a near title was found", () => {
    expect(chooseTmdbMatch({ title: "Solaris (restored)", year: 1972 }, [solaris72])).toMatchObject({ status: "check", movie: solaris72 });
  });

  it("matches across accents, case and punctuation", () => {
    const amelie = { id: 194, title: "Amélie", release_date: "2001-04-25" };
    expect(chooseTmdbMatch({ title: "AMELIE", year: 2001 }, [amelie])).toMatchObject({ status: "new", movie: amelie });
  });

  it("never swaps a title it does not know for some other film", () => {
    const pastLives = { id: 666277, title: "Past Lives", release_date: "2023-06-02" };
    expect(chooseTmdbMatch({ title: "Wim Wenders short films" }, [pastLives])).toEqual({ status: "none", movie: null, others: [] });
    const wings = { id: 144, title: "Wings of Desire", release_date: "1987-10-29" };
    expect(chooseTmdbMatch({ title: "Wenders: Wings" }, [wings])).toEqual({ status: "none", movie: null, others: [wings] });
  });

  it("tells titles in other scripts apart", () => {
    const ikiru = { id: 3782, title: "生きる", release_date: "1952-10-09" };
    const ran = { id: 11645, title: "乱", release_date: "1985-06-01" };
    expect(chooseTmdbMatch({ title: "乱", year: 1985 }, [ikiru, ran])).toMatchObject({ status: "new", movie: ran });
  });

  it("is none when TMDB has nothing", () => {
    expect(chooseTmdbMatch({ title: "Home movies" }, [])).toEqual({ status: "none", movie: null, others: [] });
  });
});

describe("matchImportRows", () => {
  const details = (id) => ({ id, title: `Movie ${id}`, runtime: 100, genres: [{ id: 1, name: "Drama" }] });

  it("goes by ids first, searches a title once however often it appears, and fills details", async () => {
    const searchMovies = vi.fn(async () => [solaris72, solaris02]);
    const findImdb = vi.fn(async () => ({ id: 11 }));
    const getDetails = vi.fn(async (id) => details(id));
    const onProgress = vi.fn();
    const rows = [
      { title: "Heat", year: 1995, tmdbId: 949 },
      { title: "Ran", year: 1985, imdbId: "tt0089881" },
      { title: "Solaris", year: 1972 },
      { title: "solaris", year: 1972 },
    ];

    const matched = await matchImportRows(rows, { searchMovies, findImdb, getDetails, onProgress, concurrency: 2 });

    expect(matched.map((row) => [row.status, row.movie.id])).toEqual([["new", 949], ["new", 11], ["new", 593], ["new", 593]]);
    expect(searchMovies).toHaveBeenCalledTimes(1);
    expect(matched[2].movie).toMatchObject({ runtime: 100, release_date: "1972-03-20" });
    expect(onProgress).toHaveBeenLastCalledWith(4, 4, expect.any(Object));
  });

  it("marks a row whose lookup failed, rather than calling it unknown", async () => {
    const matched = await matchImportRows([{ title: "Ran" }], {
      searchMovies: async () => { throw new Error("offline"); },
      getDetails: async () => null,
    });
    expect(matched[0]).toMatchObject({ status: "none", failed: true });
  });
});

describe("toImportEntry and isAlreadyInHistory", () => {
  const row = { title: "Solaris", year: 1972, watchedOn: "2026-12-01", rating: 2 };

  it("sends the matched movie, or the row as a custom title", () => {
    expect(toImportEntry(row, { movie: { ...solaris72, runtime: 167, genres: [{ name: "Drama" }], poster_path: "/s.jpg" } })).toEqual({
      watched_on: "2026-12-01", rating: 2, title: "Solaris", tmdb_id: 593, poster_path: "/s.jpg",
      release_date: "1972-03-20", runtime: 167, genres: ["Drama"], overview: null,
    });
    expect(toImportEntry(row, { movie: null, keepRating: false })).toEqual({
      watched_on: "2026-12-01", rating: null, title: "Solaris", release_date: "1972-01-01",
    });
  });

  it("is already here when the same movie or custom title has that day", () => {
    const history = [
      { tmdb_id: 593, title: "Solaris", watched_on: "2026-12-01" },
      { tmdb_id: -4, title: "Home Movies", watched_on: "2026-12-02" },
    ];
    expect(isAlreadyInHistory({ tmdb_id: 593, title: "Solaris", watched_on: "2026-12-01" }, history)).toBe(true);
    expect(isAlreadyInHistory({ tmdb_id: 593, title: "Solaris", watched_on: "2026-12-03" }, history)).toBe(false);
    expect(isAlreadyInHistory({ title: "home movies", watched_on: "2026-12-02" }, history)).toBe(true);
  });
});

describe("chunk", () => {
  it("splits into batches the database takes", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});
