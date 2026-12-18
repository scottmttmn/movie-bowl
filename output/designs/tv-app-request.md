# Asking for the TV app

Status: built (December 2026).

The Google TV app (`tv-android/`) is a Google Play internal test: Play offers
it only to Google accounts on the tester list, and an account joins by opening
the test's opt-in link. Until December 2026 that list held only Scott. Once the
pairing rate limits were verified in production (MB-009), he chose to let
people ask for it, a household at a time, rather than switch to a closed test
with one public opt-in link.

## What it is

- **On your TV**, the fourth tile in the header menu (a violet television),
  opens a sheet with a television showing the bowl.
- Two choices under it, a toggle: **Google TV** (Android TV, Shield) and
  **Other TVs** (Fire TV and the rest).
- Google TV shows one field, the **Google account on your TV**, filled in with
  the sign-in because it is usually the same, and **Request the app**. Sent,
  it says the install link comes to that address.
- Other TVs shows `moviebowl.app/tv` (the host the page is on, so staging
  says staging) for the TV's browser and a scan glyph: the page there shows a
  QR code to sign in with. There is nothing to request. Roku is not named
  because it has no browser.
- No sample sign-in code anywhere. An early mockup showed one and Scott
  pointed out people would take it for their own.

## How a request travels

`requestTvApp` (`src/lib/feedback.js`) posts to `/api/feedback` with
`kind: "tv_request"` and the address. The handler checks the address looks
like one, saves it through `record_feedback_report` as a report reading
`TV app request: <address>` (same table, same ten-an-hour limit, so no
migration and no new function slot), and mails Scott a "Movie Bowl TV app
request" with both the TV's Google account and the sign-in as reply-to.

Scott adds the account to the internal test's tester list in the Play Console
and replies with the opt-in link. The opt-in has to be opened while signed in
to that Google account; then Play offers the app on the television.

## Limits

- Internal testing allows 100 testers. If requests outgrow answering by hand,
  a closed test gives one opt-in link instead, at the cost of Play's review
  and its 12-testers-for-14-days rule before production.
- The app never learns whether someone was added, so the sheet makes no
  claim beyond "Requested".
