# Stability Guide

Practical guardrails for keeping Movie Bowl reliable as features evolve.

## What "Stable" Means Here

- Core user flows keep working after feature changes.
- Code and Supabase schema/RLS stay in sync.
- Shared UI and state layers stay predictable.
- Deployments have the required env vars and migrations applied.

## High-Risk Areas

Pay extra attention when changing:

- `src/hooks/useBowl.js`
- `src/components/MovieSearch.jsx`
- `src/components/AddMovieModal.jsx`
- `src/screens/BowlSettings.jsx`
- `supabase/migrations/*`

These areas combine permissions, shared behavior, or database-backed logic and are the most likely places for regressions.

## Core Flows To Protect

Before merging meaningful product changes, make sure these flows still work:

- login/auth
- create bowl
- invite accept
- add movie
- draw movie
- public add links
- watch list

## Iteration Cycle

Use this lightweight loop for product changes:

1. Define the behavior in one or two sentences, including what should not change.
2. Implement narrowly enough that the change can be reviewed and manually tested.
3. Run focused automated checks for the touched behavior, plus a production build for UI/app changes.
4. Manually QA the changed flow before committing.
5. Commit only the scoped change after automated checks and manual QA pass.

For UI changes, manual QA should usually include:

- relevant logged-in/logged-out states
- empty and populated states
- primary action behavior
- narrow/mobile-ish viewport
- obvious layout wrapping or overlap
- browser console errors

## Required Engineering Guardrails

### 1. Validate before merging

Run:

```bash
npm run test:run
npm run build
npm run test:e2e   # for any change a browser can see
```

The end-to-end suite earns its place in this list rather than a release
checklist: it went red on a clean checkout and stayed there through three
separate merges, because nothing ran it. Its failures were stale selectors
rather than defects, which is exactly why it has to run continuously — nobody
can tell those apart from a real regression once they have accumulated.

### 2. Keep Supabase changes in git

- Put schema, RLS, trigger, and function changes in `supabase/migrations/`
- Avoid dashboard-only DB edits without immediately capturing them in the repo
- Keep `supabase/README.md` current when DB behavior changes materially

### 3. Treat permissions as a first-class test surface

Whenever a feature touches ownership, membership, public access, or add-link behavior, make sure the test coverage includes the relevant boundary:

- owner vs member
- authenticated vs public
- allowed vs denied mutation
- exhausted/used-up lifecycle cases

### 4. Be careful with shared components

Shared components should gain behavior deliberately and with focused tests:

- `MovieSearch`
- `AddMovieModal`
- `TopNav`
- `useBowl`

If one of these changes, add or update tests for the new behavior rather than assuming downstream screens will cover it.

## Release Smoke Checklist

Run this on staging.moviebowl.app every Wednesday before `npm run release`,
especially when auth, the database, installs, or public links changed. A merge
reaches staging, not users, so this is where a problem is meant to be found.
`npm run release` itself backs up the database (`supabase/README.md`,
"Backups"), applies production's migrations before it ships and
waits for `/version.json` to show the new build. The automated part of this
list, the staging smoke suite, has already run on every deploy of `main` (the
Deploy checks workflow); the release script shows its result with the rest of
the commit's CI, so this list is for what it does not reach.

- log in successfully
- add a movie to a bowl
- draw a movie
- confirm watch list still loads
- confirm public add link still works
- confirm required Vercel env vars exist
- confirm `/version.json` on the deployed site returns the new build id (an open
  tab relies on it to refresh itself instead of going blank)
- confirm new Supabase migrations are applied
- with provider links enabled, draw on phone and TV: the preferred service
  stays the same when its title link arrives; on the TV, the launch button opens
  the installed provider app on that title, Back returns to the reveal, and a
  service whose app is not installed shows the "isn't installed on this TV"
  line instead of leaving the reveal
- disable provider links (or force the lookup to fail) and confirm the reveal
  remains usable with the existing service search URL and no lookup error
- confirm the daily job expires provider-link rows even while lookups are off

If browser/app-shell metadata changed, also verify:

- tab title
- favicon
- `/manifest.webmanifest`
- Android/iOS home-screen install behavior

## Preferred Defaults

- Prefer small, focused migrations over large one-off DB rewrites
- Prefer one clear implementation path per feature
- Prefer removing replaced UI/logic paths instead of letting temporary behavior accumulate
- Prefer a few strong integration tests over many shallow ones
