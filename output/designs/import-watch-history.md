# Import watch history

Status: built (December 2026).

Watch History could already export (a Letterboxd-shaped CSV). Import is the
other direction: bring a history in from Letterboxd, IMDb, Movie Bowl's own
export, or any spreadsheet with a title and a date, so a new account's
calendar is full on day one.

## Where it is

- Watch History's header keeps **+** (log a movie) and folds Share, Import
  and Export behind one **⋯** with a word on each (`WatchHistoryMoreMenu`).
  Four lookalike icons read as nothing to someone new. While a share link is
  live the ⋯ wears a rose dot and the Share row says On, which keeps the old
  rule that a live link never goes unnoticed.
- An empty Watch History offers "Bring your history from Letterboxd or
  IMDb": the person who most needs import is someone new.
- The ? panel knows it (`import_history`, `export_history`).

## The flow (`ImportHistorySheet`)

1. Choose (or drop) a `.csv` or `.zip`. The source is recognized from the
   file's columns; the From chips only say where each app keeps its export.
2. Matching, with a progress bar over the posters found so far.
3. Review: new / already here / check, a strip of the new posters, a Check
   list (a likely match to confirm, the other year a tap away, or a title TMDB
   does not know to keep as custom or skip), and a Ratings switch showing how
   stars become thumbs. Nothing is saved before "Add N to Watch History".
4. The sheet closes on the month of the newest movie it brought, with a
   banner whose Undo takes the whole import back out.

## Surviving a format change

Scott's worry was that another site changing its export breaks this. So no
code knows a site's file by heart (`utils/watchHistoryImport.js`):

- Columns are found by meaning, with names compared without case or
  punctuation: a title, a year, the day watched (preferred over the day
  rated, then any other date), the person's rating (never a public "IMDb
  Rating"), a TMDB id, an IMDb id (also found in any cell, such as a URL).
- A file with no column that reads as a title or a date asks "Which column
  is the movie?" (or the day) and lists its columns with a sample value.
- A file it cannot read at all offers Send report, through the feedback
  route, carrying only the column names, never a row.
- A zip (Letterboxd's) is read as its top-level CSVs: the table with the best
  date leads (the diary, with rewatches), films only another table names join
  it, ratings fill rows that have none. Watchlists are never read as watched,
  by file name.
- The tests hold a sample of each real export, so a change is a new sample
  and a column name or two.

Trakt was left out of the chips: its own export is for paid members and is
JSON. A Trakt CSV from a third-party tool still imports as "any CSV".

## Matching

Through the app's own TMDB routes, six at a time, a title searched once per
import. A TMDB id is used as is; an IMDb id goes through `/find`
(`/api/tmdb/search?type=imdb`, no new function); a title takes the one movie
with that exact title (accents, case and punctuation aside) and year, and
anything less certain is put on the Check list. A lookup that fails is never
added as a custom title: it is left out, with Try again.

Ratings: stars or tens to thumbs in four even bands -- ½ to 1½ stars two
down, 2 to 2½ one down, 3 to 3½ one up, 4 and over two up (IMDb: 1-3, 4-5,
6-7, 8-10).

## Saving (`20261220120000_import_watch_history.sql`)

`import_my_watch_events(batch_id, entries)` saves up to 500 entries a call as
ordinary `manual` entries stamped with `user_watch_events.import_batch_id`.
The same movie (or custom title) on the same day is skipped, whether it was
already there or earlier in the file, which is also what makes a retried
batch harmless. Imports and undos take turns per person, so that holds for a
retry sent while the first try is still running, and an undone batch is
remembered (`undone_watch_imports`) so a late try cannot save it again. A
rating is written only where the movie has none: a file never overwrites a
thumb given here. `undo_my_watch_import(batch_id)` deletes only that import's
entries, only the caller's; ratings go with the last entry of their movie, as
always.
