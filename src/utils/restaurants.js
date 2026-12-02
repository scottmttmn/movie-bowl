// The kinds of bowl that are not movie bowls. Restaurant bowls draw places to
// eat (output/designs/restaurant-bowls.md); anything bowls draw whatever was
// written on the slip (output/designs/anything-bowls.md). Both are paper
// slips with no TMDB id, so they share everything here but Google.

export const BOWL_KINDS = Object.freeze({ movies: "movies", restaurants: "restaurants", anything: "anything" });

// An anything bowl wears one of these on its badge and its slips. The
// database only checks the length, so a newer list never breaks an older one.
export const ANYTHING_EMOJI = Object.freeze(["\u2728", "\u{1F4A1}", "\u{1F3B2}", "\u{1F37D}\uFE0F", "\u{1F4DA}", "\u{1F9F9}", "\u{1F3D5}\uFE0F", "\u{1F3A8}"]);
export const DEFAULT_ANYTHING_EMOJI = ANYTHING_EMOJI[0];
export const MAX_BOWL_EMOJI_LENGTH = 16;

export function normalizeBowlEmoji(value) {
  const emoji = String(value ?? "").trim();
  return emoji && emoji.length <= MAX_BOWL_EMOJI_LENGTH ? emoji : DEFAULT_ANYTHING_EMOJI;
}

// The chips the add sheet offers when a restaurant is added by name. Google's
// own types replace them once search lands; a hand-added slip keeps its chip.
export const RESTAURANT_CUISINES = Object.freeze([
  "American", "Pizza", "Mexican", "Chinese", "Italian", "Mediterranean",
  "Pub", "Cafe", "Thai", "Sushi", "Indian", "BBQ",
]);

// Mirrors the database's checks, so the sheet refuses what the table would.
export const MAX_RESTAURANT_NAME_LENGTH = 120;
export const MAX_CUISINE_LENGTH = 40;

export function normalizeBowlKind(kind) {
  return kind === BOWL_KINDS.restaurants || kind === BOWL_KINDS.anything ? kind : BOWL_KINDS.movies;
}

// Google search, hours and place details: restaurant bowls alone.
export function isRestaurantKind(kind) {
  return normalizeBowlKind(kind) === BOWL_KINDS.restaurants;
}

export function isAnythingKind(kind) {
  return normalizeBowlKind(kind) === BOWL_KINDS.anything;
}

// Paper slips rather than movies: no poster, no TMDB, no streaming, no
// theater, no Watch History, and left out of the TV and solo draw.
export function isSlipKind(kind) {
  return normalizeBowlKind(kind) !== BOWL_KINDS.movies;
}

// A slip's cuisine, or in an anything bowl its tag, is what the filter leaves
// in or out. A slip without one is filed under Other.
export const OTHER_CUISINE = "Other";

export function getCuisineKey(slip) {
  const cuisine = normalizeCuisine(slip?.cuisine);
  return cuisine || OTHER_CUISINE;
}

// The chips the filter offers: the cuisines or tags this bowl actually holds,
// the restaurant chips in the add sheet's order, the rest alphabetically, and
// Other last.
export function getCuisineChoices(slips) {
  const present = new Set((Array.isArray(slips) ? slips : []).map(getCuisineKey));
  const own = [...present]
    .filter((key) => key !== OTHER_CUISINE && !RESTAURANT_CUISINES.includes(key))
    .sort((a, b) => a.localeCompare(b));
  return [...RESTAURANT_CUISINES, ...own, OTHER_CUISINE].filter((key) => present.has(key));
}

// The tags an anything bowl's add sheet offers: every tag on its slips,
// drawn ones included, so a tag outlives its last slip in the bowl.
export function getBowlTags(slips) {
  const tags = new Set();
  (Array.isArray(slips) ? slips : []).forEach((slip) => {
    const tag = normalizeCuisine(slip?.cuisine);
    if (tag) tags.add(tag);
  });
  return [...tags].sort((a, b) => a.localeCompare(b));
}

// A slip's link. Only http and https are kept, so nothing typed into the box
// can become a script on someone else's screen; a bare domain gets https.
export const MAX_SLIP_LINK_LENGTH = 2048;
export function normalizeSlipLink(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(withScheme);
    if ((url.protocol !== "https:" && url.protocol !== "http:") || !url.hostname.includes(".")) return null;
    const href = url.toString();
    return href.length <= MAX_SLIP_LINK_LENGTH ? href : null;
  } catch {
    return null;
  }
}

function isMapsUrl(url) {
  const host = url.hostname.toLowerCase();
  if (host === "maps.app.goo.gl" || host === "maps.apple.com" || /^maps\.google\.[a-z.]+$/.test(host)) return true;
  if (host === "goo.gl") return url.pathname.startsWith("/maps");
  return /^(www\.)?google\.[a-z.]+$/.test(host) && url.pathname.startsWith("/maps");
}

// The one button a drawn slip's link becomes: a Maps link is Directions, any
// other link is named by its site.
export function describeSlipLink(link) {
  const href = normalizeSlipLink(link);
  if (!href) return null;
  const url = new URL(href);
  return isMapsUrl(url)
    ? { kind: "directions", label: "Directions", href }
    : { kind: "website", label: url.hostname.replace(/^www\./i, ""), href };
}

// The filter is what is left out, so a cuisine added to the bowl later is in
// the draw until someone says otherwise.
export function filterSlipsByCuisine(slips, restaurantFilter) {
  const list = Array.isArray(slips) ? slips : [];
  const excluded = new Set(restaurantFilter?.excluded || []);
  if (excluded.size === 0) return list;
  return list.filter((slip) => !excluded.has(getCuisineKey(slip)));
}

