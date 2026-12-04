import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { withOwnedProviderNames } from "../utils/ownedMovies";
import {
  getOwnedMoviesVersion,
  isMovieOwned,
  loadOwnedMovies,
  setMovieOwned,
  subscribeOwnedMovies,
} from "../lib/ownedMovies";

/**
 * Changes whenever a mark is made, taken off or first read. A readout that
 * counts by your services keys on it, so marking a movie moves the count the
 * way adding a service does.
 */
export function useOwnedMoviesVersion() {
  useEffect(() => {
    loadOwnedMovies();
  }, []);
  return useSyncExternalStore(subscribeOwnedMovies, getOwnedMoviesVersion);
}

/** Whether you have one movie, and the toggle for it. */
export default function useOwnedMovie(tmdbId) {
  useOwnedMoviesVersion();
  const owned = isMovieOwned(tmdbId);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const toggle = useCallback(async () => {
    if (isSaving) return;
    setIsSaving(true);
    setError("");
    const result = await setMovieOwned(tmdbId, !isMovieOwned(tmdbId));
    setIsSaving(false);
    if (!result.ok) setError(result.message);
  }, [isSaving, tmdbId]);

  return { owned, toggle, isSaving, error };
}

/**
 * A movie's provider names with your mark as it is now, for a sheet that stays
 * open while the mark is pressed: the drawn movie's own list is a snapshot.
 */
export function useLiveOwnedProviders(tmdbId, providers) {
  const version = useOwnedMoviesVersion();
  const id = Number(tmdbId);
  const owned = Number.isInteger(id) && id > 0 && isMovieOwned(id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => withOwnedProviderNames(providers, owned), [providers, owned, version]);
}
