import { timingSafeEqual } from "node:crypto";
import { getSupabaseAdmin } from "./supabaseAdmin.js";

// A week of usage, as counts, for the weekly report in the private
// movie-bowl-issues repository. The app keeps no analytics on purpose, so this
// is the one place usage is read, and it answers numbers only: no ids, names,
// titles or emails leave. It shares FILTER_METADATA_HEALTH_SECRET with the
// filter-metadata health read, because the same workflow repository holds it
// and a second secret would guard the same kind of answer.

export const USAGE_WINDOW_DAYS = 7;
const PAGE = 1000;

function secretMatches(given, expected) {
  const a = Buffer.from(String(given));
  const b = Buffer.from(String(expected));
  return a.length === b.length && timingSafeEqual(a, b);
}

async function countSince(admin, table, column, since, match = {}) {
  let query = admin.from(table).select("id", { count: "exact", head: true });
  for (const [name, value] of Object.entries(match)) query = query.eq(name, value);
  const { count, error } = await query.gte(column, since);
  if (error) throw Object.assign(new Error(`${table} count failed`), { code: error.code });
  return count ?? 0;
}

// Bowl ids only, paged, so the distinct count stays right past PostgREST's
// row cap. A bowl that has since been deleted leaves a null on its draws.
async function bowlIdsSince(admin, table, column, since, ids) {
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin.from(table).select("bowl_id").gte(column, since)
      .not("bowl_id", "is", null).order("id").range(from, from + PAGE - 1);
    if (error) throw Object.assign(new Error(`${table} read failed`), { code: error.code });
    for (const row of data || []) ids.add(row.bowl_id);
    if (!data || data.length < PAGE) return;
  }
}

export default async function handler(req, res, { admin: injectedAdmin, env = process.env, now = new Date() } = {}) {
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

  const since = new Date(now.getTime() - USAGE_WINDOW_DAYS * 86_400_000).toISOString();
  try {
    const admin = injectedAdmin || getSupabaseAdmin();
    // Active means a slip went in or a draw came out. A slip drawn since has
    // left bowl_movies, but its draw is in bowl_draw_events, so the bowl
    // still counts. A slip added and deleted within the week leaves no trace,
    // so a bowl whose only activity was that goes uncounted: close enough for
    // a weekly trend, and the alternative is an activity log the app does
    // not otherwise need.
    const active = new Set();
    const [newAccounts, newBowls, draws, soloDraws] = await Promise.all([
      countSince(admin, "profiles", "created_at", since),
      countSince(admin, "bowls", "created_at", since),
      // "I watched it" records a watch in the same two places without a draw.
      countSince(admin, "bowl_draw_events", "drawn_at", since, { marked_watched: false }),
      // Drawing for yourself writes only the drawer's history, never a
      // bowl_draw_events row, so it is counted on its own.
      countSince(admin, "user_watch_events", "created_at", since, { source_kind: "solo_draw", marked_watched: false }),
      bowlIdsSince(admin, "bowl_movies", "added_at", since, active),
      bowlIdsSince(admin, "bowl_draw_events", "drawn_at", since, active),
    ]);
    res.status(200).json({
      since,
      until: now.toISOString(),
      new_accounts: newAccounts,
      new_bowls: newBowls,
      active_bowls: active.size,
      draws,
      solo_draws: soloDraws,
    });
  } catch (error) {
    console.error("[api/health/usage] Could not count usage", error?.code || "");
    res.status(500).json({ error: "Usage is unavailable" });
  }
}
