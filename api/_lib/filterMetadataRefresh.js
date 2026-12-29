import { fetchTmdbFilterMetadata } from "./tmdbFilterMetadata.js";
import { recordServiceUsage } from "./usageCounters.js";
import { applyTitleSnapshot } from "./titleSnapshotRefresh.js";

export const FILTER_METADATA_REGION = "US";
export const FILTER_METADATA_STALE_MS = 24 * 60 * 60 * 1000;
// Refresh before expiry so yesterday's fetch completion time and daily cron
// scheduling variation don't defer a title until the following day.
export const FILTER_METADATA_DAILY_REFRESH_AGE_MS = 22 * 60 * 60 * 1000;
export const FILTER_METADATA_REFRESH_CONCURRENCY = 6;
export const FILTER_METADATA_REFRESH_BATCH_SIZE = 12;
export const FILTER_METADATA_DAILY_MAX_TITLES = 500;
export const FILTER_METADATA_DAILY_BUDGET_MS = 45 * 1000;
// Someone is waiting on this one, so it stops well short of the nightly run.
export const FILTER_METADATA_BOWL_BUDGET_MS = 20 * 1000;

function toIsoString(value) {
  if (value instanceof Date) return value.toISOString();
  return new Date(value).toISOString();
}

function getClaimParams({
  limit,
  region = FILTER_METADATA_REGION,
  staleBefore,
  tmdbId = null,
  bowlId = null,
  userId = null,
}) {
  return {
    p_limit: limit,
    p_region: region,
    p_stale_before: staleBefore,
    p_tmdb_id: tmdbId,
    p_bowl_id: bowlId,
    p_user_id: userId,
  };
}

