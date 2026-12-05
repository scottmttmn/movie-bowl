import { normalizeServiceName } from "../../src/utils/streamingServices.js";
import { MOVIE_OF_THE_NIGHT_SERVICE_IDS } from "../../src/utils/titleDepartures.js";
import { safeProviderUrl } from "../../src/utils/webLaunch.js";

// Only base subscriptions/free catalogs count. A Prime or Apple channel
// expiring does not mean the movie is leaving Prime Video or Apple TV+.
// Answers the app's name for the service an option counts toward, or null.
export function departureServiceFor(option) {
  if (!["subscription", "free"].includes(option?.type) || option.addon) return null;
  const service = MOVIE_OF_THE_NIGHT_SERVICE_IDS[option.service?.id];
  return service && normalizeServiceName(option.service?.name) === service ? service : null;
}

export function normalizeTitleDepartures(show, tmdbId, now = Date.now()) {
  if (
    show?.showType !== "movie" ||
    show.tmdbId !== `movie/${tmdbId}` ||
    !show.streamingOptions ||
    typeof show.streamingOptions !== "object"
  ) {
    throw new Error("Invalid departure response");
  }
  const options = show.streamingOptions.us || [];
  if (!Array.isArray(options)) throw new Error("Invalid departure response");
  const byService = new Map();
  for (const option of options) {
    const service = departureServiceFor(option);
    if (!service) continue;
    const group = byService.get(service) || [];
    const timestamp = option.expiresOn;
    const expiresAt = Number.isSafeInteger(timestamp) && timestamp > 0 ? timestamp * 1000 : null;
    group.push({ expiresAt, expiring: option.expiresSoon === true || expiresAt !== null });
    byService.set(service, group);
  }
  return [...byService].flatMap(([service, group]) => {
    // Another included option with no announced departure can keep it available.
    if (group.some((option) => !option.expiring)) return [];
    const expiresAt = group.every((option) => option.expiresAt !== null)
      ? Math.max(...group.map((option) => option.expiresAt))
      : null;
    if (expiresAt !== null && (expiresAt <= now || expiresAt > now + 31 * 86400000)) return [];
    return [{ service, expiresOn: expiresAt === null ? null : new Date(expiresAt).toISOString() }];
  });
}

// The title's own page on each service that includes it, in the shape the
// provider-link lookup uses, so the watch button can take either. Watchmode
// does not track Kanopy at all; this is where a Kanopy link comes from.
export function normalizeTitleLinks(show) {
  const options = show?.streamingOptions?.us;
  if (!Array.isArray(options)) return [];
  const seen = new Set();
  return options.flatMap((option) => {
    const service = departureServiceFor(option);
    const webUrl = safeProviderUrl(option?.link);
    if (!service || !webUrl || !webUrl.startsWith("https:") || seen.has(service)) return [];
    seen.add(service);
    return [{ service, type: option.type === "free" ? "free" : "sub", webUrl }];
  });
}

// Shared with the scheduled API check (scripts/api-checks/), so it asks the
// same address the app does.
export const titleDeparturesUrl = (tmdbId) =>
  `https://api.movieofthenight.com/v4/shows/${encodeURIComponent(`movie/${tmdbId}`)}?country=us`;

export async function fetchTitleDepartures(tmdbId) {
  const response = await fetch(
    titleDeparturesUrl(tmdbId),
    {
      headers: { "X-API-Key": process.env.MOVIE_OF_THE_NIGHT_API_KEY },
      signal: AbortSignal.timeout(5000),
      redirect: "error",
    },
  );
  if (response.status === 404) return { departures: [], links: [] };
  if (!response.ok) {
    const error = new Error("Departure lookup failed");
    error.statusCode = response.status;
    throw error;
  }
  const show = await response.json();
  return { departures: normalizeTitleDepartures(show, tmdbId), links: normalizeTitleLinks(show) };
}
