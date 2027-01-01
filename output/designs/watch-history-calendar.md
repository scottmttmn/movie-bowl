# Watch History as a diary or a wall calendar

Status: built (December 2026).

Watch History was a vertical day-by-day list grouped by month, with a year
picker on the count line. Scott found it "fine" and wanted it great, leaning
into the calendar. Three directions were mocked in the real app (a wall
calendar, a dense diary, an agenda with a mini month); he chose the wall
calendar, one month at a time, and that shipped to staging on December 16 as
the whole page, with the month's movies listed beside it.

On December 20, before it reached production, he did not like how it looked
-- a grid of mostly empty days and a bare list of titles beside it -- and
asked for a list and a calendar to switch between, the app remembering which.
The list should be a list and nothing else, since the calendar covers dates:
of two mocked (poster-led rows, or the diary from the first round) he chose
the diary, in one column on a wide screen too, and wanted the year picker
back, because how many movies you watched this year is worth knowing.

## The page

- **The count line** is back to "68 watched in 2026 ⌄ · 71 all time": the year
  is the picker (`WatchedYearLine`, a native select under the words), the
  magnifier follows, and the view switch ends the line.
- **The switch** (`WatchHistoryViewToggle`): list and calendar as two buttons
  where there is room, the one in use lit rose; a phone has room for one, which
  shows the view it goes to. The choice is kept per device
  (`utils/watchHistoryView.js`); the list is the default.
- **List: a diary of one year** (`WatchHistoryDiary`). Months, each headed by
  its film-strip count and clock hours; in each, the movies newest first, the
  weekday and day leading the first movie watched on that day; a small poster
  (a custom title is its paper slip), the title, and "year · bowl" ("Just me"
  for a draw for yourself, "Logged" for one added by hand). Your four thumbs
  sit at the end of the row on a wide screen; a phone shows the thumb given,
  and the movie's sheet rates. One column at every width.
- **Calendar: one month.** Seven columns, Sunday first. A watched day wears the
  poster of what was watched; a double feature splits the cell, a third shows
  as `+1`. Your thumb rides on the corner of a single-movie day. Today is
  ringed; days still to come are dimmed, and weeks that have not started are
  left off. ‹ › and a sideways swipe step a month, from the oldest month holding
  a movie to this one; the month's name opens a picker of every month, those
  holding a movie in rose with their count. It opens on this month. The month's
  list is not repeated under it: that is the other view.
- **Stepping.** A movie opened from either view steps on through the whole
  history (swipe, ← →), oldest to newest, so right is later the way the
  months turn; a search steps through its results. The date heads the sheet,
  with dots under it only on a day holding more than one movie. A calendar day
  therefore reads left to right, first watched first, and a tap opens the left
  poster. The page behind turns to the month of the movie on the sheet, so
  closing lands beside it.
- **The year follows.** The calendar's year is the month on screen, and turning
  into another year carries the list along; picking a year turns the calendar
  to the last month of it something was watched.
- **Log a day.** An empty day, today or earlier, opens Log a watched movie
  already on that date; on a pointer that hovers it shows a + first. Saving
  lands the calendar on that month. The header + logs today.
- **Search** spans every year, so its results are the diary with the year on
  each month.

## The share link

`/w/:token` offers the same two views, read-only, the viewer's own choice
remembered on their device: nothing to open or log, and the calendar opens on
the last month something was watched. The owner's thumbs and comments appear
only under "Show my comments". Bowl names and slip reasons never appear, so the
diary's rows there carry the year alone.

Mockups: `/mnt/project-files/watched-history/` (project files, not the repo):
`mockup/` the first round, `v2/` the one-month calendar, `v3/` the switch and
two lists, `v4/` the diary with the year picker.
