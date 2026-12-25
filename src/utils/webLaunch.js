import { matchUserServices, normalizeServiceName, normalizeStreamingServices } from "./streamingServices.js";
import { getCopyStore, isOwnedService } from "./ownedMovies.js";
import { RENTAL_STORES, RENT_FROM_OFF, normalizeRentFrom, normalizeRentalStore } from "./rentalStores.js";

const STREAMING_SERVICE_WEB_SEARCH_URLS = {
  Netflix: (query) => `https://www.netflix.com/search?q=${query}`,
  Hulu: (query) => `https://www.hulu.com/search?q=${query}`,
  "Disney+": (query) => `https://www.disneyplus.com/search/${query}`,
  "Prime Video": (query) => `https://www.amazon.com/s?k=${query}&i=instant-video`,
  Max: (query) => `https://play.max.com/search?q=${query}`,
  "Apple TV+": (query) => `https://tv.apple.com/search?term=${query}`,
  "Paramount+": (query) => `https://www.paramountplus.com/search/?term=${query}`,
  Peacock: (query) => `https://www.peacocktv.com/search?query=${query}`,
};

export function resolvePreferredWebLaunchCandidate({
  userServices = [],
  movieProviders = [],
  title = "",
}) {
  const normalizedUserServices = normalizeStreamingServices(userServices);
  const normalizedProviders = new Set(
    normalizeStreamingServices(movieProviders).map((provider) => provider.toLowerCase())
  );
  const searchText = String(title || "").trim();

  if (!searchText) return null;

  const encodedQuery = encodeURIComponent(searchText);

  for (const serviceName of normalizedUserServices) {
    if (!normalizedProviders.has(serviceName.toLowerCase())) continue;
    // Ranked above the services that carry it, your own copy is the way to
    // watch: nothing to hand off to, so no service jumps the queue.
    if (isOwnedService(serviceName)) return null;

    const urlBuilder = STREAMING_SERVICE_WEB_SEARCH_URLS[serviceName];
    if (!urlBuilder) continue;

    return {
      serviceName,
      url: urlBuilder(encodedQuery),
    };
  }

  return null;
}

export function safeProviderUrl(value, { native = false } = {}) {
  if (typeof value !== "string" || !value.trim() || value.length > 4096) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password) return null;
    if (["https:", "http:"].includes(url.protocol)) return url.href;
    if (native && !["javascript:", "data:", "file:", "blob:", "about:", "vbscript:"].includes(url.protocol)) {
      return value;
    }
  } catch { /* Invalid destinations fall back to the service's search URL. */ }
  return null;
}

// Your own copy, opened where you bought it. The store's buy and rent links
// are the same title page, which shows Play to someone who owns the movie, so
// either will do; without one, the store's search finds it.
function resolveOwnedCopyTarget({ place, links, title, acceptLink }) {
  const storeName = getCopyStore(place);
  if (!storeName) return null;

  for (const type of ["buy", "rent"]) {
    for (const entry of links) {
      if (entry?.type !== type || normalizeRentalStore(entry.service) !== storeName) continue;
      const url = safeProviderUrl(entry.webUrl);
      if (!url || !acceptLink({ storeName, url })) continue;
      return {
        serviceName: storeName,
        url,
        linkType: "title",
        deepLinks: {
          ios: safeProviderUrl(entry.iosUrl, { native: true }),
          android: safeProviderUrl(entry.androidUrl, { native: true }),
        },
        isOwnedCopy: true,
      };
    }
  }

  const url = STREAMING_SERVICE_WEB_SEARCH_URLS[normalizeServiceName(storeName)](encodeURIComponent(title));
  return { serviceName: storeName, url, linkType: "search", deepLinks: { ios: null, android: null }, isOwnedCopy: true };
}

