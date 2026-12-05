import { getSupabaseAdmin } from "./supabaseAdmin.js";
import { tmdbFetch } from "./tmdb.js";
import { normalizeTmdbWatchProviders } from "../../src/utils/tmdbWatchProviders.js";
import { matchDepartureServices } from "../../src/utils/titleDepartures.js";
import { fetchTitleDepartures } from "./titleDepartures.js";

function requestBudget() {
  // Each Supabase project has its own counter, even when deployments share a key.
  const ceiling = process.env.VERCEL_ENV === "production" ? 900 : 100;
  const value = process.env.MOVIE_OF_THE_NIGHT_REQUEST_BUDGET;
  if (value === undefined) return ceiling;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 && parsed <= 900
    ? Math.min(parsed, ceiling)
    : 0;
}

function logFailure(stage, error) {
  // Never log upstream messages, URLs, credentials, or request/profile contents.
  const code = /^(?:[0-9A-Z]{5}|PGRST\d{3})$/.test(error?.code) ? error.code : undefined;
  const status =
    Number.isInteger(error?.statusCode) && error.statusCode >= 100 && error.statusCode <= 599
      ? error.statusCode
      : undefined;
  console.error("[api/title-departures/lookup] Lookup failed", { stage, code, status });
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const id = req.body?.id;
  const tmdbId = Number(id);
  const bowlId = req.body?.bowlId ?? null;
  if (!["number", "string"].includes(typeof id) || !Number.isSafeInteger(tmdbId) || tmdbId <= 0) {
    return res.status(400).json({ error: "Invalid movie" });
  }
  if (
    bowlId !== null &&
    (typeof bowlId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bowlId))
  ) {
    return res.status(400).json({ error: "Invalid bowl" });
  }
  const token = String(req.headers?.authorization || "").match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return res.status(401).json({ error: "Unauthorized" });
  const empty = () => res.status(200).json({ departures: [], links: [] });
  // Only the viewer's own services: a link to one they do not have is no use
  // to the watch button, and says what else carries the title.
  const ownLinks = (links, services) => {
    const list = Array.isArray(links) ? links : [];
    const matches = matchDepartureServices(list.map((link) => link?.service), services);
    return list.filter((link) => matches.includes(link?.service));
  };
  try {
    const admin = getSupabaseAdmin();
    const { data: auth, error: authError } = await admin.auth.getUser(token);
    if (authError || !auth?.user?.id) return res.status(401).json({ error: "Unauthorized" });
    if (!process.env.MOVIE_OF_THE_NIGHT_API_KEY?.trim()) return empty();
    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("streaming_services")
      .eq("id", auth.user.id)
      .single();
    if (profileError) {
      logFailure("profile_read", profileError);
      return empty();
    }
    const services = profile?.streaming_services;
    if (!Array.isArray(services) || matchDepartureServices(services, services).length === 0)
      return empty();

    const { data: cached, error: cacheError } = await admin
      .from("title_departures")
      .select("departures, links, valid_until")
      .eq("tmdb_id", tmdbId)
      .eq("region", "US")
      .maybeSingle();
    if (cacheError) {
      logFailure("cache_read", cacheError);
      return empty();
    }
    // A fresh cache answers on its own. Its notices name only services that
    // carry the title, so the viewer's saved services are all it needs; asking
    // TMDB again would spend the shared key to learn nothing new.
    if (Date.parse(cached?.valid_until) > Date.now()) {
      const cachedDepartures = Array.isArray(cached.departures) ? cached.departures : [];
      const matches = matchDepartureServices(
        cachedDepartures.map((departure) => departure?.service),
        services,
      );
      return res.status(200).json({
        departures: cachedDepartures.filter((departure) => matches.includes(departure?.service)),
        links: ownLinks(cached.links, services),
        validUntil: cached.valid_until,
      });
    }
    // Search and unsaved details only read fresh data. They cannot reserve quota
    // or make fallback TMDB requests just to discover a departure cache miss.
    if (!bowlId) return empty();

    // Membership and the active bowl title are settled before anything is spent,
    // TMDB included; the reservation below checks them again under its lock.
    const { data: allowed, error: accessError } = await admin.rpc("can_fetch_title_departure", {
      p_tmdb_id: tmdbId,
      p_bowl_id: bowlId,
      p_user_id: auth.user.id,
    });
    if (accessError) {
      logFailure("access_check", accessError);
      return empty();
    }
    if (allowed !== true) return empty();

    const { data: metadata, error: metadataError } = await admin
      .from("tmdb_filter_metadata")
      .select("providers, fetched_at")
      .eq("tmdb_id", tmdbId)
      .eq("region", "US")
      .maybeSingle();
    if (metadataError) {
      logFailure("metadata_read", metadataError);
      return empty();
    }
    let providers = metadata?.providers;
    if (!metadata?.fetched_at || Date.parse(metadata.fetched_at) < Date.now() - 86400000) {
      try {
        const data = await tmdbFetch(`/movie/${tmdbId}/watch/providers`, {
          signal: AbortSignal.timeout(5000),
        });
        providers = normalizeTmdbWatchProviders(data).providers;
      } catch (error) {
        logFailure("availability_fetch", error);
        return empty();
      }
    }
    const matches = matchDepartureServices(providers || [], services);
    if (matches.length === 0) return empty();

    // The final check: SQL verifies membership and the active bowl title again,
    // atomically with reserving quota, before the vendor is called.
    const { data: claim, error } = await admin.rpc("begin_title_departure_fetch", {
      p_tmdb_id: tmdbId,
      p_bowl_id: bowlId,
      p_user_id: auth.user.id,
      p_budget: requestBudget(),
    });
    if (error || !claim) {
      if (error?.code !== "42501") logFailure("reservation", error);
      return empty();
    }
    let departures = claim.departures || [];
    let links = claim.links || [];
    let validUntil = claim.valid_until || null;
    if (claim.should_fetch) {
      let stage = "vendor_fetch";
      try {
        ({ departures, links } = await fetchTitleDepartures(tmdbId));
        stage = "cache_write";
        const { data: completed, error: writeError } = await admin.rpc(
          "complete_title_departure_fetch",
          {
            p_tmdb_id: tmdbId,
            p_token: claim.token,
            p_departures: departures,
            p_links: links,
          },
        );
        if (writeError || !completed) throw writeError || new Error("Departure cache unavailable");
        validUntil = completed;
      } catch (error) {
        logFailure(stage, error);
        const { error: backoffError } = await admin.rpc("fail_title_departure_fetch", {
          p_tmdb_id: tmdbId,
          p_token: claim.token,
        });
        if (backoffError) logFailure("backoff_write", backoffError);
        return empty();
      }
    }
    return res.status(200).json({
      departures: departures.filter((departure) => matches.includes(departure.service)),
      links: ownLinks(links, services),
      validUntil,
    });
  } catch (error) {
    logFailure("unexpected", error);
    return empty();
  }
}
