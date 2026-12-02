// One real call to each outside service the app depends on, so an expired
// key, a retired model or a paused project shows up as a failed check rather
// than as a feature that quietly stopped working for users.
//
// Each check takes the environment and a fetch, and answers
// { name, ok, detail }. None of them writes anything or sends an email.
import { getModelProviders, interpretDescription } from "../../api/_lib/describedSearch.js";
import { normalizeProviderLinks } from "../../api/_lib/providerLinks.js";
import {
  AUTOCOMPLETE_FIELDS,
  AUTOCOMPLETE_URL,
  DETAILS_FIELDS,
  DETAILS_URL,
  HOURS_FIELDS,
  toPlaceDetails,
  toPlaceHours,
  toPlaceResults,
} from "../../api/_lib/googlePlaces.js";
import { departureServiceFor, normalizeTitleDepartures, titleDeparturesUrl } from "../../api/_lib/titleDepartures.js";

const TIMEOUT_MS = 20000;

// A description any working model turns into terms without having to know a
// film: the check asks whether the model answers at all, not whether it
// answers well. Scoring is eval:search's job. It used to be a scene from
// Paddington 2, until on October 6, 2026 Groq's model answered it with an
// empty search three runs in a row, and a quality call opened an outage issue.
export const MODEL_QUERY = "90s korean thriller";

const missing = (name, variables) => ({
  name,
  ok: false,
  detail: `${variables.join(" and ")} ${variables.length > 1 ? "are" : "is"} not set`,
});

async function readBody(response) {
  const text = await response.text().catch(() => "");
  try {
    return { text, json: JSON.parse(text) };
  } catch {
    return { text, json: null };
  }
}

