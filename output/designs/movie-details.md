# Movie details

Status: implemented, August 2026.

Keep the detail view compact and give its actions a clear hierarchy, on both
phones and desktop. This is a presentation change; adding, pinning, editing
comments, returning watched movies, and provider-link permissions are unchanged.

- Pair a portrait poster with the title, year, runtime, and contributor. Avoid
  the oversized poster stage. Missing or failed posters use a dark placeholder.
- Use the shared My Movies poster pin icon, with one short explanation below
  the header. Preserve pending states, errors, and disabled reasons. Do not add
  a separate pin form or a Pinned badge.
- Put a prominent **Watch trailer** button beside the title. Load the player
  only when requested, at full content width below the header. Hide it when
  the movie changes.
- List streaming providers once under **Where to watch**, marking the user's
  saved services. Keep native secure new-tab launch links and Watchmode credit.
  A movie opened from the watched strip or from Watch History drops the section
  and its provider lookup: the group has already seen it, so availability is no
  longer the question the detail answers. The TV's Watch History detail drops
  the same things — see `tv-watch-history-details-and-safe-return.md`.
- Place comments below streaming information in a subdued note card, with a
  small Edit action. An empty editable comment has only **Add a comment**;
  opening the editor focuses it. Preserve plain text, line breaks, validation,
  save errors, and the option to clear a note.
- Keep Close outside the scrolling content. If an add/return action exists,
  keep it in the footer; do not duplicate Close at the bottom.

Validation includes shared component and screen tests, desktop/mobile browser
smoke tests for persisted pins and comments, and visual checks for normal,
long-title, long-comment, missing-poster, disabled-pin, and watched states.

## December 2026: the movie leads

- Delete and Remove from watched left the footer for a quiet trash can beside
  the ✕ (`TrashButton`, on `SlipSheet` too). It opens the same confirmation.
- The reason sits on a paper slip, as it does right after a draw, with a pencil
  to edit it. Its heading is spoken, and shown only while editing or where it
  folds away (Watch History).
- Dates read "Dec 19", with the year only when it isn't this one
  (`utils/displayDate.js`).
- Past the two-hour return, Move to Bowl is simply gone, with no note about it.
