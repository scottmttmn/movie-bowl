# Watch History as a wall calendar

Status: built (December 2026).

Watch History was a vertical day-by-day list grouped by month, with a year
picker on the count line. Scott found it "fine" and wanted it great, leaning
into the calendar. Three directions were mocked in the real app (a wall
calendar, a dense diary, an agenda with a mini month); he chose the wall
calendar, shown one month at a time.

## What it is

- **One month, as a calendar.** Seven columns, Sunday first. A watched day
  wears the poster of what was watched; a double feature splits the cell, a
  third shows as `+1`. A custom title has no poster, so it is drawn as the
  paper slip it was. Your thumb rides on the corner of a single-movie day.
  Today is ringed; days still to come are dimmed, and weeks that have not
  started are left off.
- **Paging.** ‹ › step a month, from the oldest month holding a movie to this
  one; a sideways swipe across the grid does the same. The month's name opens
  a picker: every year from now back to the oldest, the months holding a movie
  in rose with their count. The page opens on this month.
- **The month's list.** Under the calendar on a phone, beside it on a wide
  screen: day, title and your four thumbs, newest first, so titles stay
  readable and unrated movies stay one tap from a rating. The movie's sheet
  holds the rest (bowl, comments, Wikipedia, edit).
- **Tap a day to log.** An empty day, today or earlier, opens Log a watched
  movie already on that date; the sheet names the day. Saving lands the
  calendar on the month the entry went into. The header + still logs today.
- **Tally.** Under the month's name: the film strip with the month's count and
  the clock with its hours (runtimes only, so a month of custom titles shows
  no time).
- **Search** is unchanged in spirit: it spans every month and year, so its
  results are the dated month-and-day list rather than a calendar to page.

## The share link

`/w/:token` shows the same calendar, read-only: nothing to open or log, and it
opens on the last month something was watched rather than on an empty one.
The owner's thumbs (on the day and in the list) and comments appear only under
"Show my comments", as before. Bowl names and slip reasons never appear.

## What it replaced

The year picker on the count line (`WatchedYearLine`) is gone: the calendar's
picker holds the years. The count line is now the all-time count and the
search glyph.

Mockups: `/mnt/project-files/watched-history/` (project files, not the repo).
