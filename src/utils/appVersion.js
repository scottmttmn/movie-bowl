// Knowing whether this tab is still running the deployed build.
//
// A deploy replaces the whole hashed bundle. A tab that was already open keeps
// running the old entry chunk, and the lazy chunks it still expects are gone
// from the CDN -- so the next route it loads throws and the app renders nothing
// until someone refreshes by hand. Everything here exists so the app can notice
// that and fix itself: a build id to compare against, a way to read the
// deployed one, and a reload that can only fire once per window so a genuinely
// broken build cannot turn into a refresh loop.

import { isOffline } from "./networkErrors";
import { isPageUnloading } from "./pageLifecycle";

// Injected by vite.config.js. Anything that skips `define` (tests, an unbuilt
// runtime) falls back to a constant, which simply reads as "never stale".
export const APP_BUILD_ID =
  typeof __APP_BUILD_ID__ === "string" ? __APP_BUILD_ID__ : "development";

export const VERSION_MANIFEST_URL = "/version.json";

// Only a real build publishes the manifest. The dev server replaces code with
// HMR instead, and asking it for a file that does not exist would put a 404 in
// everyone's console for a check that has nothing to report.
export const CAN_CHECK_FOR_UPDATES = import.meta.env.PROD;

// One reload is enough to pick up a new deploy. Anything sooner than this is a
// second failure, not a second deploy, so it gets the visible fallback instead.
const RELOAD_GUARD_KEY = "movie-bowl:build-reload";
const RELOAD_GUARD_MS = 60000;

// What the browsers say when a dynamic import cannot be fetched. Each engine
// words it differently, and a missing chunk on Vercel 404s rather than being
// rewritten to index.html, so the MIME-type phrasings only show up behind a
// proxy that answers with HTML.
const STALE_CHUNK_MESSAGE_FRAGMENTS = [
  "failed to fetch dynamically imported module",
  "error loading dynamically imported module",
  "importing a module script failed",
  "unable to preload css",
  "is not a valid javascript mime type",
  "expected a javascript module script",
];

function getSessionStorage() {
  try {
    return window.sessionStorage;
  } catch {
    // The app still works without storage; it just cannot reload unattended.
    return null;
  }
}

// Reads the id the CDN is currently serving. Failures are expected -- the
// device may be offline or the file may not exist on an older deploy -- and an
// empty answer means "cannot tell", never "out of date".
export async function fetchDeployedBuildId(fetchImpl) {
  const doFetch = fetchImpl || globalThis.fetch;
  if (typeof doFetch !== "function") return "";

  try {
    // Both the query param and the header: mobile browsers have been known to
    // serve a cached manifest despite no-store, which would hide every deploy.
    const response = await doFetch(`${VERSION_MANIFEST_URL}?t=${Date.now()}`, {
      cache: "no-store",
      headers: { accept: "application/json" },
    });
    if (!response?.ok) return "";

    const payload = await response.json();
    return typeof payload?.buildId === "string" ? payload.buildId : "";
  } catch {
    return "";
  }
}

export function isNewBuildId(deployedBuildId, currentBuildId = APP_BUILD_ID) {
  if (!deployedBuildId || !currentBuildId) return false;
  return deployedBuildId !== currentBuildId;
}

// A page that is navigating away has its in-flight imports cancelled, and
// Safari reports each one as "Importing a module script failed" -- the same
// words as a chunk a deploy removed. Reloading then brings back the page being
// left and cancels the navigation. Safari cancels them as the navigation
// starts, before `pagehide`, so `beforeunload` marks the start too. That one
// can still be called off (useAutosave asks), so its mark fades after a
// moment; a page that stays is still here to recover by then.
const LEAVING_GRACE_MS = 1500;
let leavingSince = 0;
if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", () => {
    leavingSince = Date.now();
  });
}

function isPageLeaving() {
  return isPageUnloading() || (leavingSince > 0 && Date.now() - leavingSince < LEAVING_GRACE_MS);
}

export function isStaleChunkError(error) {
  if (!error || isPageLeaving()) return false;

  // Offline produces the same failure, and reloading there trades a broken
  // route for the browser's own error page. Let the offline banner have it.
  if (isOffline()) return false;

  const text = `${error?.message ?? ""} ${error?.name ?? ""}`.toLowerCase();
  return STALE_CHUNK_MESSAGE_FRAGMENTS.some((fragment) => text.includes(fragment));
}

