import { getContributorBucketKey } from "./drawBuckets.js";

export const DEFAULT_DRAW_METHOD = "person_first";

// Selection runs on both raw bowl_movies rows and the { movie, providers }
// wrappers the streaming-priority path builds, so every method unwraps first.
function getMovieFromItem(item) {
  return item?.movie || item;
}

function pickUniform(items, randomFn) {
  const index = Math.floor(randomFn() * items.length);
  return items[index];
}

// People's piles, keyed by contributor.
function groupByContributor(items) {
  const buckets = new Map();

  items.forEach((item) => {
    const bucketKey = getContributorBucketKey(getMovieFromItem(item));
    if (!buckets.has(bucketKey)) buckets.set(bucketKey, []);
    buckets.get(bucketKey).push(item);
  });

  return Array.from(buckets.values());
}

// A person, uniformly, then a title from their pile, the pin first.
function pickPersonFirst(pool, randomFn) {
  const bucket = pickUniform(groupByContributor(pool), randomFn);
  return bucket.find((item) => getMovieFromItem(item)?.is_pinned) || pickUniform(bucket, randomFn);
}

const PERSON_FIRST = {
  id: "person_first",
  label: "Person-first",
  tvLabel: "Person-first random draw",
  description:
    "Picks a person at random, then one of their movies. Everyone is equally likely, no matter how many movies they added.",
  // Steps rather than a paragraph: the mechanism is two ordered choices, and
  // showing them as two makes the promise legible without spelling it out --
  // favorites appear only under step two, so they visibly cannot change who is
  // picked. Each step leads with an icon; the note is a phrase, never a sentence.
  steps: [
    { icon: "person", title: "Random person", note: "equal odds" },
    { icon: "favorite", title: "One of their movies", note: "favorite first" },
  ],
  // Equal odds are a promise about people, so a filter that removes everything
  // one person added quietly removes them from the draw. Say so.
  // What the reveal says while the draw is still in flight, before it knows who
  // or what it landed on.
  revealPending: "Picking a person at random",
  bucketsByContributor: true,
  reachCaveat: "",
  honorsPin: true,
  selectionMode: "client",
  pick(pool, { randomFn = Math.random } = {}) {
    return pickPersonFirst(pool, randomFn);
  },
};

const TITLE_FIRST = {
  id: "title_first",
  label: "Title-first",
  tvLabel: "Title-first random draw",
  description:
    "Picks a title at random from the whole bowl.",
  steps: [
    { icon: "slip", title: "Random movie", note: "more movies, more chances" },
  ],
  revealPending: "Picking one title from the whole bowl",
  bucketsByContributor: false,
  reachCaveat: "",
  honorsPin: false,
  pinNote: "This bowl draws title-first, so favorites don't change anything here.",
  selectionMode: "client",
  pick(pool, { randomFn = Math.random } = {}) {
    return pickUniform(pool, randomFn);
  },
};

const ROTATION = {
  id: "rotation",
  label: "Rotation",
  tvLabel: "Contributor rotation",
  description:
    "Picks whoever has waited longest, then randomly chooses one of their eligible movies.",
  steps: [
    { icon: "turns", title: "People take turns" },
    { icon: "favorite", title: "One of their movies", note: "favorite first" },
  ],
  revealPending: "Finding whoever has waited longest",
  bucketsByContributor: true,
  reachCaveat: "They rejoin when one of their movies is eligible again.",
  honorsPin: true,
  selectionMode: "server_rotation",
};

const DRAW_METHODS = {
  [PERSON_FIRST.id]: PERSON_FIRST,
  [TITLE_FIRST.id]: TITLE_FIRST,
  [ROTATION.id]: ROTATION,
};

// Display order for the Bowl Settings control; the default leads.
export const DRAW_METHOD_OPTIONS = [PERSON_FIRST, TITLE_FIRST, ROTATION];

// A bowl row written by a newer deploy must not break an older client still
// open in someone's tab, so anything unrecognized reads as the default.
export function normalizeDrawMethod(value) {
  const key = String(value ?? "").trim();
  return Object.prototype.hasOwnProperty.call(DRAW_METHODS, key) ? key : DEFAULT_DRAW_METHOD;
}

export function getDrawMethod(value) {
  return DRAW_METHODS[normalizeDrawMethod(value)];
}
