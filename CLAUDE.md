# CLAUDE.md

Guidance for AI assistants working in this repository.

Movie Bowl is a collaborative app for keeping a shared movie list and randomly
drawing what to watch next. Read `README.md` for the product overview and env
setup, and `STABILITY.md` for the reliability guardrails — this file covers how
the code is put together and what to do when changing it. `ONBOARDING.md` is
the first-week path for a new human contributor; keep it true when setup or the
workflow it describes changes.

## Commands

```bash
npm ci               # Node 24 LTS (.nvmrc; package.json engines)
npm run dev          # Vite dev server, frontend only — /api/* routes will 404
npm run dev:api      # full local behavior including /api/* serverless routes
npm run test:run     # run the whole Vitest suite once (the pre-merge gate)
npm run test:failures # name the tests that failed in the last test:run
npm run test:counts  # check the last run of each suite lost no test against main
npm run test         # Vitest watch mode
npm run test:coverage
npm run test:e2e     # Playwright smoke suite, part of the gate; no production credentials
npm run test:e2e:iphone  # the same suite in WebKit as an iPhone; CI runs it on every PR
npm run lint         # ESLint, flat config
node scripts/refresh-provider-logos.mjs  # regenerate src/utils/providerLogos.js
./scripts/pgtap.sh   # database tests on a scratch Postgres built from this repo
npm run eval:search  # score smart search on known answers; spends Groq quota
npm run eval:help    # score the help panel's topic choices; spends Groq quota
npm run build        # production build — run this for any UI/app change
npm run release      # ship a commit of main to production (Scott only)
npm run backup       # copy production's data to this machine (Scott only)
npm run test:staging # the staging smoke suite; needs the STAGING_* variables
npm run check:deploy -- <url> <commit>  # read-only check of a live deploy
npm run seed:staging -- <email>  # sample bowls for a staging account (staging service key)
npm run check:apis   # one real call to each outside service; needs their keys
```

The Vercel CLI is pinned as a devDependency, so run the serverless dev server
through `npm run dev:api` rather than a bare `vercel dev`. A globally installed
CLI can be old enough to reject this repo's `vercel.json` outright — `has` on a
headers rule postdates CLI 21 — and that rule is what scopes the no-cache header
to HTML documents, so it cannot simply be removed. A current CLI warns that it
ignores `has` in development and serves normally.

Before committing anything non-trivial, run `npm run test:run` and `npm run build`.
Run `npm run test:e2e` as well for any change a browser can see — UI, routing,
navigation, or copy a test might assert on. A clean checkout is expected to be
fully green, lint with zero warnings included; if something fails, it is your
change.

`npm run test:counts` is the tripwire for the one failure a green run hides: a
lost test does not turn a suite red, the number simply gets smaller. It compares
the last run of each suite with the same suite on the commit the branch grew
from (its merge base with `origin/main`, or `--base <ref>`), file by file, and
fails when a file holds fewer tests than it did there or is gone. A test renamed
inside its file is fine. Deleting tests, or moving them to another file, needs a
commit on the branch carrying a `Tests-removed: <why>` line. A run of only some
files counts the rest as gone, so check after a whole run.

The totals used to be a sentence in this file, and every change that added a
test edited it, so any two branches open at once collided on that one line and a
merge from GitHub's button quietly kept main's number. Do not bring a stated
count back: the base commit already knows its own tests.

`.github/workflows/ci.yml` runs lint, build, the Vitest suite, the Playwright
suite and the pgTAP database suites on every pull request and on `main`, each
with that check against the base. The one exception is Playwright on a pull
request that changes only Markdown, which it skips. The Playwright suite runs twice
there: in Chromium as desktop and Android, and again in WebKit as an iPhone,
because nobody working on this app owns one and every iPhone browser is WebKit
underneath. Run the iPhone pass yourself with `npm run test:e2e:iphone` after
`npx playwright install webkit`, when a change touches layout, sheets, input
or media; a WebKit-only failure is a Safari bug, not a flake. It is not a substitute for
running the gate before you commit — it answers minutes later, and the
Playwright suite is where a change you can see usually breaks — but it is what
makes a green checkout a claim rather than a habit.

The database suites were the last thing left out of it, because seeding them
meant dumping the linked Supabase project and this repository is public. That is
no longer how they run. `supabase/baseline/` states the schema as it stood
before the first migration, so baseline plus migrations is the whole schema and
a bare PostgreSQL can be built into it. Nothing in the gate reaches production.

The Playwright suite is in the gate because leaving it out did not hold. It was
red on a clean checkout for three separate pieces of shipped work — none of them
a defect, every one of them a selector still describing an interface that had
been deliberately replaced — and a suite that is red by default cannot report a
regression. It takes about two minutes and needs `npx playwright install
chromium` once.

`test:run` writes the run to `.vitest/last-run.json` and `test:e2e` writes
`.playwright/last-run.json` (both gitignored, overwritten each time);
`npm run test:failures` names what failed in the Vitest one, and
`npm run test:counts` is what reads both. Reach for that
rather than grepping the console: the suite prints a lot of expected
`console.error` from tests that deliberately exercise failure paths, so a real
failure does not stand out, and a filtered or scrolled-away run loses the one
line that names it. It also answers after the fact, which matters for a flake
that will not reproduce on the next run.

Run the suite as its own command and read the result before committing. Chaining
it into the same command as `git commit` or `git push` means the result prints
after the push has already gone out, which makes it a log line rather than a
gate.

Single test file: `npx vitest run src/utils/__tests__/drawSelection.test.js`.

## Architecture

React 19 + Vite 7 SPA, Supabase for auth and data, Vercel serverless functions
for anything that needs a secret. Tailwind for styling. No TypeScript, no state
library, no path aliases — imports are relative.

```
src/
  main.jsx           AuthProvider -> App
  App.jsx            router, route guards, invite acceptance
  screens/           one file per route, lazily imported by App.jsx
  components/        shared UI
  hooks/             stateful data layer (useBowl, useAuth, useAutosave, ...)
  lib/               external-service clients (supabase, tmdbApi, streamingProviders)
  utils/             pure logic (draw selection, filters, formatting, storage)
  tv/                self-contained TV experience: own screens, hooks, css
  index.css          design tokens + @layer components classes
api/                 Vercel serverless functions (Node, not bundled by Vite)
  _lib/              server-only helpers (supabaseAdmin, tmdb)
supabase/
  baseline/          pre-migration schema, applied before migrations/, not by push
  migrations/        source of truth for schema, RLS, functions
  tests/             pgTAP tests for security-sensitive migrations
  rollback/          staged reverts, kept out of migrations/ on purpose
tv-android/          Google TV WebView shell around /tv (Java, Gradle); now in
                     an owner-only Google Play internal test. Has its own README
android-mobile/      Disposable Android App Actions probe for the Gemini voice
                     capture Gate 0. It does not contain the product app.
output/designs/      design specs and roadmaps for shipped + planned features
```

Vercel Hobby allows 12 functions per deployment, and this app uses all 12.
`vercel.json` rewrites account deletion, provider-link lookups,
filter-metadata warmups, departure lookups, feedback, the filter-metadata health read, the weekly usage counts, the
assistant connector (`/api/mcp`), its two
`/.well-known/oauth-protected-resource` documents and a recommendation link's
first answer (`/r/:token`) to
`api/movie-cache.js`, which dispatches to their authorized handlers in `_lib/`.
Preserve all eleven public URLs when changing that shared entry point.

