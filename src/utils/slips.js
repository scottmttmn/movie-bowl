// Anything bowls: paper slips that draw whatever was written on them
// (output/designs/anything-bowls.md). A slip has no TMDB id, a tag (stored in
// bowl_movies.cuisine, where restaurant bowls once filed a cuisine) and an
// optional link.

export const BOWL_KINDS = Object.freeze({ movies: "movies", anything: "anything" });

// An anything bowl wears one of these on its badge and its slips. The
// database only checks the length, so a newer list never breaks an older one.
export const ANYTHING_EMOJI = Object.freeze(["✨", "\u{1F4A1}", "\u{1F3B2}", "\u{1F37D}️", "\u{1F4DA}", "\u{1F9F9}", "\u{1F3D5}️", "\u{1F3A8}"]);
export const DEFAULT_ANYTHING_EMOJI = ANYTHING_EMOJI[0];
export const MAX_BOWL_EMOJI_LENGTH = 16;

export function normalizeBowlEmoji(value) {
  const emoji = String(value ?? "").trim();
  return emoji && emoji.length <= MAX_BOWL_EMOJI_LENGTH ? emoji : DEFAULT_ANYTHING_EMOJI;
}

// Mirrors the database's checks, so the sheet refuses what the table would.
export const MAX_SLIP_NAME_LENGTH = 120;
export const MAX_TAG_LENGTH = 40;

export function normalizeBowlKind(kind) {
  return kind === BOWL_KINDS.anything ? kind : BOWL_KINDS.movies;
}

// Paper slips rather than movies: no poster, no TMDB, no streaming, no
// theater, no Watch History, and left out of the TV and solo draw.
export function isSlipKind(kind) {
  return normalizeBowlKind(kind) === BOWL_KINDS.anything;
}

// A slip's tag is what the filter leaves in or out. A slip without one is
// filed under Other.
export const OTHER_TAG = "Other";

export function normalizeTag(value) {
  const tag = String(value ?? "").trim().replace(/\s+/g, " ");
  return tag ? tag.slice(0, MAX_TAG_LENGTH) : null;
}

function getTagKey(slip) {
  return normalizeTag(slip?.cuisine) || OTHER_TAG;
}

// The chips the filter offers: the tags this bowl actually holds,
// alphabetically, and Other last.
export function getTagChoices(slips) {
  const present = new Set((Array.isArray(slips) ? slips : []).map(getTagKey));
  const own = [...present].filter((key) => key !== OTHER_TAG).sort((a, b) => a.localeCompare(b));
  return present.has(OTHER_TAG) ? [...own, OTHER_TAG] : own;
}

// The tags an anything bowl's add sheet offers: every tag on its slips,
// drawn ones included, so a tag outlives its last slip in the bowl.
export function getBowlTags(slips) {
  const tags = new Set();
  (Array.isArray(slips) ? slips : []).forEach((slip) => {
    const tag = normalizeTag(slip?.cuisine);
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

// The filter is what is left out, so a tag added to the bowl later is in the
// draw until someone says otherwise.
export function filterSlipsByTag(slips, tagFilter) {
  const list = Array.isArray(slips) ? slips : [];
  const excluded = new Set(tagFilter?.excluded || []);
  if (excluded.size === 0) return list;
  return list.filter((slip) => !excluded.has(getTagKey(slip)));
}

// Every bowl-wide word that names what the bowl holds, in one place, so an
// anything bowl never reads "movie" and a movie bowl never changes.
const WORDS = {
  movies: {
    one: "movie", many: "movies", mine: "My Movies", drawn: "Watched",
    add: "Add a movie", addFirst: "Add your first movie", reveal: "Reveal a movie?", revealAction: "Reveal Movie",
    empty: "You have no movies in this section.",
  },
  anything: {
    one: "slip", many: "slips", mine: "My Slips", drawn: "Drawn",
    add: "Add a slip", addFirst: "Add your first slip", reveal: "Reveal a slip?", revealAction: "Reveal",
    empty: "You have no slips in this section.",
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
  // title is a slip in an anything bowl.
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
