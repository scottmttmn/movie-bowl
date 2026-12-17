# Year recap

**Status: not shipping in 2026.** The recap (#371) is built but not mounted on
the bowl page. Scott decided in December 2026 that there are not enough users
yet for a year recap to be worth it, and dropped the redesign choice below; he
plans to rethink it from scratch for 2027.

What exists: `src/utils/yearRecap.js` builds a bowl's year from its active
draws (December, or the year just ended through January, in local time), and
`src/components/YearRecap.jsx` shows it as a banner above Watched that opens
four story slides and a saved PNG ticket (`RecapTicket.jsx`). Its tests still
run.

Options mocked in December 2026 (none chosen), each one screen that doubles as the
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
