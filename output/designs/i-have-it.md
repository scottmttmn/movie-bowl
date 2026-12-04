# I have it

Status: built (December 2026). The follow-up below is not.

## Why

The movie data (TMDB, from JustWatch) knows the services that stream a movie.
It cannot know about the DVD on the shelf, a movie bought on Apple TV or Prime
Video, or a free service JustWatch does not track yet, such as Google TV
Freeplay in December 2026. With "favor my services" on, the draw used to drop
those movies, and the drawn movie offered to rent one you already have.

## What it is

One tap on a movie's sheet, **I have it**, marks it as a movie you can watch.
The mark belongs to you, like your services and ratings, and is kept per TMDB
movie, so it follows the movie into every bowl, solo draw and the television,
and outlives drawing it. Custom titles cannot be marked: they have no shared id.

A marked movie is carried by one more service of yours, also called **I have
it**. The first mark adds it to the end of your ranked services, where you can
drag it like any other. Taking a mark off never removes the service, and
removing the service from your list leaves the marks in place, counting for
nothing until it is back: Settings offers it beside the other services, and
the next mark adds it again too. Because it is a service, everything that already asks
"can I watch this?" answers without special cases: favor my services, top
service first, the count under the bowl, solo draw and the TV.

It does not say how you have the movie. Picking a kind (disc, digital copy,
Freeplay, elsewhere) was mocked as an option and set aside as one tap more than
the common case needs.

## Where it shows

- **A movie's sheet**, in Where to watch, as a pill beside your services:
  dashed with a + until pressed, then green with a check.
- **A watched movie's sheet** (Watch History and a bowl's Watched), beside the
  Wikipedia pill. That is where you mark a movie you bought after seeing it.
- **The drawn movie**: "You have it" in place of the Rent button. A service you
  rank above I have it still leads with its Watch button; ranked below it,
  it starts nothing on its own.
- **Search results** say "You have it" before the services that carry it.
- **The count under the bowl** says "2 you have", never "2 on I have it".
- **The TV** leaves the rental out and leads its logo row with the I have it
  glyph, named "You have it" to a screen reader. Marking is phone and web only.

Left alone: the Bowl Settings service chart (paid services only), departure
notices (nothing to leave), and Watch links (nothing to open).

## How

- `user_owned_movies` (user, TMDB id), read your own, written only through
  `set_my_movie_owned`, which also appends the service to your list and returns
  the list as saved.
- `lib/ownedMovies.js` reads the marks once per account and lays the service
  over provider data: `fetchStreamingProviders` for live lookups, and the
  bowl's daily filter cache in `useBowlFilterMetadata`. Neither cache stores
  the mark, so making or taking one off counts on the next read. Readouts key
  on the store's version, so a mark moves the count like adding a service.
- A marks read that fails or hangs past four seconds counts as nothing marked:
  the app as it was before marks.

## Follow-up, not built

For a movie you bought on Apple TV or Prime Video, the drawn movie could open
it there. The Watchmode lookup behind the Rent button already returns each
store's buy link, which is the same title page; an owned movie shows Play there
instead of Rent. A first cut would turn "You have it" into "Open in [your Rent
from store]" for a marked movie with that store's link.
