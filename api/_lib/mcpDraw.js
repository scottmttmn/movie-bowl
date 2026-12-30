import { fetchTmdbFilterMetadata } from "./tmdbFilterMetadata.js";
import warmFilterMetadata from "./warmFilterMetadata.js";
import { getDrawSelection, getResolvedDrawPool } from "../../src/utils/drawSelection.js";
import { getDrawMethod, normalizeDrawMethod } from "../../src/utils/drawMethods.js";
import { getMovieAttributionLabel, isStarterPackMovie } from "../../src/utils/drawBuckets.js";
import { getDrawReveal, getDrawRevealPreview } from "../../src/utils/drawReveal.js";
import { buildLiveDraw, getBowlLiveTopic } from "../../src/utils/liveDraw.js";
import { getProfileDisplayName } from "../../src/utils/profileIdentity.js";
import { getMovieFromDrawCandidate, hydrateDrawCandidate } from "../../src/utils/selectDrawCandidate.js";
import { normalizeDefaultDrawSettings } from "../../src/utils/drawSettings.js";
import { normalizeMpaaRating } from "../../src/utils/movieRatings.js";
import { normalizeStoredProviderData } from "../../src/utils/tmdbWatchProviders.js";
import { normalizeStreamingServices } from "../../src/utils/streamingServices.js";
import { withOwnedService } from "../../src/utils/ownedMovies.js";
import { hasSkippedFilterMetadata } from "../../src/utils/filterMetadataAge.js";
import { isSlipKind } from "../../src/utils/slips.js";

// Drawing from an assistant is the bowl page's draw with nobody holding the
// phone: the same pool, filtered by the person's saved filters, narrowed by
// their services, and picked by the bowl's own method through the same RPCs.
// Only the choices a phone keeps to itself are missing -- who is away
// tonight, a finish-by time, a device's own overrides -- so everyone is here
// and the account's saved filters stand. See
// output/designs/assistant-connector.md.

const DRAW_FIELDS = "id, bowl_id, tmdb_id, title, poster_path, release_date, runtime, genres, overview, note, is_pinned, added_by, added_by_name, starter_pack, added_at, drawn_at, cuisine, link, mix_guest_id";
const NO_FILTERS = Object.freeze({
  prioritizeByServices: false, prioritizeByServiceRank: false, userStreamingServices: [],
  ratingFilter: null, genreFilter: null, runtimeFilter: null,
});

function ratingDetails(certification) {
  return {
    release_dates: { results: certification ? [{ iso_3166_1: "US", release_dates: [{ certification }] }] : [] },
  };
}

// The same rows useBowlFilterMetadata reads, in the shape the draw expects.
export function readCachedMetadata(rows) {
  const byTmdbId = new Map();
  for (const row of rows || []) {
    const tmdbId = Number(row?.tmdb_id);
    if (!Number.isInteger(tmdbId) || tmdbId <= 0 || !row?.fetched_at) continue;
    const certification = normalizeMpaaRating(row.certification);
    byTmdbId.set(tmdbId, {
      details: ratingDetails(certification),
      certification,
      ...normalizeStoredProviderData({
        providers: row.providers || [],
        availability: row.provider_availability || {},
        watchUrl: row.provider_watch_url || null,
        region: row.region || "US",
        fetchedAt: row.fetched_at,
      }),
    });
  }
  return byTmdbId;
}

// A quiet bowl is brought up to date before it is drawn from, as opening it on
// a phone does. If that fails the draw goes on with what the cache held.
async function readBowlCache(client, bowlId, accessToken) {
  const read = () => client.rpc("get_bowl_filter_metadata", { p_bowl_id: bowlId, p_region: "US" });
  const first = await read();
  if (first.error || !hasSkippedFilterMetadata(first.data)) return first;
  const res = { status() { return this; }, json() { return this; } };
  try {
    await warmFilterMetadata({ method: "POST", body: { bowlId }, headers: { authorization: `Bearer ${accessToken}` } }, res);
  } catch (error) {
    console.error("[api/mcp] Failed to refresh a quiet bowl", error?.message || error);
    return first;
  }
  const second = await read();
  return second.error ? first : second;
}

