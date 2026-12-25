# I have it

Status: built (December 2026), with where your copy is added December 25, 2026.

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

## Where your copy is

A drawn movie you own used to say "You have it" and stop there. So once a movie
is marked, its sheet asks where, with four small tiles: a disc, Apple TV, Prime
Video, or somewhere else. Marking is still one tap; the tiles start unchosen,
nothing requires an answer, and pressing the chosen one takes it back. Taking
the mark off forgets the place with it.

Apple TV and Prime Video are the two that open, on a phone, a computer and the
television alike. The drawn movie's button becomes "Watch on Apple TV" and goes
to the movie's page there, which shows Play to someone who bought it. The page
is the store's buy or rent link, already fetched for the Rent button, so it
costs no extra lookup; without one the button opens that store's search. A
disc, somewhere else, or no answer keeps "You have it".

It holds the rank **I have it** holds: a service above it still leads, and it
leads the ones below. Like any service with a title page, it can open by itself
when the previews end. That page never charges anyone on its own.

## Where it shows

- **A movie's sheet**, in Where to watch, as a pill beside your services:
  dashed with a + until pressed, then green with a check.
- **A watched movie's sheet** (Watch History and a bowl's Watched), beside the
  Wikipedia pill. That is where you mark a movie you bought after seeing it. It
  does not ask where.
- **The drawn movie**: "Watch on Apple TV" or "Watch on Prime Video" when your
  copy is there, otherwise "You have it", in place of the Rent button. A service you
  rank above I have it still leads with its Watch button; ranked below it,
  it starts nothing on its own.
- **Search results** say "You have it" before the services that carry it.
- **The count under the bowl** says "2 you have", never "2 on I have it".
- **The TV** leaves the rental out and leads its logo row with the I have it
  glyph, named "You have it" to a screen reader, unless its button opens your
  copy. Marking is phone and web only.

Left alone: the Bowl Settings service chart (paid services only), and departure
notices (nothing to leave).

## How

- `user_owned_movies` (user, TMDB id), read your own, written only through
  `set_my_movie_owned`, which also appends the service to your list and returns
  the list as saved.
- `user_owned_movies.place` is written only through `set_my_movie_copy_place`;
  `resolvePreferredLaunchTarget` turns it into the button.
- `lib/ownedMovies.js` reads the marks once per account and lays the service
  over provider data: `fetchStreamingProviders` for live lookups, and the
  bowl's daily filter cache in `useBowlFilterMetadata`. Neither cache stores
  the mark, so making or taking one off counts on the next read. Readouts key
  on the store's version, so a mark moves the count like adding a service.
- A marks read that fails or hangs past four seconds counts as nothing marked:
  the app as it was before marks.
