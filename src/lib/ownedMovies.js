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
  // TMDB id -> where the copy is, or null for a mark that does not say.
  copies: new Map(),
  loading: null,
  version: 0,
  // Bumped whenever the store is forgotten, so a read started for the account
  // before cannot land after it and hand its marks to the next one.
  generation: 0,
  // Marks set here while a read is out, which the read's older snapshot must
  // not undo when it lands. Each is laid over the read in the order made.
  edits: [],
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
  store.copies = new Map();
  store.loading = null;
  store.edits = [];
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
  if (!userId) return { userId: null, copies: new Map() };

  const { data, error } = await readAllRows(() => supabase
    .from("user_owned_movies")
    .select("tmdb_id, place")
    .order("tmdb_id", { ascending: true }));
  if (error) throw error;
  return { userId, copies: new Map((data || []).map((row) => [Number(row.tmdb_id), row.place ?? null])) };
}

function startRead() {
  const generation = store.generation;
  const read = readOwnedMovies()
    .then(({ userId, copies }) => {
      if (generation !== store.generation) return undefined;
      // Signed in as someone else while this read was out, before any change
      // of account could be noticed: read again for whoever it is now.
      if (authUserId !== undefined && authUserId !== userId) {
        store.generation += 1;
        store.edits = [];
        return startRead();
      }
      store.edits.forEach((edit) => edit(copies));
      store.edits = [];
      store.userId = userId;
      store.copies = copies;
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
  return Number.isInteger(id) && id > 0 && store.copies.has(id);
}

/** Where your copy of a movie is, or null when it is unmarked or unsaid. */
export function getCopyPlace(tmdbId) {
  return store.copies.get(Number(tmdbId)) ?? null;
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

// Makes one change to a movie's mark: shown at once, saved, and put back if
// the save fails.
async function saveCopy(tmdbId, edit, rpcName, args) {
  const id = Number(tmdbId);
  if (!Number.isInteger(id) || id <= 0) return { ok: false, message: SAVE_ERROR };

  await loadOwnedMovies();
  const generation = store.generation;
  const wasOwned = store.copies.has(id);
  const previousPlace = store.copies.get(id);
  const apply = (change) => {
    const next = new Map(store.copies);
    change(next);
    store.copies = next;
    notify();
  };
  const made = (copies) => edit(copies, id);
  if (store.userId === undefined) store.edits.push(made);
  apply(made);

  try {
    const { data, error } = await supabase.rpc(rpcName, { p_tmdb_id: id, ...args });
    if (error) throw error;
    const services = Array.isArray(data) ? data : null;
    if (services && generation === store.generation) {
      servicesListeners.forEach((listener) => listener(services));
    }
    return { ok: true, services };
  } catch (error) {
    console.error("[ownedMovies] Failed to save a marked movie", error);
    // A save that outlives its account must not touch the next one's marks.
    if (generation === store.generation) {
      // A read still out brings back the truth, as long as this is not laid
      // over it.
      store.edits = store.edits.filter((change) => change !== made);
      apply((copies) => {
        if (wasOwned) copies.set(id, previousPlace);
        else copies.delete(id);
      });
    }
    return { ok: false, message: SAVE_ERROR };
  }
}

/**
 * Marks or unmarks a movie as one you have. Shown at once and put back if
 * the save fails. Resolves to `{ ok, services, message }`, where `services` is
 * your saved list after the save: the first mark adds "I have it" to it.
 */
export function setMovieOwned(tmdbId, owned) {
  return saveCopy(tmdbId, (copies, id) => {
    if (!owned) copies.delete(id);
    // Marking again never forgets where the copy is, as in the database.
    else if (!copies.has(id)) copies.set(id, null);
  }, "set_my_movie_owned", { p_owned: Boolean(owned) });
}

/** Says where your copy is, by COPY_PLACES id; null takes the answer back. */
export function setCopyPlace(tmdbId, place) {
  return saveCopy(tmdbId, (copies, id) => {
    if (place || copies.has(id)) copies.set(id, place || null);
  }, "set_my_movie_copy_place", { p_place: place || null });
}

// Tests only: forget the account and its marks.
export function resetOwnedMovies() {
  authUserId = undefined;
  forget();
}
