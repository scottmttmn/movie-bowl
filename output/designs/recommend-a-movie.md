# Recommend a movie

Status: built January 2, 2027 on web. Migration
`20270102140000_add_movie_recommendations.sql` ships with the next release.

## The idea

Scott wanted to recommend a movie to other people. Scott approved this on
January 2, 2027: a link for one movie, sent the way people already talk to each
other, with a line about why.

## How it works

- A watched movie's sheet, in Watch History and in a bowl's Watched, has a
  paper plane beside the close button. Hand-added titles do not: there is no
  movie to look up at the other end.
- It opens a slip to write on, 300 characters at most, and **Share link** hands
  the link to the phone's own share sheet, or copies it where there is none.
- `/r/:token` shows the movie, its trailer and the slip with the sender's
  display name. Looking takes no account.
- **Add to [bowl]** makes it the reader's own slip in their own bowl, the home
  bowl unless they pick another. Its note is the sender's words with the name in
  front, "Scott: ...", because the slip belongs to the reader by the night it is
  drawn. Signed out, the button signs in first and comes back. Someone with no
  movie bowl names one first.

## What it does not do

- No inbox, replies, or word back that someone opened, added or watched it. The
  app is not meant to become social; see `watch-history-share-link.md`.
- Nothing goes into someone's bowl except by their own tap. Guest add links
  already cover the times they ask.
- The sender's private comment is never put on the slip for them.

## The link

- `movie_recommendations` is sealed: `create_movie_recommendation` (signed in)
  and `get_movie_recommendation` (anyone) are its only writer and reader.
- It keeps the TMDB id and the note, never TMDB's title or poster. The page asks
  TMDB when it opens, so nothing here needs the six-month refresh.
- The same note about the same movie is the same link, and an account makes at
  most 50 a day.
- A link does not expire and there is no control to turn one off. It goes when
  the account does.

## The preview in a message

A messaging app reads a link's first HTML and runs no script, and this app
answers the same empty page everywhere. So `/r/:token` is rewritten to
`api/_lib/recommendationPreview.js`, which answers the movie's tags and a line
of script that carries a person on to the same address with `?open=1`. The
rewrite is skipped when `open` is there, so that visit gets the app. When
nothing can be read, the tags say Movie Bowl and the person still goes on.

The dev server has no rewrite and opens the page directly.
