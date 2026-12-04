import { readAllRows } from "./readAllRows";
import { supabase } from "./supabase";
import { withOwnedService } from "../utils/ownedMovies";

const SAVE_ERROR = "Could not save that. Please try again.";
// A marks read that hangs must not hold every provider answer with it: past
// this, the page goes on as though nothing were marked, which is the app as it
// was before marks existed.
const LOAD_WAIT_MS = 4000;

// The signed-in person's marked movies, read once per account and shared by
// every surface, so a mark made on one sheet counts in the draw on the next.
const store = {
  userId: undefined,
  ids: new Set(),
  loading: null,
  version: 0,
  // Bumped whenever the store is forgotten, so a read started for the account
  // before cannot land after it and hand its marks to the next one.
  generation: 0,
  // Marks set here while a read is out, which the read's older snapshot must
  // not undo when it lands.
  edits: new Map(),
};
const listeners = new Set();
const servicesListeners = new Set();
let watchingAuth = false;
// Who the last auth event said was signed in; undefined before the first.
let authUserId;

function notify() {
  store.version += 1;
  listeners.forEach((listener) => listener());
}

function forget() {
  store.generation += 1;
  store.userId = undefined;
  store.ids = new Set();
  store.loading = null;
  store.edits = new Map();
  notify();
}

function watchAuth() {
  if (watchingAuth) return;
  watchingAuth = true;
  try {
    // Another account's marks are not this one's: forget them on any change
    // of who is signed in, and read again the next time they are asked for.
    supabase.auth.onAuthStateChange?.((_event, session) => {
      const userId = session?.user?.id ?? null;
      const previous = authUserId;
      authUserId = userId;
      // The first event only says who was already signed in (Supabase sends
      // INITIAL_SESSION once a listener is added): a read under way is that
      // account's, so it stands unless a different account already loaded.
      if (previous === undefined) {
        if (store.userId === undefined || store.userId === userId) return;
      } else if (previous === userId) {
        return;
      }
      forget();
      // Screens already showing marks read the new account's straight away.
      if (listeners.size > 0) loadOwnedMovies();
    });
  } catch {
    // No auth events means no account switch to notice; marks still load.
  }
}

async function readOwnedMovies() {
  const { data: authData } = await supabase.auth.getSession();
  const userId = authData?.session?.user?.id ?? null;
  if (!userId) return { userId: null, ids: new Set() };

  const { data, error } = await readAllRows(() => supabase
    .from("user_owned_movies")
    .select("tmdb_id")
    .order("tmdb_id", { ascending: true }));
  if (error) throw error;
  return { userId, ids: new Set((data || []).map((row) => Number(row.tmdb_id))) };
}

function startRead() {
  const generation = store.generation;
  const read = readOwnedMovies()
    .then(({ userId, ids }) => {
      if (generation !== store.generation) return undefined;
      // Signed in as someone else while this read was out, before any change
      // of account could be noticed: read again for whoever it is now.
      if (authUserId !== undefined && authUserId !== userId) {
        store.generation += 1;
        store.edits = new Map();
        return startRead();
      }
      store.edits.forEach((owned, id) => {
        if (owned) ids.add(id);
        else ids.delete(id);
      });
      store.edits = new Map();
      store.userId = userId;
      store.ids = ids;
      notify();
      return undefined;
    })
    .catch((error) => {
      console.error("[ownedMovies] Failed to load your marked movies", error);
      if (generation === store.generation) store.loading = null;
    });
  // A restarted read has already put itself here; this one only fills an
  // empty slot.
  if (generation === store.generation) store.loading = read;
  return read;
}

/**
 * Resolves once this account's marks are known. A failed or slow read
 * resolves too, with nothing marked: a mark that cannot be read leaves the
 * movie where the services alone put it, never blocks the page.
 */
export function loadOwnedMovies() {
  watchAuth();
  if (store.userId !== undefined) return Promise.resolve();
  if (!store.loading) startRead();
  let timer;
  return Promise.race([
    store.loading,
    new Promise((resolve) => { timer = setTimeout(resolve, LOAD_WAIT_MS); }),
  ]).finally(() => clearTimeout(timer));
}

export function isMovieOwned(tmdbId) {
  const id = Number(tmdbId);
  return Number.isInteger(id) && id > 0 && store.ids.has(id);
}

export function subscribeOwnedMovies(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Hears your services list as the database saved it after a mark, which the
// first mark changes by adding "I have it".
export function subscribeOwnedServicesSaved(listener) {
  servicesListeners.add(listener);
  return () => servicesListeners.delete(listener);
}

export function getOwnedMoviesVersion() {
  return store.version;
}

/** Lays this account's mark, if any, over a movie's provider data. */
export async function withOwnedMovie(tmdbId, providerData) {
  await loadOwnedMovies();
  return withOwnedService(providerData, isMovieOwned(tmdbId));
}

/**
 * Marks or unmarks a movie as one you have. Shown at once and put back if
 * the save fails. Resolves to `{ ok, services, message }`, where `services` is
 * your saved list after the save: the first mark adds "I have it" to it.
 */
export async function setMovieOwned(tmdbId, owned) {
  const id = Number(tmdbId);
  if (!Number.isInteger(id) || id <= 0) return { ok: false, message: SAVE_ERROR };

  await loadOwnedMovies();
  const generation = store.generation;
  const wasOwned = store.ids.has(id);
  const apply = (value) => {
    // A save that outlives its account must not touch the next one's marks.
    if (generation !== store.generation) return;
    const next = new Set(store.ids);
    if (value) next.add(id);
    else next.delete(id);
    store.ids = next;
    if (store.userId === undefined) store.edits.set(id, value);
    notify();
  };
  apply(Boolean(owned));

  try {
    const { data, error } = await supabase.rpc("set_my_movie_owned", {
      p_tmdb_id: id,
      p_owned: Boolean(owned),
    });
    if (error) throw error;
    const services = Array.isArray(data) ? data : null;
    if (services && generation === store.generation) {
      servicesListeners.forEach((listener) => listener(services));
    }
    return { ok: true, services };
  } catch (error) {
    console.error("[ownedMovies] Failed to save a marked movie", error);
    apply(wasOwned);
    return { ok: false, message: SAVE_ERROR };
  }
}

// Tests only: forget the account and its marks.
export function resetOwnedMovies() {
  authUserId = undefined;
  forget();
}
