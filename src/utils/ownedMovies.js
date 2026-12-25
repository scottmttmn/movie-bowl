// A movie someone can watch without a service they pay for -- a disc, a copy
// bought on Apple TV or Prime Video, a free service the movie data does not
// track -- is carried by one more service of theirs, "I have it". It sits in
// their ranked services like any other, so every place that already asks "can
// I watch this?" answers yes without knowing why. See
// output/designs/i-have-it.md.
import { getProviderLogoUrl } from "./getProviderLogoUrl.js";
import { getServiceLogoPath } from "./providerLogos.js";
import { normalizeServiceName } from "./streamingServices.js";

export const OWNED_SERVICE = "I have it";

// A television with a check on it. Drawn rather than fetched: it is ours, not
// TMDB's, and the logo tiles beside it are 48px squares on a dark plate.
const OWNED_GLYPH = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" rx="9" fill="#0f2a24"/><g fill="none" stroke="#6ee7b7" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="12" width="30" height="20" rx="3"/><path d="M18 38h12"/><path d="M18 22l4 4 8-8"/></g></svg>';
export const OWNED_SERVICE_LOGO_URL = `data:image/svg+xml;utf8,${encodeURIComponent(OWNED_GLYPH)}`;

export function isOwnedService(name) {
  return String(name || "").trim().toLowerCase() === OWNED_SERVICE.toLowerCase();
}

// How a readout names where a count of titles is: "on Max", but "you have"
// rather than "on I have it".
export function describeServicePlace(service) {
  return isOwnedService(service) ? "you have" : `on ${service}`;
}

// The logo for any service a person can have, ours included. "Apple TV", the
// store, wears the same logo as the service it shares an app with.
export function getServiceLogoUrl(service, size = "w92") {
  if (isOwnedService(service)) return OWNED_SERVICE_LOGO_URL;
  return getProviderLogoUrl(getServiceLogoPath(normalizeServiceName(service)), size);
}

// Where a copy can be, by the id user_owned_movies.place keeps. A place with a
// `store` can be opened, so a drawn movie leads there; the others are only
// yours to reach.
export const COPY_PLACES = [
  { id: "disc", label: "Disc" },
  { id: "apple_tv", label: "Apple TV", store: "Apple TV" },
  { id: "prime_video", label: "Prime Video", store: "Prime Video" },
  { id: "other", label: "Somewhere else" },
];

export function getCopyStore(place) {
  return COPY_PLACES.find((option) => option.id === place)?.store || null;
}

const OWNED_PROVIDER = Object.freeze({
  id: null,
  name: OWNED_SERVICE,
  logoPath: null,
  displayPriority: 0,
});

// Remembered per provider result, so a marked movie hands every caller the
// same object for as long as its data is unchanged: readouts compare by
// identity, and a fresh copy on each read would look like a new answer.
const withOwned = new WeakMap();

// Adds "I have it" to a provider result (the shape fetchStreamingProviders and
// the bowl's filter cache both return) when the movie is marked. An unmarked
// movie, or an empty result, comes back untouched.
export function withOwnedService(providerData, isOwned) {
  if (!isOwned || !providerData || typeof providerData !== "object") return providerData;
  const providers = Array.isArray(providerData.providers) ? providerData.providers : [];
  if (providers.some(isOwnedService)) return providerData;
  const cached = withOwned.get(providerData);
  if (cached) return cached;

  const availability = providerData.availability || {};
  const subscription = Array.isArray(availability.subscription) ? availability.subscription : [];
  const value = {
    ...providerData,
    providers: [OWNED_SERVICE, ...providers],
    availability: { ...availability, subscription: [OWNED_PROVIDER, ...subscription] },
  };
  withOwned.set(providerData, value);
  return value;
}

// A provider name list with your mark as it stands now: the list a drawn movie
// was fetched with keeps whatever the mark was then, and the mark can change
// on the sheet that shows it.
export function withOwnedProviderNames(providers, isOwned) {
  const names = (Array.isArray(providers) ? providers : []).filter((name) => !isOwnedService(name));
  return isOwned ? [OWNED_SERVICE, ...names] : names;
}