// Cache first, TMDB for anything the daily refresh has not reached, and the
// person's "I have it" marks laid over providers, as in the browser.
export function createServerFetchers(cached, ownedIds, fetchFromTmdb = fetchTmdbFilterMetadata) {
  const pending = new Map();
  const metadataFor = (tmdbId) => {
    const id = Number(tmdbId);
    if (cached.has(id)) return Promise.resolve(cached.get(id));
    if (!pending.has(id)) {
      pending.set(id, Promise.resolve().then(() => fetchFromTmdb(id)).catch((error) => {
        console.error("[api/mcp] Failed to read filter metadata", error?.statusCode || error?.message || error);
        return { details: null, certification: null, providers: [], availability: {}, status: "unavailable", failed: true };
      }));
    }
    return pending.get(id);
  };
  const withMarks = (tmdbId, metadata) => withOwnedService(metadata, ownedIds.has(Number(tmdbId)));
  return {
    fetchMovieDetails: async (tmdbId) => (await metadataFor(tmdbId))?.details || null,
    fetchProviders: async (tmdbId) => withMarks(tmdbId, await metadataFor(tmdbId)),
    fetchFilterMetadata: async (tmdbId) => withMarks(tmdbId, await metadataFor(tmdbId)),
  };
}

// The bowl page's filters, from the settings the account saved.
export function buildDrawFilters(settings, streamingServices, remaining) {
  const available = [...new Set((remaining || []).flatMap((movie) => (Array.isArray(movie?.genres) ? movie.genres : [])
    .map((genre) => (typeof genre === "string" ? genre : genre?.name || "").trim()).filter(Boolean)))];
  const allowedGenres = Array.isArray(settings.selectedGenres)
    ? settings.selectedGenres.filter((genre) => available.includes(genre))
    : available;
  return {
    prioritizeByServices: settings.prioritizeStreaming && streamingServices.length > 0,
    prioritizeByServiceRank: settings.useStreamingRank,
    userStreamingServices: streamingServices,
    ratingFilter: { allowedRatings: settings.selectedRatings, includeUnknown: settings.includeUnknownRatings },
    genreFilter: { allowedGenres, excludedGenres: settings.skippedGenres, includeUnknown: settings.includeUnknownGenres },
    runtimeFilter: {
      minMinutes: settings.runtimeMinMinutes,
      maxMinutes: settings.runtimeMaxMinutes,
      includeUnknown: settings.includeUnknownRuntime,
    },
  };
}

// Every screen open on the bowl -- a television above all -- plays the draw,
// exactly as when a phone draws: the same announcement on the bowl's private
// live channel, sent with the person's own token, so the channel's policy
// lets it through only for someone who may draw. A screen still reloads the
// bowl and plays only what the database shows was drawn. Nobody may be
// listening, and the draw already stands, so a failure is logged, never
// returned.
export async function announceDraw(client, accessToken, bowlId, liveDraw) {
  const topic = getBowlLiveTopic(bowlId);
  if (!liveDraw || !topic || typeof client?.channel !== "function") return false;
  let channel = null;
  try {
    if (accessToken) await client.realtime?.setAuth?.(accessToken);
    channel = client.channel(topic, { config: { private: true } });
    await channel.httpSend("draw", liveDraw, { timeout: 3000 });
    return true;
  } catch (error) {
    console.error("[api/mcp] Could not announce the draw", error?.message || error);
    return false;
  } finally {
    if (channel) client.removeChannel?.(channel);
  }
}

export function normalizeTimeZone(value) {
  const zone = String(value || "").trim();
  if (!zone) return "UTC";
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: zone }).resolvedOptions().timeZone;
  } catch {
    return "UTC";
  }
}

