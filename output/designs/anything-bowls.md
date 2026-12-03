# Anything Bowls

Status: built (December 2026). Step 1: anyone can create an anything bowl,
add slips with a tag and a link, narrow the draw by tag and open the drawn
slip's link. Step 2: restaurant bowls were folded into anything bowls and
Google Places retired.

## Why

Restaurant bowls showed that the bowl is useful well beyond movies, and also
what a specific kind costs: a Google key, three API routes, two monthly
budgets, a weekly API check, and about a thousand lines that only one kind of
bowl uses. Scott asked (December 2, 2026) whether a bowl that holds anything
would serve better than adding more specific kinds. Chores, date ideas, board
games, books and places to eat all want the same thing the movie bowl gives:
fair turns, who's here, the reveal, a record of what came up. None of that
needs a lookup.

The mockup (https://claude.ai/artifact/WEqdvodroY4xnip3L6iken, files in the
project's `custom-bowls/mockup/`) put today's restaurant bowl next to the same
bowl as an anything bowl. Scott chose to build anything bowls and fold
restaurants in.

## Decisions

- **A third kind.** `bowls.kind = 'anything'`, fixed at creation like the
  others. Its slips are `bowl_movies` rows with a non-positive `tmdb_id`, so
  every TMDB path already leaves them alone, exactly as restaurant slips do.
  The client calls both paper kinds "slip kinds" (`isSlipKind`): no poster,
  no streaming, no theater, no Watch History or ratings, and left out of the
  TV and solo draw.
- **Open to everyone.** No Settings switch. The create dialog offers Movies
  and Anything to every account, and Restaurants only while the restaurant
  switch is on. The first-run screen still makes a movie bowl.
- **An emoji is the bowl's identity.** `bowls.emoji`, picked from eight at
  creation (`ANYTHING_EMOJI`), shown on the corner of a violet bowl in every
  list and picker and on every slip. The table only bounds the length, so a
  longer list later needs no migration. It cannot be changed after creation
  yet.
- **One tag per slip, in the bowl's own words.** Stored in
  `bowl_movies.cuisine`, which restaurant bowls already use for the same job:
  the database says cuisine, the interface says tag, the way a favorite is a
  pin underneath. The add sheet offers every tag the bowl's slips carry
  (drawn ones included) and a + to make a new one. The filter sheet's chips
  are the tags, with Only, and slips without one are Other.
- **One optional link, and it is the drawn slip's only button.** A Maps link
  (Google or Apple) reads Directions; any other link is named by its site.
  No link, no button: an anything slip never falls back to a Maps search,
  because most slips are not places. Only `http` and `https` links are kept,
  checked in the client and by a table constraint, so a `javascript:` link
  can never reach someone else's screen.
- **Nothing is looked up.** No search to add, no hours, no details. The add
  sheet is the slip itself: what it is, the tag, the link, why it is in.
- **Draws work as they did for restaurants.** The draw event copies the tag
  and the link; a return puts both back; no personal history is written. The
  two-hour return applies, as it does to a movie.

## Step 2: folding restaurant bowls in

Built (migration `20261203180000_fold_restaurant_bowls_into_anything`).
Each restaurant bowl became an anything bowl with the plate emoji, keeping
its members, slips and drawn list. Cuisine was already the tag. Every
restaurant, drawn ones included, got a Maps link
(`https://www.google.com/maps/search/?api=1&query=<name>&query_place_id=<id>`,
the place id only where Google gave one), so Directions keeps landing on the
place with no lookup. The Places routes, their budgets and table, the
restaurant switch, the planned-day return window, `GOOGLE_PLACES_API_KEY`
and the scheduled Places check went with it.

What restaurant bowls lose: Google search to add, the Open filter, returning
a draw until the end of the day it was drawn for, and the drawn sheet's
open-until line, Reserve, Website and Call.

## Later

- Changing a bowl's emoji from Bowl Settings.
- Anything bowls on the TV and in solo draw: nothing in them depends on a
  lookup, so only the surfaces need work.