export async function claimFilterMetadataRefreshes(supabaseAdmin, options) {
  const { data, error } = await supabaseAdmin.rpc(
    "claim_tmdb_filter_metadata_refreshes",
    getClaimParams(options)
  );
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function recordFilterMetadataRefreshRun(
  supabaseAdmin,
  {
    status,
    startedAt,
    completedAt,
    stats = {},
    error = null,
    region = FILTER_METADATA_REGION,
  }
) {
  const { data, error: recordError } = await supabaseAdmin.rpc(
    "record_tmdb_filter_metadata_refresh_run",
    {
      p_region: region,
      p_status: status,
      p_started_at: toIsoString(startedAt),
      p_completed_at: toIsoString(completedAt),
      p_claimed: Number(stats.claimed) || 0,
      p_succeeded: Number(stats.succeeded) || 0,
      p_failed: Number(stats.failed) || 0,
      p_exhausted: status === "completed" ? Boolean(stats.exhausted) : null,
      p_elapsed_ms: Math.max(0, Number(stats.elapsedMs) || 0),
      p_error: error ? String(error.message || error) : null,
    }
  );
  if (recordError) throw recordError;

  const report = Array.isArray(data) ? data[0] : null;
  return {
    runId: report?.run_id || null,
    remainingStale: Number(report?.remaining_stale) || 0,
  };
}

async function recordRefreshFailure(supabaseAdmin, claim, error) {
  const { error: recordError } = await supabaseAdmin.rpc(
    "fail_tmdb_filter_metadata_refresh",
    {
      p_tmdb_id: claim.tmdb_id,
      p_region: claim.region,
      p_refresh_token: claim.refresh_token,
      p_error: String(error?.message || "Unknown refresh failure"),
    }
  );
  if (recordError) {
    console.error("[filterMetadataRefresh] Failed to record refresh failure", recordError);
  }
}

export async function refreshFilterMetadataClaim(
  supabaseAdmin,
  claim,
  { fetchMetadata = fetchTmdbFilterMetadata, signal } = {}
) {
  try {
    const metadata = await fetchMetadata(claim.tmdb_id, {
      region: claim.region,
      signal,
    });
    const { data, error } = await supabaseAdmin.rpc(
      "complete_tmdb_filter_metadata_refresh",
      {
        p_tmdb_id: claim.tmdb_id,
        p_region: claim.region,
        p_refresh_token: claim.refresh_token,
        p_certification: metadata.certification,
        p_providers: metadata.providers,
        p_fetched_at: metadata.fetchedAt,
        p_provider_availability: metadata.availability || {},
        p_provider_watch_url: metadata.watchUrl || null,
      }
    );
    if (error) throw error;
    if (data !== false) {
      // The same response carries the title's details, so the slips and history
      // copies holding it are refreshed without a second TMDB request. A failure
      // here costs only that: the snapshot pass will pick the title up later.
      try {
        await applyTitleSnapshot(supabaseAdmin, claim.tmdb_id, metadata.details);
      } catch (snapshotError) {
        console.error("[filterMetadataRefresh] Failed to refresh title snapshots", {
          tmdbId: claim.tmdb_id,
          error: snapshotError,
        });
      }
    }
    return { ok: data !== false, tmdbId: claim.tmdb_id };
  } catch (error) {
    console.error("[filterMetadataRefresh] Failed to refresh TMDB metadata", {
      tmdbId: claim.tmdb_id,
      error,
    });
    await recordRefreshFailure(supabaseAdmin, claim, error);
    return { ok: false, tmdbId: claim.tmdb_id };
  }
}

async function mapWithConcurrency(items, worker, limit) {
  const results = new Array(items.length);
  let cursor = 0;
  const runners = Array.from(
    { length: Math.min(Math.max(1, limit), items.length) },
    async () => {
      while (cursor < items.length) {
        const index = cursor;
        cursor += 1;
        results[index] = await worker(items[index]);
      }
    }
  );
  await Promise.all(runners);
  return results;
}

function createRequestSignal(timeoutMs) {
  if (typeof AbortSignal?.timeout !== "function") return undefined;
  return AbortSignal.timeout(Math.max(1, timeoutMs));
}

async function refreshDueTitles(
  supabaseAdmin,
  {
    staleMs,
    scope = {},
    label,
    nowFn = Date.now,
    fetchMetadata = fetchTmdbFilterMetadata,
    maxTitles = FILTER_METADATA_DAILY_MAX_TITLES,
    budgetMs,
    batchSize = FILTER_METADATA_REFRESH_BATCH_SIZE,
    concurrency = FILTER_METADATA_REFRESH_CONCURRENCY,
  } = {}
) {
  const startedAt = nowFn();
  const deadline = startedAt + budgetMs;
  const staleBefore = new Date(startedAt - staleMs).toISOString();
  const stats = { claimed: 0, succeeded: 0, failed: 0, exhausted: false };

  try {
    while (stats.claimed < maxTitles && deadline - nowFn() > 2_000) {
      const claims = await claimFilterMetadataRefreshes(supabaseAdmin, {
        limit: Math.min(batchSize, maxTitles - stats.claimed),
        staleBefore,
        ...scope,
      });
      if (claims.length === 0) {
        stats.exhausted = true;
        break;
      }

      stats.claimed += claims.length;
      const timeoutMs = Math.min(10_000, Math.max(1_000, deadline - nowFn()));
      const results = await mapWithConcurrency(
        claims,
        (claim) => refreshFilterMetadataClaim(supabaseAdmin, claim, {
          fetchMetadata,
          signal: createRequestSignal(timeoutMs),
        }),
        concurrency
      );
      results.forEach((result) => {
        if (result.ok) stats.succeeded += 1;
        else stats.failed += 1;
      });
    }
  } finally {
    // One record for the whole run rather than one per title: the counter is a
    // meter, and 500 extra round trips inside a 60-second budget would make it a
    // cost of its own. Claims rather than successes, because a claim is the TMDB
    // request whether or not it came back. In a finally, because a batch that
    // fails to claim ends the run after earlier batches already spent requests;
    // recordServiceUsage never throws, so it cannot mask that failure.
    await recordServiceUsage("tmdb_request", stats.claimed, {
      client: supabaseAdmin,
      label,
    });
  }

  return {
    ...stats,
    elapsedMs: Math.max(0, nowFn() - startedAt),
  };
}

// Every due title in a bowl with an add or draw in the last 30 days; the claim
// RPC passes the quiet ones over.
export function runDailyFilterMetadataRefresh(supabaseAdmin, options = {}) {
  return refreshDueTitles(supabaseAdmin, {
    budgetMs: FILTER_METADATA_DAILY_BUDGET_MS,
    ...options,
    staleMs: FILTER_METADATA_DAILY_REFRESH_AGE_MS,
    label: "cron/refresh-filter-metadata",
  });
}

// A title's fetch is cut off at ten seconds, so an older lease was abandoned
// and is not worth waiting for.
const IN_FLIGHT_LEASE_MS = 30 * 1000;
const IN_FLIGHT_POLL_MS = 500;

async function hasRefreshInFlight(supabaseAdmin, bowlId, now) {
  const { data: leased, error } = await supabaseAdmin
    .from("tmdb_filter_metadata")
    .select("tmdb_id")
    .eq("region", FILTER_METADATA_REGION)
    .gt("refresh_started_at", new Date(now - IN_FLIGHT_LEASE_MS).toISOString());
  if (error) throw error;
  if (!leased?.length) return false;
  const { data: inBowl, error: bowlError } = await supabaseAdmin
    .from("bowl_active_tmdb_movies")
    .select("tmdb_id")
    .eq("bowl_id", bowlId)
    .in("tmdb_id", leased.map((row) => row.tmdb_id))
    .limit(1);
  if (bowlError) throw bowlError;
  return inBowl.length > 0;
}

// One bowl's stale titles, for the member who opened it after the nightly run
// had been skipping it. The claim RPC checks that they belong to the bowl.
//
// A phone and a television often open a bowl together. Whichever comes second
// finds titles the first already holds, so it waits for those too rather than
// sending its reader back to the old answers.
export async function refreshBowlFilterMetadata(supabaseAdmin, { bowlId, userId, ...options }) {
  const {
    nowFn = Date.now,
    budgetMs = FILTER_METADATA_BOWL_BUDGET_MS,
    sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }),
  } = options;
  const deadline = nowFn() + budgetMs;
  const stats = await refreshDueTitles(supabaseAdmin, {
    ...options,
    budgetMs,
    scope: { bowlId, userId },
    staleMs: FILTER_METADATA_STALE_MS,
    label: "warm-filter-metadata/bowl",
  });
  try {
    while (nowFn() < deadline && await hasRefreshInFlight(supabaseAdmin, bowlId, nowFn())) {
      await sleep(IN_FLIGHT_POLL_MS);
    }
  } catch (error) {
    console.error("[filterMetadataRefresh] Failed to check for a refresh in flight", error);
  }
  return stats;
}
