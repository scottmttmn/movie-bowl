# Header menu

Status: built (December 2026).

The ☰ menu in the header was six text rows -- About, Invitations, Watch
History, Settings, Send feedback, Log out -- with no shape to tell them apart,
About first. Scott found it flat and long, and it could not scroll.

## What it is now

- **Three tiles** across the top for the places an account goes: Watched
  (the Watched strip's ticket, in its sky blue), Invites (an envelope, with
  the pending-invitation badge on its corner) and Settings (a gear). The tile
  for the page you are on is marked and inert.
- **One quiet line** underneath for everything else: About, Feedback, Log
  out. Log out keeps the rose it had. Signed out, the line is About and Log
  in, and there are no tiles.
- The panel is **solid**. It used to be translucent with its own backdrop
  blur, but a backdrop filter nested inside the header's never applies, so
  the page showed through it sharp. It is capped at the viewport's height and
  scrolls, which matters on a phone held sideways.

Options A (grouped rows with icons) and B (an account card leading to
Settings) were mocked beside it; Scott picked the tiles on 2026-12-16.
