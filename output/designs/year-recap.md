# Year recap

**Status: held back.** The recap (#371) is built but not mounted on the bowl
page, so it does not ship while its redesign is decided.

What exists: `src/utils/yearRecap.js` builds a bowl's year from its active
draws (December, or the year just ended through January, in local time), and
`src/components/YearRecap.jsx` shows it as a banner above Watched that opens
four story slides and a saved PNG ticket (`RecapTicket.jsx`). Its tests still
run.

Under consideration instead of the slides, each one screen that doubles as the
saved image:

- **Year wall:** every drawn poster under its month, with the year's count
  and hours.
- **Awards:** loved most, split the room, waited longest in the bowl, out
  first, longest night, oldest.
- **Everyone's picks:** per person, how many of their slips were drawn and
  how the others rated them.

Ratings began in November 2026, so the last two have little to work with for
2026. Bringing any version back is the one `YearRecap` mount in
`BowlDashboard.jsx`.
