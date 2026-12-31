# I watched it

Status: built December 31, 2026 on web. Migration
`20261231230000_mark_own_movie_watched.sql` ships with the next release.

People watch movies from the bowl without drawing them. Before this, the only
way to say so was to log the movie in Watch History, which then offered to take
your copy out of your bowls.

## What it does

- The sheet of a movie you added, opened from My Movies, has "I watched it".
- It asks for the day (today unless changed), who watched and your thumb.
- The movie always leaves the bowl. Scott, December 31, 2026: "It should remove
  it from the bowl."
- Just you: it goes in your Watch History and nowhere else, and reads "Just me"
  there. The bowl's watched list does not say it was watched.
- With anyone else lit: it goes in the bowl's watched list on the day chosen,
  and in the Watch History of the people lit. A member who is not lit gets
  nothing.
- A note under My Movies offers Undo until it is dismissed. The database allows
  it for two hours after marking, only to whoever marked it, whatever day was
  chosen. A movie marked for yourself can also be undone from Watch History,
  and one marked together today can be moved back from Watched.

## Decisions

- **It is nobody's turn.** The event is marked `marked_watched`, and rotation's
  draw and its "who's next" list both skip it.
- **The faces are the switch.** There is no separate choice of where it goes;
  one line under the button says it.
- **Only your own movies**, and any member may, including one who may not draw:
  it reveals nothing hidden and spends nothing.
- **Only this bowl.** A copy of the same movie in another bowl stays there.
- A pack title you claimed leaves the bowl like any other of yours, rather than
  going back to the pack. Undo brings the claim back too, here and after
  drawing for yourself, so deleting it later still returns it to the pack.

## Left out

The television, anything bowls, and marking someone else's movie.
