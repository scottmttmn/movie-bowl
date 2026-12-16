# Rating and genre filters

Status: built (December 2026).

The Filters sheet's Rating and Genre rows were chip grids with All, Clear and
an "Only" half on every chip. Scott found them awkward, and the two things
people actually do with them were buried: keep the draw under a rating, and
either leave one genre out or keep just one.

## Rating: a ladder with a floor and a ceiling

Four steps, G, PG, PG-13 and R+, NC-17 folded into the top one. Two thumbs set
the lowest and highest rating, the same control as Length. Above each step a
stack of squares, one per remaining title of that rating, lit while the range
keeps it; unrated titles stack over the amber `?`, which keeps or drops them.
The stacks read only the bowl's daily metadata cache, never TMDB, so a title
the cache does not hold yet sits out of them rather than being guessed. They
count titles, never odds.

The row reads the range the way it would be said: Any rating, Up to PG-13,
PG and up, PG to PG-13, Only PG.

Stored as before, `selectedRatings`, now always the contiguous span the range
covers. A selection the old chips saved with a hole in it is read as its span
on load, so the phone, the draw and the TV agree on it.

## Genre: Skip or Only

A two-way switch over the chips says what a tap means. Skip, where it starts:
a tapped genre is struck out, and any movie carrying it leaves the draw, so
"no horror" drops a horror-comedy too. Only: the tapped genres are kept and
the rest go dim. Changing the switch starts over rather than reinterpreting
the chips already tapped, which would turn "no horror" into "only horror".
Untapping the last "only" genre means every genre, not none. The amber `?`
keeps or drops titles with no genre.

Stored as `selectedGenres` (the only list, null for every genre) and
`skippedGenres`; an only list wins, and the two are never saved together.

## Television

Unchanged: it has no rating or genre controls and follows the account's saved
filters, skipped genres included.
