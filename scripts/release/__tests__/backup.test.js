import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BACKUPS_KEPT, LIST_TABLES_SQL, SKIPPED_TABLES, takeBackup } from "../backup.mjs";

const TABLES = [
  { schema: "auth", name: "users", columns: ["id", "email"] },
  { schema: "public", name: "bowls", columns: ["id", "name"] },
  { schema: "public", name: "profiles", columns: ["id"] },
];
const ROWS = [
  { table: "auth.users", count: 1, rows: '[{"id": 1, "email": "a@example.com"}]' },
  { table: "public.bowls", count: 1, rows: '[{"id": 9007199254740993, "name": "Robin\'s bowl"}]' },
  { table: "public.profiles", count: 1, rows: '[{"id": 1}]' },
];
const DAY = 24 * 60 * 60 * 1000;
const START = Date.parse("2026-12-23T18:00:00Z");

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "backup-test-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const take = ({ rows = ROWS, now = START, projectRef = "prod" } = {}) =>
  takeBackup({ query: (sql) => (sql === LIST_TABLES_SQL ? TABLES : rows), dir, projectRef, now });

describe("takeBackup", () => {
  it("writes every row as SQL only its owner can read", () => {
    const { path, rows } = take();
    const sql = gunzipSync(readFileSync(path)).toString();
    expect(rows).toBe(3);
    expect(path).toBe(join(dir, "movie-bowl-prod-2026-12-23T180000Z.sql.gz"));
    expect(sql).toContain('insert into "public"."bowls" ("id", "name")');
    // Quotes escaped, and a number JavaScript cannot hold left as it came.
    expect(sql).toContain('[{"id": 9007199254740993, "name": "Robin\'\'s bowl"}]');
    expect(statSync(path).mode & 0o777).toBe(0o600);
  });

  it("keeps the newest ten of this project and touches nothing else", () => {
    writeFileSync(join(dir, "movie-bowl-prod-notes.txt"), "mine");
    take({ projectRef: "rehearsal", now: START - DAY });
    for (let week = 0; week < BACKUPS_KEPT + 2; week += 1) take({ now: START + week * 7 * DAY });
    const files = readdirSync(dir);
    const prod = files.filter((name) => /^movie-bowl-prod-\d/.test(name)).sort();
    expect(prod).toHaveLength(BACKUPS_KEPT);
    expect(prod[0]).toContain("2027-01-06");
    expect(files).toContain("movie-bowl-prod-notes.txt");
    expect(files.filter((name) => name.includes("rehearsal"))).toHaveLength(1);
  });

  it.each([
    ["comes back empty", ROWS.map((row) => (row.table === "auth.users" ? { ...row, count: 0, rows: "[]" } : row))],
    ["is missing", ROWS.slice(1)],
  ])("refuses a copy where accounts %s, leaving older ones alone", (_, rows) => {
    take();
    expect(() => take({ rows, now: START + DAY })).toThrow("auth.users");
    expect(readdirSync(dir)).toEqual(["movie-bowl-prod-2026-12-23T180000Z.sql.gz"]);
  });

  it("leaves out only the vendor caches and sign-in codes", () => {
    for (const table of SKIPPED_TABLES) expect(LIST_TABLES_SQL).toContain(`'${table}'`);
    expect(SKIPPED_TABLES).not.toContain("tmdb_filter_metadata");
  });
});
