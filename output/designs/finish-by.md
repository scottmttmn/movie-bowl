# Finish by

Status: built December 11, 2026 on web and TV.

## The idea

Scott, December 11, 2026: pick when the movie has to be over, and let the app
work out how long a movie may run. "We need to be done by 10:30" is the
question people actually have at the draw; "up to 2 hr 25" is the same answer
in the Length filter's terms. Mockups are in the project's
`pitches/finish-by/` folder.

## How it works

- Finish by is the Length filter's longest end read off the clock, not a second
  filter beside it. Tapping 10:30 moves the Length slider's top thumb to the
  minutes left until 10:30; dragging the thumb to 2 hr lights the time it would
  end (10:05) in the row of times. They cannot disagree because there is only
  one limit. Any clears both.
- The row offers Any and four half hours, starting with the first that leaves
  room for a 90-minute movie. A length that ends between the half hours takes
  the nearest one's place, so the row always shows the limit in force.
- It sits in two places on the phone and computer: under the people in the
  who's-here sheet, because that is the draw's confirmation, and above the
  Length slider in Filters, which gains a second row of tick labels in clock
  time. Bowls with one member, and "Don't ask again", reach it through Filters.
  Drawing for yourself has its own pool and does not use it.
- A chosen time holds the time. It is kept on the device for the account and
  bowl, its minutes shrink as the evening goes on, and once the time has passed
  the bowl goes back to the saved Length. A dragged length holds the length and
  is saved to the account, as before. Tonight's time never overwrites the saved
  Length.
- The clock wins over a shortest length it has fallen under: a movie that
  cannot be over in time is the one thing choosing a time asked to avoid.
- No allowance for trailers or settling in. A 15-minute and then a 5-minute
  buffer were tried in the mockup; Scott found the buffer confusing, and a
  runtime already carries its end credits.
- The mark is a waving checkered flag (`FinishFlagGlyph`): a finish line. A
  clock read as "length", and a skip-to-end arrow was less obvious.

## Television

The length button (Any, 2, 2½, 3 hr) became the finish-by button. Each press
walks the same half hours and back to none, and the button names the time. It
is kept per TV and bowl (`tv:<bowl>`), apart from the TV's device overrides.
An account Length shows on it as the time it would end, and the walk starts
from there. The old per-TV longest-length override was retired: a television
that stored one simply stops applying it.

Scott had asked for a 90-minute step on the old button; the finish-by button
replaced it instead, which he expected might make the step moot.

## Not built

- No indicator on the stat line. The film-strip count already shows what the
  limit leaves, as it does for any other filter.
- No count beside each time. Counts come from the resolved pool, and the pool
  is only resolved for the limit in force.