export async function checkTmdb(env, fetchImpl = fetch) {
  const name = "TMDB search";
  const token = env.TMDB_READ_ACCESS_TOKEN;
  if (!token) return missing(name, ["TMDB_READ_ACCESS_TOKEN"]);
  try {
    const response = await fetchImpl("https://api.themoviedb.org/3/search/movie?query=Paddington&page=1&include_adult=false", {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const { text, json } = await readBody(response);
    if (!response.ok) return { name, ok: false, detail: `HTTP ${response.status}: ${json?.status_message || text.slice(0, 200)}` };
    const count = json?.results?.length || 0;
    return count > 0
      ? { name, ok: true, detail: `${count} results for Paddington` }
      : { name, ok: false, detail: "answered with no results for Paddington" };
  } catch (error) {
    return { name, ok: false, detail: error.message };
  }
}

// Calls the provider exactly as the describe action does -- same prompt, model
// and settings, from the same module -- with only that one provider, so a
// fallback cannot hide the one that stopped answering.
async function checkModel(name, providerName, variables, env, fetchImpl) {
  if (variables.some((variable) => !env[variable])) return missing(name, variables.filter((variable) => !env[variable]));
  const provider = getModelProviders(env).find((candidate) => candidate.name === providerName);
  let failure = null;
  const recordingFetch = async (url, options) => {
    try {
      // The app's own five-second limit stays in force: an answer slower
      // than that never reaches anyone searching.
      const response = await fetchImpl(url, options);
      if (!response.ok) failure = `HTTP ${response.status}: ${(await response.clone().text().catch(() => "")).slice(0, 200)}`;
      return response;
    } catch (error) {
      failure = error.message;
      throw error;
    }
  };
  // The module explains each miss on console.warn. Keep the run's output to
  // one line per check, but keep the explanation: a 200 that held no terms is
  // otherwise a failure with no evidence of what the model said, or whether
  // reading the reply outran the time limit.
  const warn = console.warn;
  let explanation = null;
  console.warn = (...args) => {
    explanation = args
      .slice(1)
      .map((arg) => (arg instanceof Error ? arg.message : typeof arg === "string" ? arg : String(arg?.name || arg)))
      .join(" ")
      .trim();
  };
  try {
    // A second try, so one slow answer on a busy minute does not open an
    // issue; two in a row is a provider the app cannot rely on today.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      failure = null;
      explanation = null;
      const interpretation = await interpretDescription(MODEL_QUERY, { providers: [provider], fetchImpl: recordingFetch });
      if (interpretation) {
        const terms = [...interpretation.titles.map((title) => title.title), ...interpretation.genres].join(", ");
        return { name, ok: true, detail: `${provider.model} answered${terms ? `: ${terms}` : ""}` };
      }
    }
    if (failure) return { name, ok: false, detail: failure };
    const said = explanation ? `: ${explanation.replace(/\s+/g, " ").slice(0, 200)}` : "";
    return { name, ok: false, detail: `answered with nothing usable${said}` };
  } finally {
    console.warn = warn;
  }
}

export const checkGroq = (env, fetchImpl = fetch) =>
  checkModel("Groq describe", "groq", ["GROQ_API_KEY"], env, fetchImpl);

export const checkCloudflare = (env, fetchImpl = fetch) =>
  checkModel("Cloudflare describe", "cloudflare", ["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_AI_TOKEN"], env, fetchImpl);

// Lists the sending domains, which sends nothing. A sending-only key may not
// list them, and Resend says so by name, which still proves the key works.
export async function checkResend(env, fetchImpl = fetch) {
  const name = "Resend key";
  if (!env.RESEND_API_KEY) return missing(name, ["RESEND_API_KEY"]);
  try {
    const response = await fetchImpl("https://api.resend.com/domains", {
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const { text, json } = await readBody(response);
    if (response.status === 401 && json?.name === "restricted_api_key") {
      return { name, ok: true, detail: "valid (a sending-only key, so domains were not listed)" };
    }
    if (!response.ok) return { name, ok: false, detail: `HTTP ${response.status}: ${json?.message || text.slice(0, 200)}` };
    const domains = json?.data || [];
    const verified = domains.filter((domain) => domain.status === "verified").map((domain) => domain.name);
    return verified.length
      ? { name, ok: true, detail: `verified: ${verified.join(", ")}` }
      : { name, ok: false, detail: `no verified sending domain (${domains.map((d) => `${d.name} ${d.status}`).join(", ") || "none"})` };
  } catch (error) {
    return { name, ok: false, detail: error.message };
  }
}

// A free Supabase project pauses after a week without requests, and a week
// with nothing merged deploys nothing to wake it. One anonymous read through
// its API is enough. The database answers it with no rows, or refuses it
// (42501) where anonymous access was revoked; either means it is awake and the
// key is good. Anything else, a rejected key included, is a failure.
export async function checkStaging(env, fetchImpl = fetch) {
  const name = "Staging database";
  const variables = ["STAGING_SUPABASE_URL", "STAGING_SUPABASE_ANON_KEY"];
  if (variables.some((variable) => !env[variable])) return missing(name, variables.filter((variable) => !env[variable]));
  try {
    const url = env.STAGING_SUPABASE_URL.replace(/\/$/, "");
    const response = await fetchImpl(`${url}/rest/v1/bowls?select=id&limit=1`, {
      headers: { apikey: env.STAGING_SUPABASE_ANON_KEY, Authorization: `Bearer ${env.STAGING_SUPABASE_ANON_KEY}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const { text, json } = await readBody(response);
    if (response.ok) return { name, ok: true, detail: `answered ${response.status}` };
    if (json?.code === "42501") return { name, ok: true, detail: `answered ${response.status}, anonymous reads refused` };
    const paused = response.status >= 500 ? ", which can mean it is paused" : "";
    return { name, ok: false, detail: `HTTP ${response.status}${paused}: ${json?.message || text.slice(0, 200)}` };
  } catch (error) {
    return { name, ok: false, detail: error.message };
  }
}

// The provider-link lookup fails quietly by design -- every surface falls back
// to the service's search page -- so a dead key or a spent quota would never
// show up as an error anyone sees. These ask Watchmode for one film the way
// the app does and read the answer through the app's own normalizer, so a
// change in Watchmode's shape fails here too. Each is a request the app's own
// budget never counts, and like the app's it costs two credits (one to map the
// TMDB id): about 35 requests a month, which PROVIDER_LINKS_MONTHLY_BUDGET has
// to leave room for under the plan's limit.
//
// The films are ones that should not move: a Netflix original stays on
// Netflix, and an old studio catalog title stays for rent. Streaming runs
// daily; rent runs weekly to spend fewer credits.
export const WATCHMODE_STREAMING_TITLE = { tmdbId: 661374, title: "Glass Onion", service: "Netflix" };
export const WATCHMODE_RENT_TITLE = { tmdbId: 278, title: "The Shawshank Redemption" };

async function checkWatchmode(name, tmdbId, title, describeMatch, env, fetchImpl) {
  if (!env.WATCHMODE_API_KEY) return missing(name, ["WATCHMODE_API_KEY"]);
  try {
    const response = await fetchImpl(`https://api.watchmode.com/v1/title/movie-${tmdbId}/sources/?regions=US`, {
      headers: { "X-API-Key": env.WATCHMODE_API_KEY },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const { text, json } = await readBody(response);
    if (!response.ok) return { name, ok: false, detail: `HTTP ${response.status}: ${json?.statusMessage || json?.message || text.slice(0, 200)}` };
    let links;
    try {
      links = normalizeProviderLinks(json);
    } catch (error) {
      return { name, ok: false, detail: `${error.message}: ${text.slice(0, 200)}` };
    }
    return describeMatch(links, title);
  } catch (error) {
    return { name, ok: false, detail: error.message };
  }
}

export const checkWatchmodeStreaming = (env, fetchImpl = fetch) => {
  const { tmdbId, title, service } = WATCHMODE_STREAMING_TITLE;
  return checkWatchmode("Watchmode streaming link", tmdbId, title, (links) => {
    const name = "Watchmode streaming link";
    const link = links.find((entry) => entry.type === "sub" && entry.service === service && entry.webUrl);
    return link
      ? { name, ok: true, detail: `${title} on ${service}: ${link.webUrl}` }
      : { name, ok: false, detail: `no ${service} link for ${title} (got ${describeLinks(links)})` };
  }, env, fetchImpl);
};

export const checkWatchmodeRent = (env, fetchImpl = fetch) => {
  const { tmdbId, title } = WATCHMODE_RENT_TITLE;
  return checkWatchmode("Watchmode rent link", tmdbId, title, (links) => {
    const name = "Watchmode rent link";
    const stores = [...new Set(links.filter((entry) => entry.type === "rent" && entry.webUrl).map((entry) => entry.service))];
    return stores.length
      ? { name, ok: true, detail: `${title} for rent from ${stores.join(", ")}` }
      : { name, ok: false, detail: `no rent link for ${title} (got ${describeLinks(links)})` };
  }, env, fetchImpl);
};

const describeLinks = (links) => links.map((entry) => `${entry.service} ${entry.type}`).join(", ") || "nothing";

// Restaurant search, the drawn sheet and the Open filter all answer a Google
// failure with the same quiet fallback (add by name, Directions alone, nothing
// filtered out), so a rejected key or a renamed field would never show as an
// error. This makes the app's three requests -- same addresses, same field
// masks -- and reads each answer through the app's own parser. It asks for a
// restaurant that has been on Houston Street since 1888, by search rather than
// by a saved place id, which Google may retire. Whether it is open does not
// matter: the hours have to be there, not open.
//
// It runs weekly, and the app's budgets never see it. A week costs one
// Autocomplete request (10,000 free a month, and the console's daily cap),
// one details request and one hours request, about five a month on each of
// those two lines. Both are free for 1,000 a month, and the app's budgets
// stop at 900 in Production, which leaves room for it.
export const PLACES_PROBE = { query: "Katz's Delicatessen New York", name: "Katz's" };

async function googleRequest(url, init, env, fetchImpl) {
  const response = await fetchImpl(url, {
    ...init,
    headers: { ...init.headers, "X-Goog-Api-Key": env.GOOGLE_PLACES_API_KEY },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const { text, json } = await readBody(response);
  if (!response.ok) {
    return { failure: `HTTP ${response.status}: ${json?.error?.message || text.slice(0, 200)}` };
  }
  if (!json || typeof json !== "object") return { failure: `not JSON: ${text.slice(0, 200)}` };
  return { json };
}

async function placeStep(label, request, read) {
  try {
    const { failure, json } = await request();
    return failure ? { ok: false, detail: `${label}: ${failure}` } : read(json);
  } catch (error) {
    return { ok: false, detail: `${label}: ${error.message}` };
  }
}

export async function checkGooglePlaces(env, fetchImpl = fetch) {
  const name = "Google Places";
  if (!env.GOOGLE_PLACES_API_KEY) return missing(name, ["GOOGLE_PLACES_API_KEY"]);

  let place = null;
  const search = await placeStep("search", () => googleRequest(AUTOCOMPLETE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-FieldMask": AUTOCOMPLETE_FIELDS },
    body: JSON.stringify({ input: PLACES_PROBE.query, languageCode: "en" }),
  }, env, fetchImpl), (json) => {
    const results = toPlaceResults(json);
    place = results.find((result) => result.name.includes(PLACES_PROBE.name)) || null;
    return place
      ? { ok: true }
      : { ok: false, detail: `search: no restaurant named ${PLACES_PROBE.name} (got ${results.map((result) => result.name).join(", ") || "nothing"})` };
  });
  if (!place) return { name, ok: false, detail: search.detail };

  const detailsUrl = `${DETAILS_URL}${encodeURIComponent(place.placeId)}?languageCode=en`;
  const details = await placeStep("details", () => googleRequest(detailsUrl, {
    headers: { "X-Goog-FieldMask": DETAILS_FIELDS },
  }, env, fetchImpl), (json) => {
    const read = toPlaceDetails(json);
    if (!read.timeZone || !(read.phone || read.website)) {
      return { ok: false, detail: `details: no time zone, phone or website in ${JSON.stringify(json).slice(0, 200)}` };
    }
    const state = read.closedForGood ? "closed for good" : read.openNow === null ? "open unknown" : read.openNow ? "open now" : "closed now";
    return { ok: true, detail: `details (${read.timeZone}, ${state})` };
  });

  const hours = await placeStep("hours", () => googleRequest(detailsUrl, {
    headers: { "X-Goog-FieldMask": HOURS_FIELDS },
  }, env, fetchImpl), (json) => {
    const read = toPlaceHours(json);
    if (!read.timeZone || !(read.periods?.length || read.closedForGood || read.closedForNow)) {
      return { ok: false, detail: `hours: no time zone or opening hours in ${JSON.stringify(json).slice(0, 200)}` };
    }
    return { ok: true, detail: `hours (${read.periods?.length || 0} periods)` };
  });

  const failed = [details, hours].filter((step) => !step.ok);
  return failed.length
    ? { name, ok: false, detail: failed.map((step) => step.detail).join("; ") }
    : { name, ok: true, detail: `${place.name}: search, ${details.detail} and ${hours.detail}` };
}

// Departure notices fail quietly by design: a lookup that fails shows no
// notice, which is also what a film that is not leaving shows. This asks for
// one film the way the app does and reads the answer through the app's own
// normalizer, which throws on a reply it does not recognize. Whether the film
// is leaving does not matter, only that the answer has the shape the app
// reads and still lists the film on Netflix in a form the app counts.
//
// One request a week, outside the app's rolling budget
// (MOVIE_OF_THE_NIGHT_REQUEST_BUDGET), so whatever key this runs with needs
// about five a month left over beyond the budgets of every project sharing it.
export const DEPARTURES_TITLE = { tmdbId: 661374, title: "Glass Onion", service: "Netflix" };

export async function checkMovieOfTheNight(env, fetchImpl = fetch) {
  const name = "Movie of the Night departures";
  if (!env.MOVIE_OF_THE_NIGHT_API_KEY) return missing(name, ["MOVIE_OF_THE_NIGHT_API_KEY"]);
  const { tmdbId, title, service } = DEPARTURES_TITLE;
  try {
    const response = await fetchImpl(titleDeparturesUrl(tmdbId), {
      headers: { "X-API-Key": env.MOVIE_OF_THE_NIGHT_API_KEY },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "error",
    });
    const { text, json } = await readBody(response);
    // The app reads a 404 as "nothing leaving", but this film exists: here it
    // means the address or the id scheme changed.
    if (!response.ok) return { name, ok: false, detail: `HTTP ${response.status}: ${json?.message || text.slice(0, 200)}` };
    let departures;
    try {
      departures = normalizeTitleDepartures(json, tmdbId);
    } catch (error) {
      return { name, ok: false, detail: `${error.message}: ${text.slice(0, 200)}` };
    }
    // Through the normalizer's own test, so an option it would skip (a renamed
    // id or name, say) fails here rather than reading as "nothing leaving".
    const listed = json.streamingOptions.us?.some((option) => departureServiceFor(option) === service);
    if (!listed) return { name, ok: false, detail: `${title} has no ${service} option the app would read` };
    const leaving = departures.map((entry) => `leaving ${entry.service}${entry.expiresOn ? ` ${entry.expiresOn.slice(0, 10)}` : ""}`);
    return { name, ok: true, detail: `${title} read: ${leaving.join(", ") || "nothing leaving"}` };
  } catch (error) {
    return { name, ok: false, detail: error.message };
  }
}

// The cron that keeps the filters' ratings and services fresh, and TMDB's
// copies inside their six-month limit, runs at 08:00 UTC and leaves a report.
// This reads production's through a counts-only endpoint with its own secret
// (no database credential lives here) and fails on anything but a clean
// night: a completed US run today with no failures and nothing left stale,
// no active title stale or never fetched, no abandoned lease, and no expired
// TMDB copy still holding details. FILTER_METADATA_HEALTH_URL points it
// elsewhere, at staging say.
export const FILTER_METADATA_HEALTH_URL = "https://moviebowl.app/api/health/filter-metadata";

export function describeFilterMetadataHealth(health, now = new Date()) {
  const problems = [];
  const run = health?.latest_run;
  const today = now.toISOString().slice(0, 10);
  if (!run || typeof run !== "object") {
    problems.push("no refresh run on record");
  } else {
    const day = typeof run.completed_at === "string" ? new Date(run.completed_at) : null;
    if (!day || Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== today) {
      problems.push(`no refresh run today (last ${run.completed_at ?? "unknown"})`);
    }
    if (run.status !== "completed") problems.push(`last run ${run.status ?? "has no status"}`);
    if (run.failed !== 0) problems.push(`last run failed ${run.failed ?? "?"} titles`);
    if (run.remaining_stale !== 0) problems.push(`last run left ${run.remaining_stale ?? "?"} stale`);
  }
  for (const [key, label] of [["never_fetched", "never fetched"], ["stale", "stale"], ["leases", "abandoned leases"]]) {
    if (health?.[key] !== 0) problems.push(`${health?.[key] ?? "?"} ${label}`);
  }
  const snapshots = health?.expired_snapshots;
  for (const table of ["bowl_movies", "bowl_draw_events", "user_watch_events", "solo_draw_removed_copies"]) {
    if (snapshots?.[table] !== 0) problems.push(`${snapshots?.[table] ?? "?"} expired TMDB copies in ${table}`);
  }
  return problems;
}

export async function checkFilterMetadata(env, fetchImpl = fetch, { now = new Date() } = {}) {
  const name = "Filter metadata refresh";
  if (!env.FILTER_METADATA_HEALTH_SECRET) return missing(name, ["FILTER_METADATA_HEALTH_SECRET"]);
  try {
    const response = await fetchImpl(env.FILTER_METADATA_HEALTH_URL || FILTER_METADATA_HEALTH_URL, {
      headers: { Authorization: `Bearer ${env.FILTER_METADATA_HEALTH_SECRET}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const { text, json } = await readBody(response);
    if (!response.ok) return { name, ok: false, detail: `HTTP ${response.status}: ${json?.error || text.slice(0, 200)}` };
    if (!json || typeof json !== "object") return { name, ok: false, detail: `not JSON: ${text.slice(0, 200)}` };
    const problems = describeFilterMetadataHealth(json, now);
    return problems.length
      ? { name, ok: false, detail: problems.join("; ") }
      : { name, ok: true, detail: `completed ${json.latest_run.completed_at}, nothing stale or expired` };
  } catch (error) {
    return { name, ok: false, detail: error.message };
  }
}

export const CHECKS = [checkTmdb, checkGroq, checkCloudflare, checkResend, checkStaging, checkWatchmodeStreaming, checkFilterMetadata];
export const WEEKLY_CHECKS = [checkWatchmodeRent, checkGooglePlaces, checkMovieOfTheNight];

export async function runChecks(env, fetchImpl = fetch, { weekly = false } = {}) {
  const results = [];
  for (const check of weekly ? [...CHECKS, ...WEEKLY_CHECKS] : CHECKS) results.push(await check(env, fetchImpl));
  return results;
}

export function formatSummary(results) {
  const failed = results.filter((result) => !result.ok);
  const lines = [
    failed.length ? `${failed.length} of ${results.length} API checks failed.` : `All ${results.length} API checks passed.`,
    "",
    "| Check | Result | Detail |",
    "| --- | --- | --- |",
    ...results.map((result) => `| ${result.name} | ${result.ok ? "✅" : "❌"} | ${String(result.detail).replace(/\|/g, "\\|").replace(/\n/g, " ")} |`),
  ];
  return `${lines.join("\n")}\n`;
}
