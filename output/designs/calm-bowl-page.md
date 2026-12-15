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
  movie"), so neither outranks the other. Only Draw is filled; Add a movie
  is an outline (`btn-outline`).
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
