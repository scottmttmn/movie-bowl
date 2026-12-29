# Supabase Migrations

This directory is the source of truth for Movie Bowl database schema and RLS policy changes.

## One-time setup

1. Install the Supabase CLI.
2. Link this repo to your existing Supabase project:

```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF
```

You do not need step 2 to run the tests. `supabase/baseline/` already carries
the schema as it stood before the first migration, so the suites build their own
database from this repository; linking is only for `supabase db push`.

## Ongoing workflow

1. Create a new migration:

```bash
supabase migration new short_description
```

2. Add SQL changes (tables, constraints, indexes, RLS, policies). A new table
   also needs its grants, beside `enable row level security` — see
   [Privileges](#privileges).
3. Commit migration files to git and open a pull request.
4. Merging to `main` applies them to the staging project
   (`.github/workflows/staging-database.yml`).
5. On release day `npm run release` pushes them to the linked production project
   before it moves the `release` branch, and refuses to move it while one is
   still pending. Do not `supabase db push` to production by hand.

## Backups

Supabase's free plan keeps no backups, so `npm run release` takes one before it
touches production, and `npm run backup` takes one at any time. Each is a
compressed SQL file in `~/movie-bowl-backups` (or `MOVIE_BOWL_BACKUP_DIR`) on
the machine that ran it, and the newest ten are kept. It needs the linked
Supabase login and nothing else, Docker included.

A backup holds every row of `public` except the vendor caches and TV sign-in
codes listed in `scripts/release/backup.mjs`, plus the accounts themselves. That
is everyone's email address and watch history: never commit one, attach it to
an issue or put it in a shared folder. It also outlives an account's deletion
until ten newer ones push it out, so after a restore, delete again any account
deleted since the backup was taken.

It holds rows, not schema, which this repository already has. To restore
everything into a new Supabase project:

1. Apply `baseline/01_schema.sql` and then the migrations, the way
   `.github/workflows/staging-database.yml` builds a new staging project.
2. Load the newest file. It is one transaction, so it all lands or none does:

```bash
gunzip -c ~/movie-bowl-backups/movie-bowl-<ref>-<time>.sql.gz \
  | psql "<the new project's connection string>" -v ON_ERROR_STOP=1
```

People sign in again afterwards, because sessions are not in the file.

To get back only some rows, never load the file over a database that still has
its rows. Load it into a scratch one and copy the rows from there.
`PGTAP_KEEP=1 ./scripts/pgtap.sh` builds one and prints its name. It has only a
stand-in for Supabase's `auth` tables, so leave the accounts out:

```bash
gunzip -c ~/movie-bowl-backups/movie-bowl-<ref>-<time>.sql.gz \
  | sed '/^insert into "auth"\./,/;$/d' \
  | psql "<the scratch database>" -v ON_ERROR_STOP=1
```

## Local pgTAP verification

```bash
./scripts/pgtap.sh                            # every suite
./scripts/pgtap.sh supabase/tests/20260904120000_*.sql   # one suite
```

The script creates a scratch database on a PostgreSQL you already have, applies
`baseline/` and then every file in `migrations/` in order, runs the suites and
drops the database again — on failure too. It never touches the hosted database:
pgTAP writes rows.

You need pgTAP and `pg_prove` installed beside that server:

```bash
sudo apt-get install pgtap     # Debian/Ubuntu
brew install postgresql@16 pgtap   # macOS
```

Set `DATABASE_URL` to a superuser connection if the server is not
`postgres://postgres@localhost:5432/postgres`. The same script is what
`.github/workflows/ci.yml` runs, against a PostgreSQL that exists for the length
of the job.

A clean run passes every suite, and `npm run test:counts -- pgtap` checks that
none went missing against the commit the branch grew from.
If yours is not green, that is your change.

## The baseline

Movie Bowl's first tables were made in the Supabase dashboard, so `migrations/`
opens in March 2026 on a database that already had `profiles`, `bowls`,
`bowl_members`, `bowl_movies`, `bowl_invites` and `bowl_draw_permissions`. For a
long time the only way to get them was `supabase db dump` against the linked
project, which meant the suites could run only where a production credential
could go — not in a public repository's CI.

`baseline/` closes that gap. `00_platform.sql` is the part of a Supabase
database that is not this project's to define: the `anon`, `authenticated` and
`service_role` roles, the `auth` schema with the claim readers PostgREST sets,
and the default privileges Supabase grants in `public`. `01_schema.sql` is the
pre-migration schema itself. Baseline plus migrations is the whole schema.

It is deliberately **not** in `migrations/`, for the same reason `rollback/` is
not: `supabase db push` would try to apply it to a database that has had those
objects since before the ledger existed. Nothing in `baseline/` is ever pushed.

New schema is a migration. The baseline moves only if the pre-March-2026 schema
turns out to have been described wrongly.

### What holds the baseline honest

It was first reconstructed from the migrations, the tests and the app code, and
the suites passed against it. That turned out not to be enough: on September 29,
2026 it was checked against a dump of production and was wrong about column
nullability, which table the foreign keys reference, and the policies on
`bowls`, `bowl_members` and `bowl_draw_permissions`, none of which any suite
had noticed. It was corrected to match that dump, object for object. The two
functions it still leaves out are `handle_new_user`, whose trigger lives in the
`auth` schema the dump does not cover, and Supabase's own `rls_auto_enable`.

To check it again, have someone with the linked project run

```bash
supabase db dump --schema public -f deployed.sql
```

then build two scratch databases: one from `baseline/` and `migrations/` as
`scripts/pgtap.sh` does, and one from `baseline/00_platform.sql` followed by the
dump. Compare their catalogs — `information_schema.columns`, `pg_constraint`,
`pg_indexes`, `pg_policies`, and each function's `prosecdef` and source —
rather than the SQL text, which differs in ordering and quoting. Grants are the
exception: loading a dump on top of default privileges leaves grants the dump
never states, so compare its `GRANT` lines directly. Do this when a migration
surprises you, not routinely.

### Privileges

Supabase grants `anon`, `authenticated` and `service_role` in `public` by
default privilege, and several migrations revoke those grants by name. The
baseline sets the same default privileges, so an object created by a migration
is born with the same grants it is born with in production and a migration's
`revoke ... from public, anon, authenticated` means the same thing here.

Since October 30, 2026 those defaults no longer include reading or writing rows
of a new table or sequence: Supabase revoked select, insert, update and delete
from all three roles, in existing projects and in every rebuild (a new project,
a branch, `supabase db reset`). A table a migration creates without saying who
may use it is unreachable through the Data API, even for `service_role`, and
the error is a plain `permission denied`. So every table states its grants in
the migration that creates it, next to `enable row level security`:

```sql
alter table public.thing enable row level security;
revoke all on table public.thing from public, anon, authenticated;
grant select on table public.thing to authenticated;
grant select, insert, update, delete on table public.thing to service_role;
```

Grant what the app reaches the table with, and nothing to `anon` unless a
signed-out page reads it directly. A table that only security definer functions
touch needs no grant at all, and goes on the list of sealed tables in
`tests/table_api_grants.sql`; that suite fails for any other table with no row
grant, which is what a forgotten one looks like. `00_platform.sql` revokes the
same defaults Supabase does, so the suites see what a new project would.

The baseline and the migrations written before the change were given the grants
the old defaults had handed out, exactly: a database built from this repository
has the same table, column and function privileges as one built the old way,
and as production. Production and staging were unaffected either way, since
Supabase kept the grants of every existing table; this is for a rebuilt one.

This replaced a much more delicate arrangement. When the suites were seeded from
`pg_dump`, the dump wrote the ACL it wanted each object to *end up* with,
assuming a target starting from Postgres defaults — which a Supabase database is
not. The old script had to clear the default privileges before restoring, or the
suite reported about 70 phantom privilege failures and could never go green.
None of that applies to a database built from the repository.

## Drift rule

Avoid dashboard-only schema/policy changes. If an emergency dashboard edit happens, immediately backfill it into a migration file and commit.

## Legacy queue table note

`public.bowl_movie_queue` remains for its old rows, but nothing writes to it or promotes from it.
`20261204180000_retire_legacy_queue.sql` removed its triggers, functions and client policies and sealed
the table: row level security is on with no policy, and neither client role holds a grant. Bowl deletion,
account deletion and the TMDB snapshot refresh still tidy it.

## Private profile identity and account deletion

`20260917212637_add_private_profiles_and_account_deletion.sql` adds optional,
non-unique `profiles.display_name` values and changes the two scoped identity
directories to return display names instead of email addresses. It also adds
the authenticated `transfer_owned_bowl` RPC and the service-role-only
`delete_account_data_for_user` cleanup RPC. The trusted API performs cleanup,
then hard-deletes the Supabase Auth user; users who still own bowls receive a
blocker list and must transfer or delete those bowls first.

Deletion removes personal and authorization data while retaining anonymized
completed bowl history. The matching pgTAP suite has 16 assertions and runs on
the scratch database with:

```bash
./scripts/pgtap.sh supabase/tests/20260917212637_add_private_profiles_and_account_deletion.sql
```

Rollback is in
`rollback/20260917212637_remove_private_profiles_and_account_deletion.sql`.
Revert the client and API first; rollback cannot restore data from an account
deletion that already completed.

## Personal default bowls

`20260831120000_add_user_bowl_defaults.sql` adds `user_bowl_defaults` and the
authenticated `get_my_bowl_context()` / `set_my_default_bowl(uuid)` RPCs.
Deploy this migration before the default-bowl/global-add client. Older clients
can continue using the unchanged `get_my_bowls_with_counts` RPC.

The first creation or membership acquisition initializes a new account's
default. Backfill and access-loss repair rank accessible bowls by persisted
undrawn count descending, trimmed case-insensitive name in the `C` collation,
then UUID. Ownership alone grants access. Valid defaults stay put; they are
not recomputed when counts change. Per-user advisory locks serialize initial
selection and explicit changes. Deletion clears the foreign key; the next
context read repairs the choice outside the delete cascade. RLS allows only
own-row reads; direct preference writes and helper calls are private.

The matching pgTAP file has 30 assertions. The separate-connection race checks
need a database that outlives the run, so keep one and point them at it:

```sh
PGTAP_KEEP=1 ./scripts/pgtap.sh
python3 scripts/test-default-bowl-concurrency.py \
  --database-url postgres://postgres@localhost:5432/movie_bowl_pgtap_NNNN
```

Rollback is in `rollback/20260831120000_remove_user_bowl_defaults.sql`: retire
dependent clients first. It discards preferences, not bowls or movie/history
data. Prefer reverting the client while keeping this additive schema.

The August 31 follow-up corrected four older suites' stale expectations about
guest attribution, private helper access, and personal-history visibility.
The current regression baseline is 18 SQL suites / 487 assertions against a
disposable copy of the current schema, and it passes clean — see
[Local pgTAP verification](#local-pgtap-verification). See the
[implementation record](../output/designs/default-bowl-and-global-add-implementation.md#implementation-record--august-31-2026)
for the original failures and follow-up coverage. Do not run these fixture
scripts against the hosted database.

## Invitation write hardening

`20260902120000_harden_bowl_invitation_writes.sql` adds one live pending
invitation per normalized bowl/email pair, a private persisted batch-request
ledger, the idempotent owner-only `create_bowl_invites` RPC, and the guarded
owner-only `revoke_bowl_invite` RPC. Tokens are generated in PostgreSQL. A
same-key retry replays its recorded per-address outcomes and redacts invitation
IDs and tokens that are no longer live instead of recreating them.

The linked production schema was audited on September 2, 2026 before the
migration was written: eight total invitation rows, zero pending rows, and zero
duplicate pending groups. The migration checks again and stops with a clear
error if duplicate pending rows appear before deployment; resolve those rows
deliberately rather than editing the migration to discard one.

The same release moves the current create-bowl and Bowl Settings owner paths to
the RPCs, removes owner direct INSERT/DELETE policies, and removes the obsolete
invitee UPDATE path. Invitee SELECT/DELETE remains for received-invitation
decline and the cleanup after leaving a bowl. Deploy the migration immediately
before the matching web client: the new client requires the RPCs, while older
clients can no longer create or revoke invitations after the policy cutover.

The matching pgTAP file has 63 assertions; the full database regression is 17
suites / 467 assertions. Rollback is
`rollback/20260902120000_restore_direct_bowl_invitation_writes.sql`; revert the
client first. Rollback drops persisted request history, so retrying an old
request UUID afterward no longer has an idempotency record.

## TV pairing rate limits

`20260905120000_rate_limit_tv_pairing.sql` adds a server-only fixed-window
counter and a narrow service-role RPC. Pairing starts consume a client-address
bucket; approvals consume both a client-address bucket and an authenticated-user
bucket. The server stores only HMAC-SHA256 pseudonyms derived with
`TV_PAIRING_RATE_LIMIT_SECRET`, never raw addresses or user IDs. Old counters are
removed opportunistically.

Apply the migration and add the server-only secret before deploying the matching
API code; the endpoints deliberately fail closed if either dependency is absent.
The matching pgTAP file has 15 assertions. Rollback is
`rollback/20260905120000_remove_tv_pairing_rate_limits.sql`; revert the API code
before dropping its RPC.

## Active movie uniqueness note

`20260723200000_prevent_duplicate_active_movies.sql` prevents new duplicate
positive TMDB IDs among a bowl's undrawn movies. Its private registry preserves
pre-existing duplicate rows while blocking additional copies. Custom entries
and watched movies are not included in the uniqueness rule.

## Filter metadata cache note

`20260828120000_add_tmdb_filter_metadata_cache.sql` adds a private, global cache
of normalized US certifications and streaming providers for active TMDB movies.
The active-movie registry seeds missing cache rows automatically. Authenticated
bowl members can read only their bowl's cache snapshot through
`get_bowl_filter_metadata`; refresh claims and writes are restricted to the
server service role. The Vercel daily worker keeps successful snapshots for use
when a later TMDB refresh fails, prunes titles no longer active in any bowl, and
expires TMDB-derived values before the six-month caching limit.

`20260829010000_add_filter_metadata_refresh_run_history.sql` adds private daily
run reporting in `tmdb_filter_metadata_refresh_runs`. Each cron invocation
records attempted, successful, and failed title counts, duration, completion
status, and the remaining stale backlog. Only the service role can read or
record reports. Recording a run prunes history older than 90 days.

`20261229230000_skip_quiet_bowls_in_nightly_refresh.sql` limits the nightly run
to titles in a bowl with an add or a draw in the last 30 days
(`get_nightly_filter_metadata_titles`), plus any never fetched or older than
150 days. The run report and the health read count stale titles from the same
list, as it stood when the run started. A quiet bowl's titles are refreshed when
a member opens it or draws from it: a cached row over 26 hours old makes the
client call `/api/tmdb/movie/warm-filter-metadata` with only a bowl id, which
claims that bowl's stale titles after checking membership.

`20260917022736_add_tmdb_provider_availability.sql` extends the cache with
structured US availability groups (`subscription`, `free`, `ads`, `rent`, and
`buy`) plus TMDB's regional watch URL. The existing flat provider list remains
the eligibility list used by bowl filters, so subscription, free, and
ad-supported services can match while rent and purchase options stay
informational. Existing cache rows remain compatible and gain the new fields on
their next refresh.

Rollback is available via:

- `supabase/rollback/20260828120000_remove_tmdb_filter_metadata_cache.sql`
- `supabase/rollback/20260829010000_remove_filter_metadata_refresh_run_history.sql`
- `supabase/rollback/20260917022736_remove_tmdb_provider_availability.sql`
- `supabase/rollback/20261229230000_skip_quiet_bowls_in_nightly_refresh.sql`

## Departure notices

`20261019182452_add_title_departure_cache.sql` adds a shared cache keyed by
TMDB movie and US region, and private daily request counters. Only the server
service role can use its RPCs or tables; RLS is enabled and client grants are
revoked. The authenticated HTTP handler answers a fresh cache entry from the
caller's saved services alone, without TMDB. On a missing or stale entry it
first asks `can_fetch_title_departure` (`20261101120000_add_title_departure_access_check.sql`)
whether the caller owns or belongs to the bowl and the title is active in it,
and only then checks TMDB availability. The reservation RPC repeats that check
under its lock, so it stays the final word before the vendor is called.
Anonymous/public add flows spend no requests.

Search and unsaved details read fresh cached notices only, without reserving
quota. Visible My Movies cards and saved-title details may refresh a missing
or stale entry when a saved service matches a supported US base catalog.
Kanopy and standalone Showtime are unsupported and cannot trigger a lookup.
Results cover all supported base subscription/free services for that movie, so different viewers
share a vendor request. The HTTP response shows only the caller's matching
services. Add-on channels, rentals, and purchases cannot produce a departure
notice. Unknown dates remain unknown; no notice does not mean no departure.

Positive results refresh on demand after 24 hours; empty results after seven
days. Newly announced departures can therefore take up to a week to appear for
a previously checked movie. Stale notices are hidden if refresh fails. An
atomic lease and quota reservation prevent duplicate requests; failures back
off an hour. Each user can trigger at most 30 vendor requests per UTC day, and
the shared cap is at most 900 in Production and 100 in nonproduction over 32
UTC dates. The optional request-budget setting can lower these ceilings. Cache
hits remain usable at the cap. Usage survives account deletion until it ages out of that window.

The existing cron prunes old rows without fetching departures or changing
refresh priority. The limit is per Supabase project: environments using the
same vendor key must share its 1,000-request allowance. Production at 900 and
one Preview Supabase project at 100 fit that allowance; additional projects
need lower budgets or separate keys. Attribution links appear with notices in
search and details. Lookup errors log sanitized stage/code/status metadata while the UI quietly omits the notice.

Apply the migration before enabling the API key. Rollback:
`supabase/rollback/20261019182452_add_title_departure_cache.sql` (revert the
handler/cleanup first). No hosted database is modified by the test suites.

The access check's migration goes before the handler that calls it; until it
is applied, that handler logs `access_check` and shows no notice for a cache
miss. Roll back the other way: revert the handler, then
`supabase/rollback/20261101120000_remove_title_departure_access_check.sql`.
The lease and quota races run against separate connections in CI:

```sh
PGTAP_KEEP=1 ./scripts/pgtap.sh supabase/tests/20261019182452_add_title_departure_cache.sql
python3 scripts/test-title-departure-lease-concurrency.py \
  --database-url postgres://postgres@localhost:5432/movie_bowl_pgtap_NNNN
```

## Provider title-link cache

`20260830120000_add_title_provider_links.sql` creates private provider-link and
monthly request-count tables. Only the service role can call begin, complete,
fail, and prune RPCs. Begin verifies the signed-in user's bowl/title access
before reading cached data or atomically reserving budget. Drawn slips remain
eligible; custom IDs and non-US regions are rejected. Empty successes are
cached and failures back off.

The existing daily filter-metadata cron also deletes vendor rows at 29 days,
including when lookups are disabled, to keep within Watchmode's free-plan
30-day retention limit. Lookup-time expiration independently refuses old data.
This cleanup does not refresh links or spend vendor quota. Monitor cron errors.

Apply the migration before deploying the new server code. Rollback is
`supabase/rollback/20260830120000_remove_title_provider_links.sql`; revert the
server cleanup call before dropping its RPC. Account cancellation also requires
deleting stored vendor rows, as documented in the root README.

## Pinned movie note

`20260829170000_add_pinned_bowl_movies.sql` lets an authenticated contributor
pin one owned undrawn slip per bowl. A partial unique index enforces one pin,
the narrow security-definer RPC moves it atomically, and both ordinary and
rotation draws clear the selected pin. Rotation considers the pin only after
choosing the contributor, so turn order is unchanged.

Rollback is available via
`supabase/rollback/20260829170000_remove_pinned_bowl_movies.sql` and discards all
saved pins.

## Public add links note

Public add links are introduced by:

- `20260406120000_add_public_bowl_add_links.sql`
- `20260406130000_add_public_add_link_names.sql`
- `20260406140000_replace_add_link_revocation_with_deletion.sql`

Current behavior:

- public add links support per-link default contributor labels
- per-movie public-link attribution is stored on `public.bowl_movies.added_by_name`
- public-link movies have `added_by IS NULL`; the guest is not the link creator
- links are deleted rather than revoked
- a link is auto-deleted immediately when its final allowed add is consumed

Rollback is available via:

- `supabase/rollback/20260407120000_revert_public_bowl_add_links.sql`

Important caveat for rollback:

- the rollback sets `public.bowl_movies.added_by` back to `NOT NULL`
- that only works if there are no link-created movie rows with `added_by IS NULL`
- if public add-link movies already exist, delete or backfill those rows before applying the rollback migration
- if you need to use the rollback migration, move it back into `supabase/migrations` with a fresh later timestamp before running `supabase db push`
