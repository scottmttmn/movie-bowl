// What run.mjs and backup-run.mjs share: which Supabase project this checkout
// is linked to, and taking its backup with the real CLI.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { takeBackup } from "./backup.mjs";

export const REPO = resolve(import.meta.dirname, "../..");
// Pinned so a release does not depend on whichever CLI happens to be installed,
// and so its JSON output stays the shape the scripts read.
export const SUPABASE = ["--yes", "supabase@2.119.0"];

export function linkedProjectRef() {
  const refFile = join(REPO, "supabase/.temp/project-ref");
  return existsSync(refFile) ? readFileSync(refFile, "utf8").trim() : null;
}

function query(database, sql) {
  const folder = mkdtempSync(join(tmpdir(), "movie-bowl-query-"));
  try {
    const file = join(folder, "query.sql");
    writeFileSync(file, sql);
    // `--agent no` because the CLI wraps its answer differently when it thinks
    // an assistant is running it. The answer is every row the app has, far past
    // Node's default 1 MB of output.
    const result = spawnSync(
      "npx",
      [...SUPABASE, "db", "query", ...database, "--agent", "no", "--output-format", "json", "--file", file],
      { cwd: REPO, encoding: "utf8", stdio: ["inherit", "pipe", "inherit"], maxBuffer: 512 * 1024 * 1024 },
    );
    if (result.error) throw result.error;
    let answer;
    try {
      answer = JSON.parse(result.stdout);
    } catch {
      throw new Error("could not read the Supabase CLI's answer");
    }
    if (result.status !== 0 || !Array.isArray(answer)) {
      throw new Error(answer?.error?.message ?? "supabase db query failed");
    }
    return answer;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

export function backup(database, projectRef) {
  return takeBackup({
    query: (sql) => query(database, sql),
    dir: process.env.MOVIE_BOWL_BACKUP_DIR || join(homedir(), "movie-bowl-backups"),
    projectRef,
    now: Date.now(),
  });
}