### Layer rules

- `utils/` is pure and dependency-free. Anything that needs `fetch` or the
  Supabase client is injected as a function argument (see `selectDrawCandidate`
  taking `fetchProviders`, `getDrawSelection` taking `fetchMovieDetails`, and
  `randomFn` for determinism). Keep it that way — it is why the draw logic is
  cheaply testable.
- `hooks/` owns Supabase reads/writes and React state. `useBowl` is the state
  engine for a bowl (load, add, draw, delete, re-add) and returns handlers plus
  `errorMessage`; screens render, they do not re-implement bowl mutations.
- `lib/` wraps external services. `lib/tmdbApi.js` only ever talks to
  `/api/tmdb/*` — the browser must never see the TMDB token.
  `lib/wikipedia.js` is the exception that proves it: a watched movie's sheet
  links its English Wikipedia article, found from the `external_ids` the TMDB
  details call already returns and one keyless Wikidata request made straight
  from the browser. It shows the link only, never article text, so there is
  no CC BY-SA attribution to carry; quoting Wikipedia would need one.
- `screens/` compose hooks and components for one route. They are large; prefer
  extending an existing screen's section over adding a parallel one.

### Staying current across deploys

A deploy replaces the hashed bundle, so a tab that is already open is running
code whose lazy chunks no longer exist -- historically a blank screen until
someone refreshed by hand. Three pieces prevent that, all reading
`utils/appVersion.js`:

- `vite.config.js` stamps each build with an id and emits it to `/version.json`,
  outside the hashed bundle. The id is `VERCEL_GIT_COMMIT_SHA`, else the
  checkout's own commit, else the clock. It never reflects the state of the
  working tree: the deploy builder's checkout is never clean by our standards,
  and tagging that as dirty made every production build unique again, which is
  the one thing the commit is there to avoid.
- `useAppUpdate` (rendered by `UpdateBanner`, mounted app-wide) compares the two
  and reloads unprompted where nothing can be interrupted -- on load, on
  returning to an app backgrounded for a minute, on a bfcache restore. While
  someone is mid-session it only offers the banner.
- `lazyScreen` in `App.jsx`, the `vite:preloadError` listener in `main.jsx`, and
  `AppErrorBoundary` recover the failure itself when it beats the check.

Every reload goes through `reloadForNewBuild`, which fires at most once a minute
via `sessionStorage` so a genuinely broken build cannot become a refresh loop --
and which is why an explicit tap on the banner calls `location.reload()` direct.
The check is production-only; the dev server has HMR and no manifest to serve.

### Staging and releases

Merging is not releasing. `main` deploys to staging.moviebowl.app, which has its
own Supabase project; production, moviebowl.app, deploys from `release`, and
only Scott moves it, once a week on Wednesday, with `npm run release`. Before
that, every merge was a release and the release smoke check happened in front of
users. A fix that cannot wait for Wednesday goes as a pull request into
`release` (carrying no migration), and `release` is then merged back into `main`.

Migrations follow the same split. `.github/workflows/staging-database.yml`
applies them to staging on every push to `main` (building a new staging project
from `supabase/baseline/01_schema.sql` first), using the one staging secret.
`scripts/release/` backs up production's data to the machine running it
(`supabase/README.md`, "Backups"; the free plan keeps none), then pushes them
to production before it moves `release`, and
refuses to move it while Supabase still reports one pending: in September a
change merged before its migration and took bowl creation down. Nothing else
writes to the production database, and no workflow holds a production
credential.

Staging takes no new sign-ups; its accounts are created in its dashboard. It
answers with `X-Robots-Tag: noindex` (`vercel.json`), and its data is test data,
so it is fine for it to be reachable without a Vercel login, which the TV needs.

`.github/workflows/deploy-checks.yml` runs when Vercel reports a deploy live.
For the head of `main` it waits for that commit's staging migrations, checks
staging serves it, and runs the staging
smoke suite (`e2e/staging/`, `playwright.staging.config.js`): the core flow,
a guest adding through a link and a rotation draw, against staging's real
database and TMDB, signed in with a password as a test account made in the
staging dashboard, clearing that account before and after. It is the one suite
that meets real systems, which is why it is not in the pull request gate. It
stays small on purpose: a flow belongs there only if a bug in it could show up
against the real services and not against the fakes, which keep the pull
request gate fast, deterministic and able to stage failures. For a production deploy it runs only `scripts/check-deploy.mjs`,
which never signs in. Both land on the commit as checks, and `npm run release`
reads them before it ships.

`npm run seed:staging` (`scripts/staging-seed/`) gives a staging account one
bowl per draw method and a second member, Robin, made as the account's own
address tagged `+member`, so person-first and rotation have two people to
choose between. It runs on a person's machine with the staging service role
key, never in a workflow. It refuses the project this checkout is linked to
and any project that accepts sign-ups, which production does and staging does
not. It adds only the bowls the account does not already have by name, and
remakes one an interrupted run left without movies.

The outside services are checked on a schedule from the private
`movie-bowl-issues` repository, which holds their keys and checks out this
one's `release` branch, so a check reads answers with the code production runs:
`npm run check:apis` (`scripts/api-checks/`) daily, making one real call each to
TMDB, Groq, Cloudflare, Resend and Watchmode (a streaming link), one read
that keeps the free staging project from pausing, and production's
filter-metadata health. On Tuesdays `--weekly` adds a
Watchmode rent link and a Movie of the Night departure read, each through the
app's own request and parser, because both fail quietly in the app, and two
that watch Hulu's move into Disney+: that TMDB still lists Hulu's movies apart
from Disney+'s, and that a Hulu link still leads to its movie. Do not treat the
two as one service; an account can have either without the other. Those probes are outside the app's budgets; `checks.mjs` says what each one costs.
And `npm run eval:search` runs on Tuesdays, the day before a release. A
failure opens an issue there. The checks run there rather than here because
this repository's logs are public.

### Routes (`src/App.jsx`)

`/` (HomeRedirect), `/quick-add`, `/bowls`, `/bowl/:bowlId`,
`/bowl/:bowlId/settings`, `/settings`, `/watch-list`, `/invites`,
`/about`, `/login`, `/accept-invite/:token`, `/join/:token`, `/add-to-bowl/:token`, `/w/:token`, `/r/:token`, `/mix/:token`,
`/oauth/consent`, `/tv/*`, and a catch-all that shows `NotFoundPage`.
`/solo-draw` only redirects to `/`: solo draw lives in the who's-here sheet now.

Everything except the catch-all, `/login`, `/about`, `/accept-invite/:token`,
`/add-to-bowl/:token`, `/w/:token` and `/r/:token` is wrapped in `RequireAuth`.
`/tv/*`, `/add-to-bowl/*`, `/w/*` and `/r/*` deliberately render without the top nav. Screens are
`React.lazy` imports — add new ones the same way.

