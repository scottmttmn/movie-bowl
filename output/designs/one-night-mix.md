# One-night mix

Status: built December 16, 2026 on web and TV. Migration
`20261216120000_add_one_night_mix.sql` ships with the next release.

## The idea

Scott, December 16, 2026: bowls that grow draw from the movies of people who
aren't in the room, and the case that matters is watching with friends you
don't usually watch with. Rejected on the way here: a new-device notification,
a confirm step before the reveal, location, and presence from having the app
open. What stayed: friends keep their own bowls, and for one evening a friend
brings their own movies into this bowl's draw. Nothing merges for good.

## How it works

- The who's-here sheet ends its list with **+ Friends** (a dashed sky-blue
  face). It shows a QR code, "Scan to bring your movies" and Share link. On a
  one-person bowl, where Draw does not ask, the people count under the bowl
  opens the same sheet. The television puts the code on the big screen from a
  "+ Friends" face at the end of the faces row.
- The friend scans (`/mix/:token`, signed in), sees each of their movie bowls
  with how many of **their own** undrawn titles it holds, unchecks any, and
  taps Bring. Only slips they added travel: a partner's never leave home, and
  no slip's note comes along. Starter-pack slips stay home too. One copy per
  title, and a title already undrawn in the host bowl is skipped.
- The copies are ordinary slips of the host bowl (`bowl_movies.mix_guest_id`),
  so filters, streaming priority, Finish by, every draw method, rotation and
  the reveal work on them unchanged. In rotation a friend is never-drawn, so
  goes first; person-first gives them one more pile.
- A friend is a row in the sheet with a small sky bowl on their initial, and
  can be checked out like a member. "Take them back" on the friend's page
  removes them at any time.
- A friend stays 30 minutes after they scan or after the last draw, whichever
  is later; a redraw restarts it. Nothing runs on a clock: `get_bowl_mix`
  clears whoever has lapsed when anyone reads the bowl, and the draw refuses a
  lapsed copy in the meantime. The code itself lasts 30 minutes.

## Where the draw lands

- The draw is the **host bowl's**: its Watched, "Added by Sam".
- Friends who were checked in get it in their Watch History
  (`settle_bowl_mix_draw`, called by the drawing phone right after the draw,
  like `leave_away_members_out_of_draw`; a failure leaves an ordinary draw).
  Checked in means at the moment of the draw: the draw records who was visiting
  in `bowl_mix_draw_guests`, so a friend who takes their movies home before it
  is settled still gets it, and one who arrives after does not.
- The friend's own bowls are untouched, like Draw for myself, **unless two or
  more people from the drawn slip's bowl were checked in** (Sam and Riley from
  the same bowl). Then it counts there too: the slip leaves that bowl and a
  draw event linked to the host's (`mix_parent_event_id`) shows in its
  Watched. Each friend still scans for themselves.
- Put back (the two-hour return) undoes it for everyone: off the host's
  Watched and the friends' history, never into the host bowl, and back into
  the friend's bowl only if the draw counted there. It works after the friends
  have gone.

## Not built

- No picker of people you share other bowls with: bringing movies always
  needs the friend's own consent on their own phone.
- A one-person bowl on the TV never opens the faces, so its "+ Friends" is on
  the phone only.
