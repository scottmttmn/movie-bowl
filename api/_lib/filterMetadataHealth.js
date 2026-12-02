import { timingSafeEqual } from "node:crypto";
import { getSupabaseAdmin } from "./supabaseAdmin.js";

// The nightly filter-metadata refresh's health, as counts, for the daily
// check in the private movie-bowl-issues repository (scripts/api-checks/).
// That check holds only FILTER_METADATA_HEALTH_SECRET, never a database
// credential: the service role stays here, and what leaves is what
// get_tmdb_filter_metadata_health returns -- the latest run and how many
// titles or copies are out of line, with no ids, titles or people in it.

function secretMatches(given, expected) {
  const a = Buffer.from(String(given));
  const b = Buffer.from(String(expected));
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async function handler(req, res, { admin: injectedAdmin, env = process.env } = {}) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "GET") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  // Off unless configured, so a preview or a fresh checkout answers nothing.
  const secret = env.FILTER_METADATA_HEALTH_SECRET?.trim();
  if (!secret) {
    res.status(503).json({ error: "Not configured" });
    return;
  }
  const token = String(req.headers?.authorization || "").match(/^Bearer\s+(\S+)$/i)?.[1] || "";
  if (!secretMatches(token, secret)) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  try {
    const admin = injectedAdmin || getSupabaseAdmin();
    const { data, error } = await admin.rpc("get_tmdb_filter_metadata_health");
    if (error) throw Object.assign(new Error("health read failed"), { code: error.code });
    res.status(200).json(data);
  } catch (error) {
    console.error("[api/health/filter-metadata] Could not read the refresh health", error?.code || "");
    res.status(500).json({ error: "Health is unavailable" });
  }
}