// A service with no search page we know (Kanopy, Tubi and the other free
// services) still gets a button when Watchmode names the title itself: the
// rank order holds either way, and a service with neither is skipped.
export function resolvePreferredLaunchTarget({
  providerLinks = [],
  userServices = [],
  movieProviders = [],
  title = "",
  // Where your own copy is, when the movie is marked "I have it".
  copyPlace = null,
  // Narrows which store links open your copy; the TV passes isTvAppRentalLink.
  acceptLink = () => true,
}) {
  const searchText = String(title || "").trim();
  if (!searchText) return null;
  const links = Array.isArray(providerLinks) ? providerLinks : [];
  const providers = new Set(normalizeStreamingServices(movieProviders).map((name) => name.toLowerCase()));

  for (const serviceName of normalizeStreamingServices(userServices)) {
    if (!providers.has(serviceName.toLowerCase())) continue;
    // Your own copy, at the rank you gave it: opened if it is somewhere that
    // opens, and otherwise nothing, so no service below it jumps the queue.
    if (isOwnedService(serviceName)) {
      return resolveOwnedCopyTarget({ place: copyPlace, links, title: searchText, acceptLink });
    }
    const link = links.find((entry) =>
      normalizeServiceName(entry?.service) === serviceName &&
      ["sub", "free"].includes(entry?.type) && safeProviderUrl(entry?.webUrl)
    );
    if (link) {
      return {
        serviceName,
        url: safeProviderUrl(link.webUrl),
        linkType: "title",
        deepLinks: {
          ios: safeProviderUrl(link.iosUrl, { native: true }),
          android: safeProviderUrl(link.androidUrl, { native: true }),
        },
      };
    }
    const search = resolvePreferredWebLaunchCandidate({ userServices: [serviceName], movieProviders: [serviceName], title });
    if (search) return { ...search, linkType: "search", deepLinks: { ios: null, android: null } };
  }
  return null;
}

// For a movie none of your services carry: one store's rental page, or the
// watch page listing every store when no direct link came back. Its linkType
// is never "title", so getAutoStartMode leaves it alone -- spending money
// always takes a tap.
export function resolveRentTarget({
  providerLinks = [],
  rentFrom,
  watchUrl = null,
  canRent = false,
  userServices = [],
  movieProviders = [],
  availabilityStatus = "ready",
  // Narrows which store links count; the TV passes isTvAppRentalLink.
  acceptLink = () => true,
}) {
  const preference = normalizeRentFrom(rentFrom);
  if (preference === RENT_FROM_OFF) return null;

  // Asking someone to pay needs proof they can't already watch it. A failed
  // availability read is an empty list, not that proof, and either source
  // naming one of their services rules a rental out.
  if (availabilityStatus === "failed") return null;
  if (matchUserServices(movieProviders, userServices).length > 0) return null;
  const links = Array.isArray(providerLinks) ? providerLinks : [];
  const includedServices = links
    .filter((entry) => ["sub", "free"].includes(entry?.type))
    .map((entry) => entry.service);
  if (matchUserServices(includedServices, userServices).length > 0) return null;

  const rentLinks = links.flatMap((entry) => {
    if (entry?.type !== "rent") return [];
    const storeName = normalizeRentalStore(entry.service);
    const url = safeProviderUrl(entry.webUrl);
    return storeName && url && acceptLink({ storeName, url }) ? [{ storeName, url }] : [];
  });
  const order = RENTAL_STORES.includes(preference)
    ? [preference, ...RENTAL_STORES.filter((store) => store !== preference)]
    : RENTAL_STORES;
  for (const storeName of order) {
    const link = rentLinks.find((entry) => entry.storeName === storeName);
    if (link) return { storeName, url: link.url, linkType: "rent" };
  }

  const fallbackUrl = safeProviderUrl(watchUrl);
  return canRent && fallbackUrl ? { storeName: null, url: fallbackUrl, linkType: "rent-options" } : null;
}

export const AUTO_START_SURFACE = {
  tvApp: "tv-app",
  desktop: "desktop",
  touch: "touch",
};

// The Google TV shell tags its user agent. Otherwise the primary pointer, not
// the screen width, separates a desktop from a phone: a touchscreen laptop
// still reports a fine pointer, and a wrong guess lands on the button.
export function getAutoStartSurface({ userAgent = "", hasFinePointer = false } = {}) {
  if (/\bMovieBowlTV\//.test(String(userAgent))) return AUTO_START_SURFACE.tvApp;
  return hasFinePointer ? AUTO_START_SURFACE.desktop : AUTO_START_SURFACE.touch;
}

// How the end of a pre-roll opens the feature, or null when it should not. A
// phone gets null because a web link opened by a timer, rather than a tap, stays
// in the browser instead of reaching the installed app. A search link gets null
// everywhere: an unattended room is worse off on a results page than on the
// button.
export function getAutoStartMode({ surface, launchCandidate, launchError = null } = {}) {
  if (launchError) return null;
  if (launchCandidate?.linkType !== "title" || !launchCandidate?.url) return null;
  if (surface === AUTO_START_SURFACE.tvApp) return "window";
  if (surface === AUTO_START_SURFACE.desktop) return "navigate";
  return null;
}

// A launch failure with no known destination is assumed to be this one, which
// is how every failure was treated before failures carried a destination.
export function isFailedLaunchUrl(failedUrl, url) {
  if (!failedUrl) return true;
  if (!url) return false;
  try {
    return new URL(failedUrl).href === new URL(url).href;
  } catch {
    return false;
  }
}
