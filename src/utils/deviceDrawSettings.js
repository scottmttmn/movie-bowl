import {
  RUNTIME_FILTER_MAX_MINUTES,
  clampTheaterTrailerCount,
  normalizeDefaultDrawSettings,
  THEATER_TRAILER_COUNT_OPTIONS,
} from "./drawSettings";

// Still says `tv` because televisions are already storing under it. The module
// generalised from one surface to every device; the key cannot follow without
// every television silently forgetting what someone set in its room, and a
// migration to rename it would be more code than the name is worth.
const STORAGE_PREFIX = "movie-bowl:tv:draw-settings";

// Only these may diverge on a device, and the list is short on purpose: a
// surface shows what the room can decide, not everything the account can.
// Genres are missing because they have no control a D-pad can work. The
// longest length is here because the TV's length button steps through a few
// fixed limits, and only those may be stored; the shortest length stays with
// the account. Streaming services and the draw method are missing because
// neither describes the room -- one is what the account subscribes to, the
// other is the bowl owner's choice. The includeUnknown* escapes left when their rows did: they are worth
// having where you can see the filter they escape, which is the phone.
//
// A pointer and a keyboard dissolve the D-pad half of that argument but not the
// rest, so the list gets a fresh answer when a surface actually asks for one
// rather than a rename now.
//
// Dropping a name here also retires whatever a device already stored under it,
// because readDeviceSettingsOverrides filters against this list. That matters:
// an override with no control left would keep narrowing the draw with nothing
// on screen to explain it or turn it off.

// The TV length button's steps: no limit, two, two and a half, three hours.
export const DEVICE_LENGTH_LIMITS = [RUNTIME_FILTER_MAX_MINUTES, 120, 150, 180];

export const DEVICE_OVERRIDABLE_SETTINGS = [
  "prioritizeStreaming",
  "useStreamingRank",
  "theaterModeEnabled",
  "theaterTrailerCount",
  "runtimeMaxMinutes",
];

// Each name carries what a stored value may be, because the list is no longer
// all booleans: the preview count moved onto the ticket, so it diverges per
// device like the switch beside it. A stored value that does not pass is
// dropped rather than clamped -- hand-edited storage is not a preference.
const OVERRIDABLE = new Map([
  ["prioritizeStreaming", (value) => typeof value === "boolean"],
  ["useStreamingRank", (value) => typeof value === "boolean"],
  ["theaterModeEnabled", (value) => typeof value === "boolean"],
  ["theaterTrailerCount", (value) => THEATER_TRAILER_COUNT_OPTIONS.includes(value)],
  ["runtimeMaxMinutes", (value) => DEVICE_LENGTH_LIMITS.includes(value)],
]);

function isStorableOverride(name, value) {
  return OVERRIDABLE.get(name)?.(value) === true;
}

// Frozen and module-level so a caller passing nothing hands the same object
// every render, which keeps the merge memoizable.
export const NO_SURFACE_DEFAULTS = Object.freeze({});

// The phone and laptop decline to inherit theater mode, because enabling it
// meant enabling it for a television. Every other setting still follows the
// account here; the switch under the draw button is how this device says yes.
export const WEB_SURFACE_DEFAULTS = Object.freeze({ theaterModeEnabled: false });

function getStorage() {
  try {
    return window.localStorage;
  } catch {
    // Some Android WebView configurations throw on the accessor itself.
    return null;
  }
}

// Keyed by account because a device is signed in as somebody. Two people
// sharing one set should not inherit each other's overrides, and the key is not
// a secret -- it never leaves the device.
function storageKey(userId) {
  return userId ? `${STORAGE_PREFIX}:${userId}` : null;
}

/**
 * Only the settings someone actually changed on this device, never a snapshot
 * of all of them. A snapshot would freeze everything at the first change, so a
 * later phone edit would appear to do nothing with no way to see why. A patch
 * lets a setting the device has no opinion about keep following the account.
 */
export function readDeviceSettingsOverrides(userId) {
  const storage = getStorage();
  const key = storageKey(userId);
  if (!storage || !key) return {};

  try {
    const stored = JSON.parse(storage.getItem(key) || "null");
    if (!stored || typeof stored !== "object") return {};

    return Object.fromEntries(
      Object.entries(stored).filter(([name, value]) => isStorableOverride(name, value))
    );
  } catch {
    // Unreadable storage means this device simply has no opinions yet.
    return {};
  }
}

export function writeDeviceSettingsOverrides(userId, overrides) {
  const storage = getStorage();
  const key = storageKey(userId);
  if (!storage || !key) return false;

  const clean = Object.fromEntries(
    Object.entries(overrides || {}).filter(([name, value]) => isStorableOverride(name, value))
  );

  try {
    if (Object.keys(clean).length === 0) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(clean));
    return true;
  } catch {
    // The preference is lost, not the screen. The draw still runs on the
    // account settings, which is what it did before this feature existed.
    return false;
  }
}

export function clearDeviceSettingsOverrides(userId) {
  return writeDeviceSettingsOverrides(userId, {});
}

/**
 * The account settings as one device sees them, run through the same normalizer
 * the phone uses so a stale or hand-edited value cannot reach the draw.
 *
 * Three layers, and the order is the whole design. `surfaceDefaults` sits
 * *between* the account and the device rather than beneath everything: it is
 * how a surface declines to inherit an account setting that does not mean the
 * same thing there. The web reads `theaterModeEnabled` that way -- someone who
 * enabled theater mode enabled it for a television, so a laptop starts off and
 * its switch is how you arm it -- while the television passes nothing and falls
 * through to the account as it always has. A device override still wins over
 * both, because it is the one layer someone set on the device in front of them.
 */
export function mergeDeviceDrawSettings(
  accountSettings,
  overrides,
  surfaceDefaults = NO_SURFACE_DEFAULTS
) {
  // The preview count is the one setting with no account layer under it, so it
  // is resolved from the device side alone and rides outside the account
  // normalizer, which drops it. A profile edited before the count moved onto
  // the ticket still carries a number; inheriting it would run a device on a
  // value with no control anywhere to see or change it. Clamping here keeps
  // the guarantee the normalizer gives everything else -- nothing stale or
  // hand-edited reaches the draw -- and a device with no opinion of its own
  // lands on DEFAULT_THEATER_TRAILER_COUNT.
  const deviceOnly = { ...(surfaceDefaults || {}), ...(overrides || {}) };
  const layered = {
    ...(accountSettings || {}),
    ...(surfaceDefaults || {}),
    ...(overrides || {}),
  };
  // A TV limit shorter than the account's shortest length would hand the
  // normalizer an upside-down range, which it fixes by swapping the ends:
  // the draw would quietly let in films below the account's minimum. The
  // account's range wins until the button is pressed again.
  const accountMin = Number(accountSettings?.runtimeMinMinutes) || 0;
  if (Object.prototype.hasOwnProperty.call(overrides || {}, "runtimeMaxMinutes") && overrides.runtimeMaxMinutes < accountMin) {
    layered.runtimeMaxMinutes = accountSettings?.runtimeMaxMinutes;
  }

  return {
    ...normalizeDefaultDrawSettings(layered),
    theaterTrailerCount: clampTheaterTrailerCount(deviceOnly.theaterTrailerCount),
  };
}
