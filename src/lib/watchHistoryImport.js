import { supabase } from "./supabase";
import { sendFeedback } from "./feedback";
import { findTmdbMovieByImdbId, getTmdbMovieDetails, searchTmdbMovies } from "./tmdbApi";
import {
  chunk,
  combineImportTables,
  describeImportSource,
  isWatchlistFile,
  matchImportRows,
  parseCsv,
  readImportRows,
} from "../utils/watchHistoryImport";

// A file bigger than any export a person keeps by hand or by app; a larger
// one is almost certainly the wrong file, and reading it would hang the tab.
export const MAX_IMPORT_FILE_BYTES = 20 * 1024 * 1024;

// Blob.text and Blob.arrayBuffer are missing from older Safari; FileReader
// is everywhere.
function readFile(file, as) {
  if (as === "text" && typeof file.text === "function") return file.text();
  if (as === "buffer" && typeof file.arrayBuffer === "function") return file.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    if (as === "text") reader.readAsText(file);
    else reader.readAsArrayBuffer(file);
  });
}

async function readZipTables(file) {
  // Only loaded for a zip, so the rest of the app never carries it.
  const { unzipSync, strFromU8 } = await import("fflate");
  const files = unzipSync(new Uint8Array(await readFile(file, "buffer")), {
    // Letterboxd keeps lists, likes and deleted entries in folders; the
    // history is at the top.
    filter: (entry) => /\.(csv|tsv|txt)$/i.test(entry.name) && !entry.name.includes("/"),
  });
  return Object.entries(files).map(([name, bytes]) => ({ name, ...parseCsv(strFromU8(bytes)) }));
}

/**
 * Reads a chosen file into rows. Resolves to one of:
 * `{ ok: true, source, headers, rows, skipped }`,
 * `{ ok: false, reason: "columns", headers, missing, table }` when a title or
 * date column has to be pointed out by hand, or
 * `{ ok: false, reason: "unreadable" | "watchlist" | "empty" | "too_big", headers }`.
 */
export async function readImportFile(file) {
  const name = String(file?.name || "");
  if (!file) return { ok: false, reason: "unreadable", headers: [] };
  if (file.size > MAX_IMPORT_FILE_BYTES) return { ok: false, reason: "too_big", headers: [] };
  if (isWatchlistFile(name)) return { ok: false, reason: "watchlist", headers: [] };

  try {
    const isZip = /\.zip$/i.test(name) || file.type === "application/zip" || file.type === "application/x-zip-compressed";
    if (isZip) {
      const tables = await readZipTables(file);
      const combined = combineImportTables(tables);
      if (!combined) {
        return { ok: false, reason: "unreadable", headers: tables.flatMap((table) => table.headers).slice(0, 40) };
      }
      return {
        ok: true,
        source: describeImportSource(combined.headers, name),
        headers: combined.headers,
        rows: combined.rows,
        skipped: combined.skipped,
      };
    }

    const table = parseCsv(await readFile(file, "text"));
    return readTable(table, name);
  } catch (error) {
    console.error("[watchHistoryImport] Failed to read the file", error);
    return { ok: false, reason: "unreadable", headers: [] };
  }
}

/** Reads a parsed table, with columns a person pointed out where needed. */
export function readTable(table, name = "", override = {}) {
  if (!table.headers.length || !table.records.length) return { ok: false, reason: "empty", headers: table.headers };
  const result = readImportRows(table, override);
  if (result.missing.length) {
    return { ok: false, reason: "columns", headers: table.headers, missing: result.missing, table, name };
  }
  if (!result.rows.length) return { ok: false, reason: "empty", headers: table.headers };
  return {
    ok: true,
    source: describeImportSource(table.headers, name),
    headers: table.headers,
    rows: result.rows,
    skipped: result.skipped,
  };
}

/** Matches rows to TMDB movies through the app's own TMDB routes. */
export function matchRowsToTmdb(rows, { onProgress, signal } = {}) {
  return matchImportRows(rows, {
    searchMovies: async (title) => (await searchTmdbMovies(title)).results || [],
    findImdb: findTmdbMovieByImdbId,
    getDetails: getTmdbMovieDetails,
    onProgress,
    signal,
  });
}

/**
 * A movie picked from the Check list's other choices, with the details the
 * search result lacks (length, genre names). Falls back to the result.
 */
export async function withMovieDetails(movie) {
  if (!movie?.id || movie.runtime) return movie;
  try {
    const details = await getTmdbMovieDetails(movie.id);
    return details?.id ? { ...movie, ...details } : movie;
  } catch {
    return movie;
  }
}

/**
 * Saves entries in batches under one import id. A batch the database already
 * has is skipped there, so a retry after a failure only adds what is missing.
 */
export async function saveImportedEntries(batchId, entries, { onProgress } = {}) {
  let imported = 0;
  let skipped = 0;
  let sent = 0;
  for (const batch of chunk(entries)) {
    const { data, error } = await supabase.rpc("import_my_watch_events", {
      p_batch_id: batchId,
      p_entries: batch,
    });
    if (error) {
      console.error("[watchHistoryImport] Failed to save a batch", error);
      return { ok: false, imported, skipped, message: "Could not save them all. Try again to add the rest." };
    }
    imported += Number(data?.imported) || 0;
    skipped += Number(data?.skipped) || 0;
    sent += batch.length;
    onProgress?.(sent, entries.length);
  }
  return { ok: true, imported, skipped };
}

export async function undoImport(batchId) {
  const { data, error } = await supabase.rpc("undo_my_watch_import", { p_batch_id: batchId });
  if (error) {
    console.error("[watchHistoryImport] Failed to undo an import", error);
    return { ok: false, message: "Could not undo that. Try again." };
  }
  return { ok: true, removed: Number(data) || 0 };
}

/**
 * Tells Scott a file could not be read, so a site that changed its export is
 * known about. Only the file's column names go -- never a row of it.
 */
export function reportUnreadableImport(headers = [], fileName = "") {
  const type = String(fileName).split(".").pop()?.toLowerCase() || "unknown";
  return sendFeedback({
    message: "Import could not read a watch history file.",
    errorText: `File type: ${type}\nColumns: ${headers.length ? headers.join(" | ") : "(none found)"}`,
  });
}
