// A copy of production's data, taken by `npm run release` before it touches the
// database, and on its own by `npm run backup`. Supabase's free plan keeps no
// backups, so these are the only ones.
//
// It asks for the rows through `supabase db query` rather than `supabase db
// dump`, because dump runs inside Docker and a release should not depend on
// Docker being open. Everything comes back from one statement, so it is one
// moment of the database rather than each table a second apart.
//
// The file is SQL that puts the rows back into a database that already has the
// schema (supabase/README.md, "Backups"). It holds everyone's email address and
// watch history, so it is written outside this public repository, readable only
// by the person who ran it.
import { chmodSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

export const BACKUPS_KEPT = 10;

// Accounts, and how each one signs in. The rest of `auth` is sessions and
// one-time codes: without them people sign in again, which is all they lose.
export const AUTH_TABLES = ["users", "identities"];

// Left out: vendor answers the app fetches again, which their terms limit to
// about 30 days, and short-lived TV sign-in codes. Everything else in `public`
// is kept, so a new table is backed up without anyone remembering to add it.
export const SKIPPED_TABLES = [
  "title_provider_links",
  "title_departures",
  "tv_pairing_requests",
  "tv_pairing_rate_limits",
];

// A copy without these is a failed read, not a small database.
const NEVER_EMPTY = ["auth.users", "public.profiles", "public.bowls"];

const identifier = (name) => `"${name.replaceAll('"', '""')}"`;
const literal = (text) => `'${text.replaceAll("'", "''")}'`;

// Generated columns are left out because they cannot be written back.
export const LIST_TABLES_SQL = `
select n.nspname as schema, c.relname as name,
  json_agg(a.attname order by a.attnum) as columns
from pg_catalog.pg_class c
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
join pg_catalog.pg_attribute a on a.attrelid = c.oid
where c.relkind in ('r', 'p') and not c.relispartition
  and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
  and ((n.nspname = 'public' and c.relname not in (${SKIPPED_TABLES.map(literal).join(", ")}))
    or (n.nspname = 'auth' and c.relname in (${AUTH_TABLES.map(literal).join(", ")})))
group by n.nspname, c.relname
order by n.nspname, c.relname`;

// Rows travel as text, so no number or timestamp passes through JavaScript.
export function readRowsSql(tables) {
  return tables
    .map(({ schema, name }) => {
      const label = literal(`${schema}.${name}`);
      return `select ${label} as "table", count(*)::int as "count", coalesce(jsonb_agg(to_jsonb(r)), '[]')::text as "rows" from ${identifier(schema)}.${identifier(name)} r`;
    })
    .join("\nunion all\n");
}

export function backupSql(tables, results, { takenAt, projectRef }) {
  const byTable = new Map(results.map((result) => [result.table, result]));
  const inserts = tables.map(({ schema, name, columns }) => {
    const table = `${schema}.${name}`;
    const result = byTable.get(table);
    if (!result) throw new Error(`${table} is missing from the answer`);
    if (NEVER_EMPTY.includes(table) && !(result.count > 0)) throw new Error(`${table} came back empty`);
    const target = `${identifier(schema)}.${identifier(name)}`;
    const list = columns.map(identifier).join(", ");
    return [
      `-- ${table}: ${result.count} rows`,
      `insert into ${target} (${list}) overriding system value`,
      `select ${list} from jsonb_populate_recordset(null::${target}, ${literal(result.rows)});`,
    ].join("\n");
  });
  for (const table of NEVER_EMPTY) {
    if (!byTable.has(table)) throw new Error(`${table} is missing from the answer`);
  }
  return [
    `-- Movie Bowl data from ${projectRef}, ${takenAt}.`,
    "-- Load it into a database that has the schema and no rows: see supabase/README.md, \"Backups\".",
    "begin;",
    "set local standard_conforming_strings = on;",
    "-- Triggers and foreign keys stay quiet, so rows go back exactly as they were.",
    "set local session_replication_role = replica;",
    ...inserts,
    "commit;",
    "",
  ].join("\n\n");
}

// Resolves to what was written, or throws having left older backups alone.
export function takeBackup({ query, dir, projectRef, now }) {
  const tables = query(LIST_TABLES_SQL);
  const results = query(readRowsSql(tables));
  const takenAt = new Date(now).toISOString();
  const contents = gzipSync(backupSql(tables, results, { takenAt, projectRef }));

  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
  const prefix = `movie-bowl-${projectRef}-`;
  const path = join(dir, `${prefix}${takenAt.slice(0, 19).replaceAll(":", "")}Z.sql.gz`);
  // Written beside and renamed, so a full disk cannot leave half a backup
  // looking like a whole one.
  const partial = `${path}.partial`;
  try {
    writeFileSync(partial, contents, { mode: 0o600 });
    renameSync(partial, path);
  } catch (error) {
    rmSync(partial, { force: true });
    throw error;
  }

  // Only this project's own files, by the exact name written above.
  const stamp = /^\d{4}-\d{2}-\d{2}T\d{6}Z\.sql\.gz$/;
  const ours = readdirSync(dir)
    .filter((name) => name.startsWith(prefix) && stamp.test(name.slice(prefix.length)))
    .sort();
  for (const name of ours.slice(0, -BACKUPS_KEPT)) rmSync(join(dir, name));

  return {
    path,
    bytes: contents.length,
    rows: results.reduce((total, result) => total + result.count, 0),
    kept: Math.min(ours.length, BACKUPS_KEPT),
  };
}