`/` resolves the account's saved home bowl through `get_my_bowl_context`, or
opens `/bowls` when there are no accessible bowls. A failed read shows Retry.
Explicit `/bowl/:bowlId` links never change it. `useUserBowls` shares the
account context and is the only writer, through `set_my_default_bowl`. The
header + adds to the bowl on screen (a bowl's settings), and away from a bowl,
where there is none, it uses the home bowl. A bowl's own page leaves it out:
"Add a movie" sits under the bowl there, and the two were the same button
twice (`output/designs/calm-bowl-page.md`). A bowl with no movies, drawn or not, shows
only that button and the owner's "Invite people" (`isEmptyBowl`). Both use the same
`BowlAddProvider` and `bowlMovieService`; keep pending operations
above routes and retain uncertain outcomes for status checks without
reinserting.

`/quick-add` is the way in from outside the app, and only Android uses it:
`public/manifest.webmanifest` points the home-screen icon's long-press
"Add a movie" shortcut and its `share_target` there. It resolves the home bowl
the way `/` does and opens the add sheet on it, already searching whatever was
shared (`utils/sharedMovieQuery.js` strips the site name, year and link off;
anything messier is left for smart search). The share target is a GET, so it
needs no service worker and no serverless function. The sheet opens once only:
the launch is dropped from the history entry so a reload is an ordinary visit.

`/bowls` never redirects. `/` computes a destination; `/bowls` computes nothing
and always renders, which is what makes it the recovery surface every resolution
failure and confirmed access-loss state links to as `Browse bowls`. It is out of
the navigation menu but not out of the app. Because it reads the same
`useUserBowls` context whose failure sends people there, it renders its last good
rows with the error beside them rather than swapping to an error-only view.

The dashboard header names the bowl and opens `BowlPicker`, which is the one
place the home bowl moves. Opening a bowl and making it home are deliberately
separate actions: rows navigate and push, so browser Back returns to the
previous bowl, and a single `Make [bowl] home` command below them writes the
account default. The home bowl carries a non-interactive badge — never a star or
an `aria-pressed` toggle, because a home bowl cannot be unset, only moved. The
directory marks the home bowl the same way and offers no control to move it; see
`output/designs/dashboard-bowl-picker-and-home-bowl.md`.

Away from a bowl — `/settings`, `/watch-list`, `/invites` — the
top nav carries that same `BowlPicker` in place of the Movie Bowl wordmark,
through `NavBowlSwitcher`. Those pages belong to the account rather than to any
one bowl, so they have no picker of their own and the wordmark was the only way
back. The trigger names the **home** bowl, which is the one answer that does not
depend on how you arrived. A bowl route keeps the wordmark because the page
already has its own picker, `/bowls` keeps it because it is the list, and so
does a header whose account context has not answered yet — flickering between
two controls while it loads is worse than the one that always works. Nothing
there moves the home bowl: `BowlPicker` renders `Make [bowl] home` only for the
bowl being viewed, and away from a bowl there is none. With exactly one bowl the
switcher is a plain link to it, with no chevron and no picker: a list holding
only the bowl you would pick anyway is a tap for nothing. The bowl page's own
picker does not do this, because it is where a second bowl gets created.

`NavBowlSwitcher` portals the picker and the create dialog to the body, and any
overlay added to the top nav needs the same. The header carries
`backdrop-blur-xl`, and a backdrop filter makes an element the containing block
for every fixed-position descendant — so a sheet mounted inside it is laid out
against a 64px strip and hangs off the bottom of a phone, rendered and
unclickable. Only the mobile Playwright project catches that; jsdom has no
layout, so the markup and every query still pass.

## Data model

Tables the app touches: `profiles`, `bowls`, `bowl_members`, `bowl_movies`,
`bowl_invites`, `bowl_draw_permissions`, `bowl_add_links`, `bowl_draw_events`,
`user_watch_events`, `user_bowl_defaults`, `solo_draw_removed_copies`,
`title_departures`, `title_departure_usage` (the last two are server-only),
`watch_history_share_links` (sealed; its functions only), `user_movie_ratings`
(read your own; written through `set_my_movie_rating`), `user_owned_movies`
(read your own; written through `set_my_movie_owned` and
`set_my_movie_copy_place`), `bowl_mix_links` and
`bowl_mix_guests` (sealed; the one-night mix's functions only),
`bowl_join_codes` (sealed; the join code's two functions only), and
`movie_recommendations` (sealed; its two functions only). `bowl_movie_queue` is legacy: sealed, never written to, and nothing promotes from it.

The interface says **home bowl**; the database says **default**, and likewise
a **favorite** is a pin underneath. That drift is
deliberate — do not rename deployed database objects to match the UI term:

| User-facing term | Database object |
| --- | --- |
| Home bowl | the account's `user_bowl_defaults` row |
| Resolving Home | `get_my_bowl_context` → `default_bowl_id` |
| `Make [bowl] home` | `set_my_default_bowl` |
| Favorite (the ribbon on a poster) | `bowl_movies.is_pinned`, `set_own_bowl_movie_pin` |
| A slip's tag (anything bowls) | `bowl_movies.cuisine` |

The bowl-history split matters: a draw writes one immutable `bowl_draw_events`
row (bowl activity) plus one `user_watch_events` row per participant (personal
history that survives leaving or deleting the bowl). Returning a movie to the
bowl sets `returned_at` on the draw event; it never deletes the fact of the draw.

Returning is a two-hour undo, refused by `return_bowl_draw_to_bowl` after that.
Returning means the group did not watch the pick — so every permitted return
also deletes the personal history rows the draw generated. Every surface reads active
draws only; a returned draw leaves the bowl's watched list everywhere. Do not
reintroduce a returned-inclusive collection: a returned draw inserts a fresh
`bowl_movies` row with no link back to the event, so nothing can tell whether
that copy is still in the bowl, and a surface that tries ends up asserting it is.

Past the window, the bowl owner corrects the record with
`remove_bowl_draw_from_history`, which sets `removed_at` and is filtered out
beside `returned_at` everywhere a watched list is read. It hides the draw rather
than deleting it, so rotation still counts the turn, and it never touches
anyone's personal history: each participant removes their own entry. It is
offered on the web only. A television is shared by whoever holds the remote
but is usually signed in as the owner, so the database cannot tell them apart,
and the TV has no control for it.

A watched movie carries two comments, and they are not the same thing. `note`
is why it was in the bowl: written by the contributor on the slip, copied onto
the draw event and each participant's history row at the draw, and never
edited after. `user_watch_events.personal_note` is what that person thought of
it: private to them and editable on every entry kind, including manual ones,
which have no `note` at all. The bowl page leads with the reason and folds the
viewer's own comment away; Watch History does the reverse. See
`output/designs/movie-comments.md`.

Watch History can be shared through one private, revocable link per account
(`/w/:token`). The viewer gets the same calendar, read-only, without bowl
names or slip reasons. They see the owner's own comments only while the owner
has "Show my comments" on, and the database drops those comments from the
response otherwise. The link has no followers, likes, replies or viewer
counts, and none should be added: sharing is not meant to make the app
social. See `output/designs/watch-history-share-link.md`.

One watched movie can be recommended to someone by link (`RecommendSheet`, the
paper plane on its sheet; `/r/:token`, `RecommendationPage`). Anyone can look;
adding it makes it the reader's own slip in their own bowl, with the sender's
name and words as its note. It keeps the TMDB id and the note only, reports
nothing back, and never fills in the sender's private comment.
`api/_lib/recommendationPreview.js` answers the link first so a message shows
the poster, then carries a person on to the app with `?open=1`. See
`output/designs/recommend-a-movie.md`.

Watch History can also be imported, from Letterboxd, IMDb, Movie Bowl's own
export or any CSV with a title and a date, behind the header's ⋯ beside
Share and Export (`ImportHistorySheet`, `utils/watchHistoryImport.js`).
Columns are found by meaning rather than by any site's exact format, so a
renamed column still imports; a file with no title or date column asks which
one it is. Entries save as manual ones stamped with
`user_watch_events.import_batch_id` through `import_my_watch_events`, which
skips the same movie on the same day and never overwrites a rating, and
`undo_my_watch_import` takes one import back out. See
`output/designs/import-watch-history.md`.

A watched movie also carries one **rating** per person, on four thumbs (two
down, one down, one up, two up; stored -2, -1, 1, 2, and unrated is no row,
never a zero). It rates the movie, not the pick: a TMDB movie is rated once
across every viewing, a custom title on the entry it was rated on, and the
rating goes when the person's last entry of that movie does. Watch History
and a bowl's watched movies edit the same rating. In a bowl the other
members' thumbs are **rate to reveal**: `get_bowl_watched_ratings` says who
has rated a draw but returns what they picked only once the caller has rated
it too, so the reveal is enforced by the database, not the page. The shared
link carries the owner's thumbs under the same "Show my comments" switch. Who
added a drawn slip is already on the draw event, which is what later "whose
picks land" stats will read. See `output/designs/movie-ratings.md`.

RPCs used by the client — prefer these over multi-statement client writes,
because they are the atomic/permission-checked path:

`get_my_bowls_with_counts` (legacy/TV), `get_my_bowl_context`,
`set_my_default_bowl`, `get_bowl_profile_directory`,
`get_bowl_filter_metadata`,
`get_my_invite_sender_directory`, `accept_bowl_invite`,
`create_bowl_invites`, `revoke_bowl_invite`, `get_bowl_join_code`,
`join_bowl_with_code`, `draw_bowl_movie`,
`draw_bowl_movie_by_rotation`, `get_bowl_rotation_queue`, `return_bowl_draw_to_bowl`,
`leave_away_members_out_of_draw`,
`mark_own_bowl_movie_watched`, `undo_own_bowl_movie_watched`,
`remove_bowl_draw_from_history`,
`save_bowl_draw_access`, `save_bowl_draw_method`, `create_owned_bowl`,
`transfer_owned_bowl`, `delete_owned_bowl`, `set_own_bowl_movie_pin`,
`update_own_bowl_movie_note`, `remove_own_bowl_movie`, `consume_bowl_add_link`,
`create_manual_watch_event`,
`record_solo_draw`, `undo_solo_draw`,
`update_user_watch_event`, `update_own_watch_event_note`,
`delete_user_watch_event`, `get_my_watch_history_share_link`,
`save_my_watch_history_share_link`, `delete_my_watch_history_share_link`,
`get_shared_watch_history`, `import_my_watch_events`, `undo_my_watch_import`,
`set_my_movie_rating`, `get_bowl_watched_ratings`,
`set_my_movie_owned`, `set_my_movie_copy_place`, `get_bowl_mix`, `get_bowl_mix_link`, `get_bowl_mix_invite`,
`join_bowl_mix`, `leave_bowl_mix`, `settle_bowl_mix_draw`,
`get_bowl_mix_seen_movie_ids`, `create_movie_recommendation`,
`get_movie_recommendation`.

Invitations live at `/invites`, the one surface that sends, accepts, declines,
and revokes them. Bowl Settings keeps the member roster and links into the hub
with `?bowl=<id>`, which is a hint the hub honours only while the caller still
owns that bowl; My Bowls links to it rather than acting on invitations itself.
Owner-side writes go through `create_bowl_invites` and `revoke_bowl_invite`,
which own normalization, uniqueness, server-generated tokens, idempotent replay
of a batch, and the accept-versus-revoke race. The client never inserts a
`bowl_invites` row or deletes another person's; invitees still delete their own
to decline. `useSentInvitations` holds one request id across retries so a resend
after a timeout replays the batch instead of creating a second live invitation.

Someone in the room joins without an invitation: the QR button beside "Invite
people" in the people sheet shows the owner a code to `/join/:token`
(`BowlJoinCode`), good for ten minutes and one person. Scanning it, once signed
in, makes them a member, and answers any email invitation they had to that
bowl. It is the one way in that is not addressed to anyone, so keep it
owner-only, single-use and short. See `output/designs/join-code.md`.

A bowl has a `kind`, `movies` or `anything`, fixed at creation. An anything
bowl's slips (`isSlipKind`) are `bowl_movies` rows that never carry a TMDB id,
whose draws write no personal watch history
(`output/designs/anything-bowls.md`). The bowl wears an emoji
(`bowls.emoji`), and each slip a tag, stored in `cuisine`, and an optional web
`link`, which becomes the drawn slip's one button: Directions for a Maps link,
the site's name otherwise. Restaurant bowls, with Google Places search, hours
and details, were folded into anything bowls in December 2026: each became an
anything bowl wearing the plate, its cuisines its tags and every restaurant a
Maps link. Do not bring back a paid lookup for one kind of slip.
`get_my_bowl_context` reports each bowl's `kind` and `emoji`. The bowl page
provides both through `BowlKindContext`, and the cards, strips and stat line
read them there; anything outside a bowl page is a movie surface. The
television and drawing for yourself leave anything bowls out.

Custom (non-TMDB) movies carry a **negative synthetic `tmdb_id`** so that
NOT NULL deployments still accept them. Any code that hits TMDB must filter for
`Number(tmdb_id) > 0` first. They therefore carry no poster, no rating and no
trailer, and that is the intended behavior rather than a gap to close: a custom
slip is often a wish rather than a film — "something with Adam Sandler" — so
there is nothing to look up.

### Supabase changes

All schema, RLS, policy, trigger, and function changes go in
`supabase/migrations/` with a timestamped filename — never dashboard-only edits.
Commit the file: merging applies it to staging, and `npm run release` applies it
to production before the code that needs it ships. For permission-sensitive
changes, add a pgTAP test in `supabase/tests/` and a revert in
`supabase/rollback/` (rollbacks live outside `migrations/` and must be moved
back with a fresh timestamp to run). See `supabase/README.md`.

A migration that creates a table grants it in the same file. Supabase stopped
granting new `public` tables to `anon`, `authenticated` and `service_role` on
October 30, 2026, so a table without grants is unreachable through the API, the
service role included. Grant only what the app uses; a table reached only
through security definer functions is listed as sealed in
`supabase/tests/table_api_grants.sql` instead. See `supabase/README.md`.

Run database tests with `./scripts/pgtap.sh`, which creates a scratch database
on a PostgreSQL you already have, applies `supabase/baseline/` and then every
migration in order, runs the suites and drops it again. It needs pgTAP and
`pg_prove` beside that server (`apt-get install pgtap`, or `brew install pgtap`)
and `DATABASE_URL` if the server is not the local default. Never against the
hosted database: pgTAP writes rows. A clean run passes every suite, and
`npm run test:counts -- pgtap` builds the base's database too, to check no suite
or assertion went missing; each suite's own `plan()` holds its count.

`supabase/baseline/` is the pre-migration schema, not a migration. Movie Bowl's
first tables were made in the dashboard, so `supabase/migrations/` opens in
March 2026 on a database that already had them; until the baseline existed the
only way to get that schema was a dump of production, which is why these suites
could not run in CI. It lives outside `migrations/` deliberately, the same way
`rollback/` does — `supabase db push` must not try to apply it to a database
that has had those objects for a year.

Two things follow. New schema is a migration and never an edit to the baseline;
the baseline moves only when the pre-March-2026 schema turns out to have been
described wrongly. It began as a reconstruction held true only by the suites,
and on September 29, 2026 a dump of production showed it wrong: other column
nullability, references to `profiles` rather than `auth.users`, and different
policies on `bowls`, `bowl_members` and `bowl_draw_permissions`. The suites had
passed against it regardless, so a suite passing is not proof the baseline is
right. It now matches that dump object for object; if a suite starts failing in
a way that implicates a table the baseline defines, still suspect the baseline
before the migration.

## The draw

This is the core of the product and the most sensitive logic in the repo.

`useBowl.handleDraw` → `getResolvedDrawPool` (`utils/drawSelection.js`) applies
rating, genre, and runtime filters in that order, then streaming priority. Each
ordinary filter has an `includeUnknown` escape hatch and a specific user-facing
message when it empties the pool. Person-first and title-first select from that
pool in the client and persist through `draw_bowl_movie`. Rotation passes the
resolved ids to `draw_bowl_movie_by_rotation`, which selects and persists in one
serialized transaction. Every path reloads the bowl afterward.

Rating is a range on a four-step ladder, G to R+ (NC-17 rides with R): a
floor and a ceiling, saved as the contiguous `selectedRatings` it covers, so a
selection with a hole in it is read as its span everywhere. Genre narrows one
of two ways, never both: `selectedGenres` keeps only those, and
`skippedGenres` (`excludedGenres` in the filter) takes out any movie carrying
one, so "no horror" drops a horror-comedy too. See
`output/designs/rating-and-genre-filters.md`.

The final pick is the bowl's **draw method**, an owner-controlled setting on
`bowls.draw_method` saved through `save_bowl_draw_method`. The methods live in
`utils/drawMethods.js` — a registry keyed by id, each owning its selection mode
and the copy every surface renders. Client-selected methods also own `pick` and
may own `buildOdds`. `normalizeDrawMethod` falls back to the default for
anything unrecognized, so a value written by a newer deploy cannot break an
older client.

The default is and stays **person-first**: bucket the candidates by contributor
(`getContributorBucketKey`), pick a bucket uniformly at random, then pick a
movie within it. Adding more titles gives someone more ways to be chosen, not a
better chance of being the one chosen -- under a flat raffle the odds follow the
count instead, which is what this exists to avoid. That is
a stated product promise for person-first bowls. `title_first` is a flat raffle
and exists only because an owner explicitly chose it — never make it the
default, and never turn person-first into it as an optimization or a side
effect.

**Rotation** is contributor-first but history-aware: among contributors in the
actual eligible pool, a never-drawn contributor goes first; otherwise the least
recently drawn contributor goes next, with random tie-breaking and a random
title within that contributor's pool. Returned draws still count. The database
locks the bowl row and owns this choice so concurrent phone/TV draws cannot
award the same turn twice. The ordinary draw RPC rejects rotation bowls to keep
older cached clients from silently applying person-first behavior.
`get_bowl_rotation_queue` reads that same ranking without drawing, so the people
sheet can list a rotation bowl in turn order, with the rotation slip on whoever
is next (on everyone still never drawn, who tie for it). It names
people, never titles, carries no dates, and is never fed back into a draw.

**Starter packs are gone** (December 2026; `output/designs/starter-packs.md`).
Their columns -- `bowl_movies.starter_pack`, `bowls.starter_pack`,
`bowl_draw_events.turn_bucket_key` and the rest -- stay until a later migration
drops them, and the draw functions still read them. Nothing writes a pack any
more, so do not build on them.

The method replaces only the last step of selection. It runs on whatever pool
survives filtering and streaming priority, and it never re-expands or reorders
those stages. The shared resolver can return raw movie rows or
`{ movie, providers }` wrappers; client methods must handle both, while a server
method accepts their ids and maps its returned id back to the same candidate.

Method copy has one source of truth. Bowl Settings reads `label`/`description`
off the registry, and `DrawMethodInfoModal` renders `steps` — the method as
ordered choices rather than a paragraph, which is what lets the pinning promise
show rather than be asserted. Do not hardcode a sentence about odds anywhere
else. Every surface indicates the method rather than naming it --
`DrawMethodMark` draws one paper slip with a music player's button on it:
shuffle for chance, repeat for rotation, and a person badge on the corner for
the two methods that pick a person before a title. It ends the stat line
under the bowl on every surface: on the bowl page it opens
`DrawMethodInfoModal`, and on the television it closes the draw readout,
static like the rest of that line. `tvLabel` is the mark's accessible name, so a method
added to the registry needs a mark there too or it renders nothing at all.
The stat line and the TV readout count with My Bowls' marks: the film strip
for the eligible pool, the people for the bowl's members, turning into the
amber reached/total ratio when filters leave someone out.

The dashboard and television draw reveals show the method working, full screen:
`DrawRevealStage` lifts the bowl out of the page, sorts the pool into one pile
per person (or one crowd, for title-first), and replays the draw -- a person,
then one of their movies; or one title plucked from everything. `handleDraw`
hands the resolved pool to `onPoolResolved` before the draw is sent, so that
arrangement plays while the request is in flight; the `drawReveal` it returns
afterwards is what lands. It is a replay, never a performance: before the result
the stage may sweep real names but never settles, it lands only on what was
drawn, and a stage the client cannot verify is left out rather than guessed.
Rotation's line-up comes from `draw_bowl_movie_by_rotation`'s own
`rotation_queue`, never from the client's history. `getDrawRevealTimeline` is
the one schedule: the stage plays it and both surfaces open the movie when it
ends. The opened slip then lands on the movie's poster
(`utils/drawnSlipLanding.js`): a copy of the stage's last frame, left behind
over a result that is already usable, so no screen waits on it. The TV uses `presentation="tv"` to scale the scene and text together from
720p, independently of its root font size. Theater previews start only after
the reveal finishes. See `output/designs/draw-method-reveals.md`.

A draw also plays on every other screen open on the bowl, through one private
Realtime channel per bowl (`useBowlLiveDraw`, `utils/liveDraw.js`): the drawing
screen broadcasts its `preview` and `drawReveal` after the draw is saved, and a
television idle on the draw screen tracks presence, which lights a TV beside
the phone's "Hold to draw". A listener plays an announcement only after
`useBowl().reload` returns a watched list holding that draw, and drops a
person stage that does not land on the slip's contributor, so the channel can
nudge but never invent. `realtime.messages` policies go through
`can_use_bowl_live_channel`: members listen, only those who may draw send.
Without Realtime every screen draws as before. See
`output/designs/phone-to-tv-draw.md`.

Drawing for yourself (once solo draw, with a page of its own) uses the same
crowd, flicker, pluck and unfold on mobile, desktop and TV, over the bowl page
or the TV's bowl screen. `useDrawForMyself` holds your own pool across bowls
and its scope; `useSoloDraw` passes the exact filtered, distinct title pool
through `onPoolResolved` and returns `drawReveal` only after saving. The pending
retry holds that pool with the original pick and request id, and drawing again
finishes it rather than drawing another. `soloDrawReveal.js` describes its
unique titles and eligible pins; `useSoloDrawReveal` owns the shared schedule,
detail preparation, and cancellation on unmount. Both screens open the result
and theater previews after it finishes.

**Finish by.** The Length filter's longest end can be read off the clock: the
who's-here sheet and the Length section of Filters offer the next half hours,
and choosing one makes the minutes left until then the longest length
(`utils/finishBy.js`, `useFinishBy`). It is one limit read two ways, never a
second filter: a dragged thumb lights the time it ends, a tapped time moves the
thumb. A chosen time is kept per device, account and bowl, shrinks as the
evening goes on and lapses when the time passes, leaving the saved Length
untouched. The TV's length button is the same thing as one button. See
`output/designs/finish-by.md`.

Streaming prioritization narrows the pool *before* the contributor bucketing:
with `prioritizeByServiceRank` it keeps only the top-ranked matching service,
otherwise all matches; either way an empty match set falls back to the full
incoming pool. `getStreamingPriorityPool` is shared by selection and the
phone/TV eligibility readouts so those surfaces reflect the same post-filter,
post-rank pool, including the fallback behavior for manual titles. Movie
ratings are cached in-module for an hour; providers for ten minutes
with in-flight dedupe (`lib/streamingProviders.js`). Both expose a
`clear*Cache()` for tests.

Bowl Settings' Streaming card (`BowlServiceChart`, `utils/bowlServiceChart.js`)
charts which paid services carry the bowl's remaining titles, read from the same
daily cache as the filters so it costs no TMDB calls. It counts titles, never
chances of being drawn, and stays off the bowl page on purpose.

**I have it.** A movie someone can watch without a service -- a disc, a copy
bought on Apple TV, a free service the data does not track -- is marked on its
sheet and is then carried by one more service of theirs, `I have it`, ranked in
their list like any other (`utils/ownedMovies.js`, `lib/ownedMovies.js`). The
mark is laid over provider data where it is read, by `fetchStreamingProviders`
and over the bowl's filter cache, and never stored in either cache. Nothing in
the draw knows it is special, which is the point. A mark can also say where the
copy is (`user_owned_movies.place`): Apple TV and Prime Video make the drawn
movie's button open it there, at the rank `I have it` holds, and a disc or an
unsaid place opens nothing. See `output/designs/i-have-it.md`.

Draw access is per bowl: `bowls.draw_access_mode` is `"all_members"` or
`"selected_members"`, with the allow-list in `bowl_draw_permissions`, saved
through `save_bowl_draw_access`.

**Who's here.** On a bowl with more than one member, for someone who may draw,
Draw is a tap that opens the people sheet with every member checked. A member
unchecked there sits the draw out: `filterPresentMovies` (`utils/whoIsHere.js`)
drops their slips before filters, streaming priority and the method run, so it
narrows the incoming pool exactly like a filter -- person-first piles, the
reveal and rotation's turn order see only the people here, and someone away
keeps their place in rotation rather than losing a turn. Only members can be
away: link guests and people who left always stay in. The
choice is kept per device, account and bowl for twelve hours (`useWhoIsHere`),
so last week's empty chair never shrinks this week's draw. That sheet is the
draw's confirmation, which is why the button is a tap; "Don't ask again" brings
back the hold and its keyboard confirm, and the people count under the bowl
opens the same sheet to undo it. With only the drawer checked on a movie bowl
the sheet draws for them instead of spending the bowl's draw: two tiles choose
between their titles in this bowl and in all their bowls (one per movie), and
"Draw for myself" records it through `record_solo_draw`, on their history only
(`useDrawForMyself`). The scope lasts the visit; it starts on this bowl, or on
all of them when this bowl holds none of theirs. Members who were away do not get the draw in their Watch History:
right after the draw the drawer's phone calls `leave_away_members_out_of_draw`,
which deletes those members' rows for that draw only (the drawer only, within
ten minutes, never the drawer's own). The draw functions themselves are
untouched, so a failed call leaves an ordinary draw with everyone's history.
The television asks too: its Draw opens `TvWhosHerePanel` in place of the
"Draw a movie?" screen, which returns only with "Don't ask again" on (kept on
that TV, scoped `tv:<bowl>`, never the phone's room) or on a one-person bowl.
The TV panel offers the same tiles and "Draw for myself" for the account it is
signed in as. See `output/designs/whos-here.md`.

**I watched it.** Your own movie's sheet can take it out of the bowl as
watched, without a draw (`WatchedItSheet`, `mark_own_bowl_movie_watched`). The
faces decide where it goes: just you, your Watch History only, stored as a
draw for yourself; anyone else lit, the bowl's watched list and each of their
histories, as a draw event. Both rows carry `marked_watched`, because nothing
was drawn: rotation ranks past such an event, so it is nobody's turn, and the
usage counts leave it out. Anything new that counts draws must do the same.
`undo_own_bowl_movie_watched` takes it back for two hours, by whoever marked
it. See `output/designs/mark-watched.md`.

**One-night mix.** Friends who are not in the bowl bring their own movies
to tonight's draw: "+ Friends" in the who's-here sheet (a face on the TV
panel) shows a code to `/mix/:token`, where the friend picks which of their
movie bowls come. `join_bowl_mix` copies only the slips they added, no notes,
one per title, into this bowl as rows marked `mix_guest_id`, so everything
that reads a bowl works on them unchanged (`useBowlMix`,
`utils/bowlMix.js`). A friend is a who's-here row with a sky bowl badge, kept
`user:<id>` like a member. They lapse 30 minutes after joining or the last
draw: `get_bowl_mix` clears them when read and the draw refuses a lapsed copy.
After a draw the phone calls `settle_bowl_mix_draw`, which gives present
friends the draw in their Watch History and, where two or more people from the
drawn slip's own bowl were here, records it in that bowl too
(`bowl_draw_events.mix_parent_event_id`); returning undoes both. See
`output/designs/one-night-mix.md`.

**Skip seen.** While a friend is checked in, and only then, the draw leaves out
what someone in the room watched in the past year, though never your own slip
for your own viewing. It is on by default, with one switch in the who's-here
sheet and the TV panel (`useSkipSeen`). `get_bowl_mix_seen_movie_ids` decides,
because Watch History is private: it returns slip ids and never who or when,
and the interface shows only how many. My Movies must not dim those slips,
which would say which. The draw asks again as it runs, and stops rather than
not skip. See `output/designs/skip-seen.md`.

## Serverless routes (`api/`)

Plain Vercel handlers: `export default async function handler(req, res)`,
405 on the wrong method, 400 on bad input, `console.error("[api/path] ...")`
then a generic 500. They run in Node and are excluded from coverage; they are
**not** part of the Vite build, so `npm run dev` alone cannot exercise them.

- `api/tmdb/*` proxies TMDB so `TMDB_READ_ACCESS_TOKEN` stays server-side.
  `api/tmdb/search`'s `describe` action is the one place a language model is
  called: it reads a described search into TMDB terms, and any title it names
  is shown only once TMDB has a movie by exactly those words
  (`output/designs/described-search.md`). It is signed-in only and off
  without `GROQ_API_KEY` or the Cloudflare pair, and "no model answered" is a
  normal result the search sheet shows, never an error.
  Its `help` action serves the header's ? panel (`HelpSheet`) through the same
  models, signed-in only. The model only chooses a topic id from
  `src/utils/helpTopics.js`, the hand-written guide that holds every answer
  and link, or none; an id it invents is none. No topic offers
  the question as feedback; no model offers to try again. A change that adds, moves, renames or removes
  something a person would ask how to do updates that guide in the same
  change -- its test fails when a topic's route or ringed element is gone,
  but it cannot see a new feature the guide never mentions. See
  `output/designs/help-panel.md`. On a bowl's own page ? first names the
  icons in place (`BowlLabels`), with the question box below: an icon there
  with no words on it carries `data-help-label`.
- `api/provider-links/lookup` verifies the bearer token and bowl/title access
  before a Watchmode lookup. It fails closed unless `PROVIDER_LINKS_ENABLED=true`
  and `WATCHMODE_API_KEY` are set — which production has and a fresh checkout does
  not, so locally the links are absent rather than broken and every surface falls
  back to the service's search page. `PROVIDER_LINKS_MONTHLY_BUDGET` is enforced
  atomically in Supabase (default 500 HTTP requests; production sets 1,200,
  which at two credits each leaves about 100 of the plan's 2,500 monthly credits
  for the scheduled API checks). Add and draw events warm the private cache; public adds do not.
  Rent and buy links are filed under the store that sells them
  (`utils/rentalStores.js`), not under a streaming service. Two buttons on
  a drawn movie use them: Rent, when none of your services carry it
  (`resolveRentTarget`, rent links only), and Watch, when your own copy is at
  that store (`resolvePreferredLaunchTarget`, buy links first). The TV
  offers only Apple TV and Prime Video (`isTvAppRentalLink`), the two stores the
  Google TV app knows how to hand off to; another needs the shell updated first.
- `api/title-departures/lookup` (through `movie-cache`) is authenticated and
  reads saved services on the server. A fresh cache entry is answered from
  those alone, without TMDB; search and unsaved details read only that. A
  miss checks bowl membership and the title through the service-only
  `can_fetch_title_departure` (any slip of the bowl, drawn ones included, or a
  solo draw's kept copy) before it asks TMDB for current availability,
  and a new Movie of the Night request also needs a supported US base service
  and the same access again inside `begin_title_departure_fetch`, which
  reserves the quota. Positive
  results last 24 hours, negative results seven days; failed lookups back off
  one hour. The rolling 32-day budget defaults to 900 in Production and 100 in
  nonproduction, with a 30/day/user limit. Nonproduction cannot exceed 100 even
  if configured higher. Counters belong to each Supabase project; projects
  sharing one key must keep their combined budgets within its allowance.
  Failures stay quiet in the UI and log only stage, database code, and HTTP
  status under `[api/title-departures/lookup]`, never raw errors or credentials.
  The same response keeps each included service's title link (`links`, the
  viewer's services only). `useDrawProviderLinks` appends them after
  Watchmode's, which is the only way a drawn movie's watch button reaches
  Kanopy: Watchmode does not track it, and Kanopy's search pages take no query.
- `api/cron/refresh-filter-metadata` maintains the private daily certification
  and provider cache. It requires `CRON_SECRET`, uses the service role, and must
  remain compatible with Vercel Hobby's once-daily schedule and 60-second cap.
  It covers up to 500 titles a night, only those in a bowl with an add or draw
  in the last 30 days. A quiet bowl is refreshed when someone opens it: a cache
  row over 26 hours old (`utils/filterMetadataAge.js`) makes `readBowlMetadata`,
  and the assistant's draw, ask `warm-filter-metadata` for the whole bowl and
  wait for it before counting or drawing.
  In the time left it keeps the TMDB details saved on `bowl_movies`,
  `bowl_draw_events`, `user_watch_events` and `solo_draw_removed_copies`
  inside TMDB's six-month cache limit, through the service-role
  `select_tmdb_title_snapshot_refreshes` and `apply_tmdb_title_snapshot`; a
  history entry's title and date are the person's and are never overwritten.
  It also deletes provider-link rows at 29 days, even with lookups disabled,
  to satisfy the free vendor plan's 30-day retention limit. This spends no
  Watchmode quota. Apply the provider-link migration before deploying this call.
- `api/health/filter-metadata` (through `movie-cache`) is that refresh's
  report card: a GET with `FILTER_METADATA_HEALTH_SECRET` as its bearer,
  answered with `get_tmdb_filter_metadata_health`'s counts -- the latest US
  run, never-fetched and stale active titles, abandoned leases, and TMDB
  copies past six months -- and nothing that names a title or a person. The
  daily API check reads it from `movie-bowl-issues` and fails on any nonzero
  count, so that workflow holds this secret and never a database credential.
  Off (503) without the secret.
- `api/health/usage` (through `movie-cache`) is the only usage reading the app
  has, since it keeps no analytics: the same bearer, answered with a week's
  counts -- new accounts, new bowls, bowls where a slip went in or a draw came
  out, bowl draws and draws for yourself -- and never an id, a name or a
  title. A weekly workflow in
  `movie-bowl-issues` posts them as a comment on its usage issue.
- `api/mcp` (through `movie-cache`) is the assistant connector: a stateless
  MCP server that lets Claude list bowls, search TMDB, add to a bowl and draw
  from one (`api/_lib/mcpDraw.js`, the bowl page's draw with the account's
  saved filters and everyone present, through the same draw RPCs, then
  announced on the bowl's live channel so a television plays it). The
  token is a Supabase OAuth 2.1 token issued through `/oauth/consent`, and the
  tools act with it through row-level security and the app's own RPCs, never
  the service role. The consent page approves only the assistants whose
  callback `ASSISTANT_CALLBACKS` lists. See
  `output/designs/assistant-connector.md`.
- `api/feedback` (through `movie-cache`) takes what the "Send feedback" sheet
  and the error screen's "Send report" send: signed-in only, saved through the
  service-role `record_feedback_report` (ten an hour per account) into
  `feedback_reports`, which no client role can read, then mailed to Scott
  through Resend with the sender as reply-to. A failed mail is logged, not
  returned, because the report is already saved. The sheet sends what it says
  it sends -- the page path, never its query, and the device -- and the TV
  shows a QR code to `/bowls?feedback=tv` instead of a keyboard.
  The menu's "On your TV" tile asks for the Google TV app through the same
  route (`kind: "tv_request"`): saved as a report, mailed to Scott with the
  TV's Google account as reply-to, and answered by hand from the Play
  Console (`output/designs/tv-app-request.md`).
- `api/add-links/*` and `api/invites/send.js` use the service-role client from
  `api/_lib/supabaseAdmin.js`. This key bypasses RLS — every route using it must
  do its own authorization, and none of it may ever reach a `VITE_` variable.

## Conventions

- Double-quoted strings and semicolons in `src/` and `api/`; two-space indent.
  Config files at the root use single quotes — match the file you are in.
- Components and screens: PascalCase file, default export. Hooks: `useThing.js`,
  default export. Utils: named exports.
- Logs are prefixed with the module: `console.error("[useBowl] Failed to …", error)`.
- Mutations that a screen must react to return a result object
  (`{ ok, code, message }` via `addResult` in `useBowl`) rather than throwing.
  User-facing copy lives in that message; screens display it verbatim.
- Optimistic UI is opt-in and marked: rows get `local_status: "syncing"` and a
  `local_temp_id`, and are excluded from draws and odds until they persist.
- Style with the shared classes in `src/index.css` (`page-container`, `panel`,
  `panel-muted`, `surface-card`, `btn` + `btn-primary`/`btn-secondary`/
  `btn-ghost`/`btn-danger`, `icon-btn`, `input-field`, `modal-overlay`,
  `modal-surface`, `section-stack`, `section-title`, `eyebrow`, `page-hero`,
  `status-success`/`status-warning`/`status-error`) and the `--color-*` tokens.
  Reach for raw Tailwind only for layout. The app is dark-only by design.
- TV screens are a separate visual system in `src/tv/tv.css` with its own
  `tv-*` classes. Focusable TV elements need `data-tv-focusable` (and
  `data-tv-autofocus` for the initial target) so `useTvSpatialNavigation` can
  find them — remote D-pad navigation is geometric, not DOM order. Direction is
  decided by edges, never centres: a wide control like the draw button would
  otherwise count anything under its right half as being to its right, and
  swallow the press. `data-tv-nav-group` holds a *row* together at its ends; it
  does not confine a vertical stack horizontally, or the panel becomes somewhere
  you can arrow into and never back out of. That trap is easiest to walk into
  on a row whose end is the only way back: the TV streaming rail's modes are
  deliberately ungrouped for exactly that reason, and a test holds it.
- Moving focus also scrolls it into view, and "nearest" alone is not enough:
  Chromium treats a row that is merely clipped as near enough and leaves it
  hanging past the edge of its scroller. On a phone the next flick fixes that;
  on a television the row you just landed on is the row you cannot read. The
  navigation hook asks for the minimum, then centres the element only when it
  is still cut off.
- `data-tv-nav-region` marks the bands a screen is built from — header, stage,
  the streaming rail beside it, the watched strip below. Moving between regions
  asks where the *regions* are, not where the control is, which is the only way
  a stage-wide button can tell the panel beside it from a card under it. Within
  a region, plain element geometry still decides. Put a region on any new
  layout band; a screen without them keeps the old behaviour, and a region that
  has not laid out yet is ignored rather than filtering everything away.
- Comments explain *why*, and are used sparingly at decision points. Follow the
  density of the file you are editing; `useAutosave.js` and `lastOpenedBowl.js`
  are good examples of the house voice.
- Browser storage is always wrapped in try/catch with a comment saying the
  feature degrades rather than breaks.
- A readout that settles late never renders its interim answers. The bowl
  dashboard and the TV's draw readout wait for every input -- movies, saved filters, access,
  the count -- and until then show what they settled on last time
  (`utils/rememberedReadouts.js`), or a placeholder of the same size. A refresh
  should move nothing unless the answer changed; a zero that only means "not
  loaded yet" is a wrong answer, not a placeholder. Remembered values are
  display only and never reach a draw.
- Nothing already on screen moves because something else arrived. Anything that
  lands late above other content keeps its place from the first paint, with a
  placeholder built from the real thing's own parts or measured against it
  (`HowWasItPlaceholder`, the `isLoading` tiles
  in `SettingsSectionNav`), and gives the place up only if there turns out to be
  nothing to show. `useUserBowls` opens on the bowl list this device last read,
  still `loading` and marked `isRemembered`; `/` never follows it, and waits for
  the live answer. `e2e/loadingStability.e2e.js` slows every read and fails if a
  section moves: add a page there when you add something that loads late.
- The keyboard moves nothing either. A sheet with a field in it carries
  `modal-overlay-type`, which on a phone hangs it from the top and ends it where
  the keyboard starts; `modal-overlay-rise` is for sheets that are tapped.
  Android shortens the page for its keyboard (`interactive-widget` in
  `index.html`), an iPhone lays it on top (`utils/keyboardSpace.js`), and a
  field that opens partway down a page goes through `focusAboveKeyboard`.
  Closing it moves nothing either: focus goes back without scrolling.
  `e2e/keyboard.e2e.js` holds it.

## Testing

Vitest + Testing Library, jsdom, setup in `src/test/setup.js`. Tests live in
`__tests__/` next to what they cover, named `Thing.test.js(x)` or
`Screen.feature.test.jsx` for focused slices of a large screen (e.g.
`BowlDashboard.drawFlow.test.jsx`, `BowlDashboard.guards.test.jsx`).

- Mock the Supabase client with `vi.hoisted()` + `vi.mock`, exposing a mutable
  `state` object the test mutates per case. Copy the pattern from
  `src/screens/__tests__/BowlDashboard.drawFlow.test.jsx`.
- For draw logic, inject `randomFn` and a fake `fetchProviders` instead of
  stubbing `Math.random` globally.
- API handler tests build a tiny fake `res` with chainable `status`/`json` (see
  `api/__tests__/addLinks.consume.test.js`).
- Permissions are a first-class test surface: whenever a change touches
  ownership, membership, public/anonymous access, or link lifecycle, cover
  owner vs member, authenticated vs public, allowed vs denied, and exhausted
  cases — in JS tests and, for DB-level rules, in `supabase/tests/`.
- Playwright smoke tests live in `e2e/*.e2e.js`. They run against the Vite app
  with external HTTP boundaries supplied by `e2e/support/fakeBackend.js`; keep
  product code on its normal Supabase and `/api/*` paths. Install the browser
  once with `npx playwright install chromium`. `npm run test:e2e` covers desktop
  and mobile layouts, retains failure artifacts under `test-results/`, and must
  not use production credentials or data.

## Working agreements

- Keep changes narrow enough to review and manually QA in one pass. The
  iteration loop and the release smoke checklist in `STABILITY.md` apply.
- Highest-risk files, per `STABILITY.md`: `src/hooks/useBowl.js`,
  `src/components/MovieSearch.jsx`, `src/components/AddMovieModal.jsx`,
  `src/screens/BowlSettings.jsx`, `supabase/migrations/*`. Shared components
  (`MovieSearch`, `AddMovieModal`, `TopNav`, `useBowl`) gain behavior only with
  matching tests — do not assume downstream screens cover it.
- Flows that must keep working: login, create bowl, accept invite, add movie,
  draw movie, public add links, watch list.
- Remove the path you replaced rather than leaving both alive. Prefer one clear
  implementation per feature and a few strong integration tests over many
  shallow ones.
- `output/designs/*.md` holds the intent behind features. Several are explicitly
  **plans, not implementations** (`guest-night.md`, phase 3 of
  `tv-theater-mode.md`, and the optional step 2 of `deterministic-draw-preview.md`, whose step 3 was decided
  against) — check
  the status line before assuming code exists.
  `bowl-draw-methods.md` is no longer one of them: all three methods are live,
  and neither is `search-revamp.md`, whose people search is built, nor
  `streaming-aware-search.md`, whose person filter is built and whose ranking
  phase was skipped.
  `solo-draw.md` is the other way round: it was built end to end, then its
  page was folded into the who's-here sheet in December 2026; its persistence
  contract still holds. `TODO.md` is the
  live backlog; update it when you land or add an item.
- Evidence-backed defects, integrity risks, and accepted tradeoffs go in the
  private `scottmttmn/movie-bowl-issues` register — never in a file here. This
  repository is public, and the schema and policies are meant to be: the
  security holds with them known, and `supabase/tests/` asserts it. A
  severity-rated list of unfixed defects in a deployed app, citing the lines
  where a check is missing, is not the same thing. If you find something that
  belongs in the register and cannot reach it, say so rather than writing it
  down here.
- Branch from the remote, not from whatever `main` this checkout last saw:
  `git fetch origin && git switch -c <branch> origin/main`. A stale base costs
  more than a rebase: a pull request GitHub cannot merge has no merge ref to
  build, so its `pull_request` workflows never run at all. That reads as a slow
  queue rather than a conflict, because a gate that never started looks exactly
  like a gate that has not finished. Zero checks on a pull request means conflicts until
  proven otherwise; `gh pr view --json mergeable` answers it in one line.
- Commit subjects are imperative and sentence-case, no prefixes or emoji
  ("Land returning users in their last opened bowl"). Bodies explain the
  reasoning when the change is not obvious.
- Never put a Claude session link in anything pushed to this repo — no
  `Claude-Session:` commit trailer, no session URL in a PR body or comment.
  This repo is public, so those links are world-readable.
