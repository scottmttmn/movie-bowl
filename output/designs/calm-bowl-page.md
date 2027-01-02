# A calmer bowl page

Status: built (December 2026).

## Why

Someone seeing the app for the first time found the bowl page busy. On a
phone its first screen held thirteen controls before a single movie: help, +
and the menu in the header; the bowl's name, Filters, Invite and Settings
beside it; the movie, people and method marks; Draw, Add a movie, and a boxed
Previews first switch. Two of them repeated another: the header + did what
Add a movie under the bowl does, and Invite is also in the people sheet.

## What changed

Three options were mocked on the real bowl (fewer controls, quieter controls,
or both with the two actions side by side). Scott chose the last.

- **Draw and Add a movie side by side, the same size.** Adding is used at
  least as often as drawing, and this is the page a new person has to read
  without help (Scott, October 2026, when "Add to this bowl" became "Add a
  movie"), so neither outranks the other. Both are filled: Draw in the
  bowl's rose, Add a movie in the paper of a slip (`btn-paper`). It began as
  an outline and read as secondary, so it was filled a week later; see
  "Adding, as plain as drawing" below.
- **No header + on a bowl's own page.** It returns on a bowl's settings and
  away from a bowl, where nothing else adds.
- **No Invite icon beside the bowl's name.** The owner invites from the
  people sheet, opened by the people count under the bowl.
- **Header icons without boxes** (`icon-btn-quiet`): the menu, the + where it
  shows, Filters and Settings, the way the help ? already was.
- **Previews first moved to the top of Filters**, outside their fieldset, so
  a filter read still loading leaves it working and Reset leaves it alone.
  It is still a device setting, and still hidden from someone who cannot
  draw.
- **A camera in the stat line while previews are on**, with the preview count,
  in the rose of anything set for tonight; it opens Filters. Scott asked for
  it: tucked away, the setting still has to show. Off, the line says nothing.

Mockups: `/mnt/project-files/calm-home/mockup/` in the project's files.

## Adding, as plain as drawing

Status: built (December 2026).

Scott found adding less obvious than drawing, though people do it at least as
often. Two fixes were mocked on the real bowl: filling Add a movie in its own
colour, or an "Add a movie…" search field under the bowl. He chose the filled
button, because it keeps the pair even and changes least; the field could read
as searching the bowl. Tapping the bowl to add was turned down: the bowl is
what you draw from.

With it, the bowl now shows what adding does. Each movie added to this bowl
falls in as a paper slip with its title, and the bowl takes it with a small
dip (`useSlipDrops`, `BowlIllustration`). It plays once the add sheet closes,
since the sheet covers the bowl and stays open between adds, one slip after
another in the order they were added, the last three at most. Only additions
made while the page is up drop, and none plays under reduced motion.

Mockups: `/mnt/project-files/add-obvious/mockup/`.

## A bowl with nothing in it

Status: built (January 2027).

A new bowl used to open on an amber "Nothing to draw", a Draw button that could
not work, three marks counting nothing and two empty lists. Now it shows the
bowl and the two things that start one: **Add your first movie**, and **Invite
people** for its owner, which opens the people sheet. Everything else arrives
with the first movie, and the page is then the usual one. A bowl whose movies
have all been drawn keeps the whole page, as does one whose read failed.

Draw and Add are still equals wherever both can be used; here only one can.
Mockups: `/mnt/project-files/help-simplify/mockup/`.