// A reload is only a fix if the browser asks the server again. Every file
// under /assets/ is served "immutable" for a year, and a 404 for one of them
// can be stored the same way -- which is what happened on November 5, when a
// tab opened mid-deploy asked for the new chunks a moment before they were
// served, and every reload after that replayed the saved 404 until a hard
// reload. So before reloading, ask again for each asset this page failed to
// get, with the cache bypassed; the fresh answer replaces the stored one.
const ASSET_REFRESH_TIMEOUT_MS = 3000;
const ASSET_URL_PATTERN = /https?:\/\/[^\s"')]+\/assets\/[^\s"')]+/gi;

function isOwnAssetUrl(url, origin) {
  try {
    const parsed = new URL(url, origin);
    return parsed.origin === origin && parsed.pathname.startsWith("/assets/");
  } catch {
    return false;
  }
}

// Which /assets/ files to ask for again: any the error names, plus any the
// page recorded as failing. Safari reports neither a URL in the message nor a
// response status, so there every asset the page loaded is asked for again --
// a few dozen small requests, on a path that runs at most once a minute.
export function findFailedAssetUrls(options = {}) {
  const origin = options.origin ?? globalThis.location?.origin ?? "";
  const urls = new Set();

  const message = String(options.error?.message ?? "");
  for (const match of message.match(ASSET_URL_PATTERN) || []) {
    if (isOwnAssetUrl(match, origin)) urls.add(match);
  }

  let entries = options.entries;
  if (!entries) {
    try {
      entries = globalThis.performance?.getEntriesByType?.("resource") ?? [];
    } catch {
      entries = [];
    }
  }
  for (const entry of entries) {
    if (!isOwnAssetUrl(entry?.name, origin)) continue;
    const status = entry.responseStatus;
    if (typeof status !== "number" || status === 0 || status >= 400) urls.add(entry.name);
  }

  return [...urls];
}

// Never rejects and never takes longer than the timeout: whatever it manages
// to refresh, the reload still happens.
export async function refreshFailedAssets(options = {}) {
  const doFetch = options.fetchImpl || globalThis.fetch;
  if (typeof doFetch !== "function") return;

  const urls = findFailedAssetUrls(options);
  if (!urls.length) return;

  const refreshes = Promise.allSettled(
    // Read each body through: the cache stores a response only once it has
    // all of it, and navigating away mid-download would cancel that.
    urls.map(async (url) => {
      const response = await doFetch(url, { cache: "reload" });
      await response?.arrayBuffer?.();
    })
  );
  const timeout = new Promise((done) =>
    setTimeout(done, options.timeoutMs ?? ASSET_REFRESH_TIMEOUT_MS)
  );
  await Promise.race([refreshes, timeout]);
}

// The reload behind every recovery, including the error screen's button.
export function reloadWithFreshAssets(error) {
  return refreshFailedAssets({ error }).finally(() => window.location.reload());
}

// Reloads at most once per guard window. Returns whether a reload was started,
// so callers can fall back to asking the user when it was not.
export function reloadForNewBuild(options = {}) {
  const now = options.now ?? Date.now();
  const storage = "storage" in options ? options.storage : getSessionStorage();
  const reload = options.reload ?? (() => reloadWithFreshAssets(options.error));

  // Without storage there is no way to tell a first attempt from a loop, so
  // stay put and let the visible fallback ask the user instead.
  if (!storage) return false;

  let lastAttempt = 0;
  try {
    lastAttempt = Number(storage.getItem(RELOAD_GUARD_KEY)) || 0;
  } catch {
    return false;
  }

  // A `lastAttempt` in the future means the clock moved, not that we just
  // reloaded, so it must not block recovery forever.
  if (lastAttempt && now >= lastAttempt && now - lastAttempt < RELOAD_GUARD_MS) {
    return false;
  }

  try {
    storage.setItem(RELOAD_GUARD_KEY, String(now));
  } catch {
    return false;
  }

  reload();
  return true;
}

// The failed-import path: reload only when the failure looks like a chunk the
// deploy moved out from under us.
export function recoverFromStaleChunkError(error, options) {
  return isStaleChunkError(error) && reloadForNewBuild({ error, ...options });
}