export function describeDrawFailure(error) {
  const code = String(error?.code || "");
  const message = String(error?.message || "").toLowerCase();
  if (code === "42501" || message.includes("permission denied")) return "You don't have permission to draw in this bowl.";
  if (message.includes("now uses rotation")) return "This bowl's draw method just changed. Try again.";
  if (message.includes("stale") || message.includes("no longer available")) return "The bowl changed while drawing. Try again.";
  return null;
}

function yearOf(releaseDate) {
  return /^\d{4}/.test(String(releaseDate || "")) ? String(releaseDate).slice(0, 4) : null;
}

function formatRuntime(minutes) {
  const total = Number(minutes);
  if (!Number.isFinite(total) || total <= 0) return null;
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return hours ? `${hours}h${rest ? ` ${rest}m` : ""}` : `${rest}m`;
}

const answer = (text, structuredContent) => ({ content: [{ type: "text", text }], structuredContent });
const refusal = (text) => ({ content: [{ type: "text", text }], isError: true });

export async function drawFromBowl(args, { client, userId, accessToken, randomFn }, { resolveBowl, loadContext, profileNames, fetchFromTmdb } = {}) {
  const context = await loadContext(client);
  const { bowl, error: bowlError } = resolveBowl(context, args.bowl);
  if (!bowl) return refusal(bowlError);
  const slipBowl = isSlipKind(bowl.kind);

  const [bowlRow, profile, slips, cache, owned, names] = await Promise.all([
    client.from("bowls").select("draw_method").eq("id", bowl.id).maybeSingle(),
    client.from("profiles").select("streaming_services, default_draw_settings").eq("id", userId).maybeSingle(),
    client.from("bowl_movies").select(DRAW_FIELDS).eq("bowl_id", bowl.id).is("drawn_at", null),
    slipBowl ? { data: [] } : readBowlCache(client, bowl.id, accessToken),
    slipBowl ? { data: [] } : client.from("user_owned_movies").select("tmdb_id"),
    profileNames(client, bowl.id),
  ]);
  for (const read of [bowlRow, profile, slips]) if (read.error) throw read.error;

  // A friend's copy belongs to a night with them in the room; nobody asked
  // the assistant about friends, so none come.
  // Names ride along as the bowl page's rows carry them, so the reveal's
  // piles on another screen are labelled the same way.
  const remaining = (slips.data || []).filter((movie) => !movie.mix_guest_id)
    .map((movie) => ({ ...movie, profiles: { display_name: names.get(movie.added_by) || null } }));
  if (remaining.length === 0) return answer(`${bowl.name} is empty, so there's nothing to draw.`, { bowl: bowl.name, drawn: false });

  const drawMethod = normalizeDrawMethod(bowlRow.data?.draw_method);
  const method = getDrawMethod(drawMethod);
  const streamingServices = normalizeStreamingServices(profile.data?.streaming_services || []);
  // A failed cache read leaves every title to TMDB rather than to unknown.
  const fetchers = createServerFetchers(
    readCachedMetadata(cache.error ? [] : cache.data),
    new Set((owned.error ? [] : owned.data || []).map((row) => Number(row.tmdb_id))),
    fetchFromTmdb,
  );
  const options = {
    remainingMovies: remaining,
    ...(slipBowl ? NO_FILTERS : buildDrawFilters(normalizeDefaultDrawSettings(profile.data?.default_draw_settings),
      streamingServices, remaining)),
    ...fetchers,
  };
  const timeZone = normalizeTimeZone(args.time_zone);

  let selected;
  let pool = [];
  let rotationTurn = null;
  if (method.selectionMode === "server_rotation") {
    const { candidates, errorMessage } = await getResolvedDrawPool(options);
    if (errorMessage) return refusal(errorMessage);
    const ids = candidates.map((candidate) => getMovieFromDrawCandidate(candidate)?.id).filter(Boolean);
    if (ids.length === 0) return refusal("Nothing in the bowl can be drawn right now.");
    const { data, error } = await client.rpc("draw_bowl_movie_by_rotation", {
      p_bowl_id: bowl.id, p_candidate_movie_ids: ids, p_watched_timezone: timeZone,
    });
    if (error) {
      const message = describeDrawFailure(error);
      if (message) return refusal(message);
      throw error;
    }
    const drawnId = (Array.isArray(data) ? data[0] : data)?.bowl_movie_id;
    const candidate = candidates.find((entry) => String(getMovieFromDrawCandidate(entry)?.id) === String(drawnId));
    if (!candidate) throw new Error("Rotation drew a movie outside the resolved pool");
    selected = await hydrateDrawCandidate(candidate, fetchers.fetchProviders);
    pool = candidates;
    const result = Array.isArray(data) ? data[0] : data;
    rotationTurn = { turnBucketKey: result?.turn_bucket_key || null, rotationQueue: result?.rotation_queue || null };
  } else {
    const { selected: pick, candidates, errorMessage } = await getDrawSelection({ ...options, drawMethod, randomFn });
    if (errorMessage) return refusal(errorMessage);
    if (!pick) return refusal("Nothing in the bowl can be drawn right now.");
    const turnBucketKey = isStarterPackMovie(pick.movie) ? pick.turnBucketKey : null;
    const { error } = await client.rpc("draw_bowl_movie", {
      p_bowl_movie_id: pick.movie.id, p_watched_timezone: timeZone,
      ...(turnBucketKey ? { p_turn_bucket_key: turnBucketKey } : {}),
    });
    if (error) {
      const message = describeDrawFailure(error);
      if (message) return refusal(message);
      throw error;
    }
    selected = pick;
    pool = candidates || [];
  }

  const movie = selected.movie;
  await announceDraw(client, accessToken, bowl.id, buildLiveDraw({
    bowlMovieId: movie.id,
    title: movie.title,
    methodId: drawMethod,
    preview: getDrawRevealPreview({ drawMethod, pool }),
    reveal: getDrawReveal({
      drawMethod, pool, drawn: movie,
      turnBucketKey: rotationTurn?.turnBucketKey || selected.turnBucketKey || null,
      rotationQueue: rotationTurn?.rotationQueue || null,
    }),
    drawnBy: getProfileDisplayName({ display_name: names.get(userId) || null }, userId),
  }));
  const year = yearOf(movie.release_date);
  const addedBy = isStarterPackMovie(movie) ? "the starter pack"
    : movie.added_by === userId ? "you"
      : getMovieAttributionLabel({ ...movie, profiles: { display_name: names.get(movie.added_by) || null } }) || "someone";
  const mine = new Set(streamingServices.map((service) => service.toLowerCase()));
  const onServices = (selected.providers || []).filter((name) => mine.has(String(name).toLowerCase()));
  const runtime = formatRuntime(movie.runtime);

  const facts = [
    `Drew ${movie.title}${year ? ` (${year})` : ""} from ${bowl.name}, added by ${addedBy}.`,
    runtime ? `Runs ${runtime}.` : null,
    onServices.length ? `On ${onServices.join(", ")}.` : null,
    movie.note ? `Why it's in the bowl: ${movie.note}` : null,
    slipBowl ? null : "If you don't watch it, return it to the bowl from Movie Bowl within two hours.",
  ].filter(Boolean);
  return answer(facts.join(" "), {
    bowl: bowl.name, drawn: true, method: drawMethod,
    title: movie.title, year: year ? Number(year) : null, tmdb_id: Number(movie.tmdb_id) > 0 ? Number(movie.tmdb_id) : null,
    added_by: addedBy, runtime_minutes: Number(movie.runtime) || null, on_your_services: onServices,
    note: movie.note || null,
  });
}
