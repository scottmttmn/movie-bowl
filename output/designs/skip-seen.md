# Skip what someone here has seen

Status: built December 29, 2026 on web and TV. Migration
`20261229210000_skip_movies_seen_with_a_friend.sql` ships with the next
release.

## The rules

Scott, December 29, 2026:

- One person in the room having seen a movie is enough to skip it.
- Seen means in the past year. "Ever" would rule out old favorites.
- Your own viewing never rules out your own slip, because you put it in wanting
  to see it again. Someone else here having seen it does.
- It is for draws with a friend (the one-night mix), not the shared bowl's own
  draws, and it is on without being asked for.

The first mockup had it as a filter for every draw, off by default. A shared
bowl already drops what its people drew together, so it mattered least there.

## How it works

- The who's-here sheet shows "Skip seen in the past year" with a crossed-out
  eye, how many slips it left out, and a switch, only while a friend is checked
  in. The television has the same switch in its panel. It is not in Filters.
- Everyone checked in counts: members, the friends, and whoever is drawing.
  Someone marked away does not.
- Switched off, it stays off on that device while those friends are here, for
  at most the evening. The next friend starts with it on.
- It runs with the ordinary filters, before streaming priority, whose fallback
  would otherwise hand the skipped titles back.
- "Draw for myself" and an assistant's draw have no friends in them, so it does
  not apply.

## Whose history it reads

Watch History is private to each person, so the database does the comparing.
`get_bowl_mix_seen_movie_ids` takes who is away and returns only slip ids. It
answers people who may draw in the bowl, and only while a friend who is not
marked away is visiting. Matching is by TMDB id, or by name where either side
has none, unless their years differ.

The interface shows how many, never which or who, and My Movies does not dim
the slips. That is discretion rather than a guarantee: the counts move as
people are checked in and out, and someone who can draw in the bowl could work
out from the answers what a person here has seen among the bowl's titles.

It knows only what is logged in Movie Bowl, imports included. A friend who logs
nothing is never the reason a movie is skipped.

The draw asks again at the moment it runs. If it cannot, it stops and says so
rather than draw something that should have been skipped.
