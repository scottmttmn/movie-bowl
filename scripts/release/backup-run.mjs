#!/usr/bin/env node
// Takes a backup of production without releasing anything (backup.mjs says
// what is in it). `npm run release` takes the same one by itself.
//
//   npm run backup
//
// MOVIE_BOWL_BACKUP_DIR=<folder> puts it somewhere other than
// ~/movie-bowl-backups. RELEASE_DB_URL=<connection string> reads that database
// instead of the linked project, as it does for a release.
import { describeBackup } from "./release.mjs";
import { backup, linkedProjectRef } from "./supabaseCli.mjs";

const url = process.env.RELEASE_DB_URL;
const projectRef = url ? "rehearsal" : linkedProjectRef();

if (!projectRef) {
  console.error("This checkout is not linked to a Supabase project. Run `supabase link --project-ref <production ref>`.");
  process.exitCode = 1;
} else {
  try {
    console.log(describeBackup(backup(url ? ["--db-url", url] : ["--linked"], projectRef)));
  } catch (error) {
    console.error(`The backup failed: ${error.message}`);
    process.exitCode = 1;
  }
}
