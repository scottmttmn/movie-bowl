import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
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