// The Open filter names the places known to be closed at the chosen time. A
// slip added by name, or one whose hours Google did not answer for, is not on
// that list and stays in the draw: the filter removes only what it knows.
export function filterSlipsByOpen(slips, restaurantFilter) {
  const list = Array.isArray(slips) ? slips : [];
  const closed = new Set(restaurantFilter?.closedPlaceIds || []);
  if (closed.size === 0) return list;
  return list.filter((slip) => !slip?.place_id || !closed.has(slip.place_id));
}

export function filterRestaurantSlips(slips, restaurantFilter) {
  return filterSlipsByOpen(filterSlipsByCuisine(slips, restaurantFilter), restaurantFilter);
}

export function normalizeCuisine(value) {
  const cuisine = String(value ?? "").trim().replace(/\s+/g, " ");
  return cuisine ? cuisine.slice(0, MAX_CUISINE_LENGTH) : null;
}

// Without a place id this is a search by name, which is what a person would
// type into Maps anyway; with one, Maps opens that exact place.
export function getRestaurantDirectionsUrl(slip) {
  const name = String(slip?.title || "").trim();
  if (!name) return null;
  const params = new URLSearchParams({ api: "1", query: name });
  if (slip?.place_id) params.set("query_place_id", slip.place_id);
  return `https://www.google.com/maps/search/?${params.toString()}`;
}

// Every bowl-wide word that names what the bowl holds, in one place, so a
// restaurant or anything bowl never reads "movie" and a movie bowl never
// changes.
const WORDS = {
  movies: {
    one: "movie", many: "movies", mine: "My Movies", drawn: "Watched",
    add: "Add a movie", reveal: "Reveal a movie?", revealAction: "Reveal Movie",
    empty: "You have no movies in this section.",
  },
  anything: {
    one: "slip", many: "slips", mine: "My Slips", drawn: "Drawn",
    add: "Add a slip", reveal: "Reveal a slip?", revealAction: "Reveal",
    empty: "You have no slips in this section.",
  },
  restaurants: {
    one: "restaurant", many: "restaurants", mine: "My Restaurants", drawn: "Been there",
    add: "Add a restaurant", reveal: "Reveal a restaurant?", revealAction: "Reveal",
    empty: "You have no restaurants in this section.",
  },
};

export function getBowlKindWords(kind) {
  return WORDS[normalizeBowlKind(kind)];
}

// Copy written once for movie bowls -- the draw methods' steps and caveats --
// read in the bowl's own word. Movie copy passes through untouched.
export function inBowlWords(kind, text) {
  if (!isSlipKind(kind) || typeof text !== "string") return text;
  // "Movie Bowl" and "Title-first" are names and stay; every other movie or
  // title is a restaurant, or a slip, in that kind of bowl.
  const one = getBowlKindWords(kind).one;
  return text
    .replace(/\b(movie|title)(s?)\b(?! Bowl|-)/gi, (word, _noun, plural) => {
      const noun = word[0] === word[0].toUpperCase() ? one[0].toUpperCase() + one.slice(1) : one;
      return `${noun}${plural}`;
    });
}

export function countSlips(kind, count) {
  const words = getBowlKindWords(kind);
  return `${count} ${count === 1 ? words.one : words.many}`;
}

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Google's times are instants; the sheet reads them on the restaurant's own
// clock, which is the one its door keeps, wherever the phone is. The returned
// date's UTC fields are that wall clock. The place's time zone answers across
// a daylight-saving change; its current offset, the fallback, does not.
export function onPlaceClock(ms, details) {
  if (details.timeZone) {
    try {
      const parts = Object.fromEntries(
        new Intl.DateTimeFormat("en-US", {
          timeZone: details.timeZone,
          hourCycle: "h23",
          year: "numeric",
          month: "numeric",
          day: "numeric",
          hour: "numeric",
          minute: "numeric",
        }).formatToParts(new Date(ms)).map((part) => [part.type, Number(part.value)])
      );
      return new Date(Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute));
    } catch {
      // A zone this browser does not know: the offset below is close enough.
    }
  }
  const offset = Number.isInteger(details.utcOffsetMinutes) ? details.utcOffsetMinutes : 0;
  return new Date(ms + offset * 60_000);
}

export function clockTime(date) {
  const hours = date.getUTCHours();
  const minutes = date.getUTCMinutes();
  const hour = hours % 12 || 12;
  return `${hour}${minutes ? `:${String(minutes).padStart(2, "0")}` : ""} ${hours < 12 ? "AM" : "PM"}`;
}

function dayDistance(from, to) {
  const day = (date) => Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Math.round((day(to) - day(from)) / 86_400_000);
}

// "Open until 9 PM", "Closed · opens tomorrow 11 AM": what the drawn sheet
// says about the door right now, or null when Google said nothing usable.
export function describeOpenStatus(details, now = Date.now()) {
  if (!details) return null;
  if (details.closedForGood) return { tone: "gone", text: "Closed for good" };
  const here = onPlaceClock(now, details);
  if (details.openNow === true) {
    if (!details.nextCloseTime) return { tone: "open", text: "Open now" };
    return { tone: "open", text: `Open until ${clockTime(onPlaceClock(Date.parse(details.nextCloseTime), details))}` };
  }
  if (details.openNow === false) {
    if (!details.nextOpenTime) return { tone: "closed", text: "Closed now" };
    const opens = onPlaceClock(Date.parse(details.nextOpenTime), details);
    const days = dayDistance(here, opens);
    const day = days <= 0 ? "" : days === 1 ? "tomorrow " : `${WEEKDAYS[opens.getUTCDay()]} `;
    return { tone: "closed", text: `Closed · opens ${day}${clockTime(opens)}` };
  }
  return null;
}
