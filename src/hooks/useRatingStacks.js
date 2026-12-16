import { useEffect, useMemo, useState } from "react";
import { RATING_LADDER, extractUsMovieRating, ratingLadderStep } from "../utils/movieRatings";

// How many of the bowl's titles sit on each step of the Rating ladder. It
// reads only the bowl's daily metadata cache, never TMDB: opening the filter
// is not worth a lookup per title. A title the cache does not hold yet is left
// out of the stacks rather than guessed; a hand-added one has no rating and
// stands over the ? with the unrated.
export default function useRatingStacks(movies, metadata, enabled) {
  const [result, setResult] = useState({ key: null, counts: null });
  const isMetadataPending = Boolean(metadata?.isMetadataPending);
  const isMetadataCached = metadata?.isMetadataCached;
  const fetchMovieDetails = metadata?.fetchMovieDetails;

  const rows = useMemo(
    () => (movies || []).filter((movie) => movie?.local_status !== "syncing"),
    [movies]
  );
  const key = useMemo(
    () => rows.map((movie) => `${movie.id}:${movie.tmdb_id}`).join(","),
    [rows]
  );

  useEffect(() => {
    if (!enabled || isMetadataPending || !isMetadataCached || !fetchMovieDetails) return undefined;
    let active = true;
    Promise.all(
      rows.map(async (movie) => {
        const tmdbId = Number(movie?.tmdb_id);
        if (!Number.isInteger(tmdbId) || tmdbId <= 0) return "unknown";
        if (!isMetadataCached(tmdbId)) return null;
        try {
          const step = ratingLadderStep(extractUsMovieRating(await fetchMovieDetails(tmdbId)));
          return step >= 0 ? RATING_LADDER[step] : "unknown";
        } catch {
          return null;
        }
      })
    ).then((ratings) => {
      if (!active) return;
      const counts = { unknown: 0 };
      RATING_LADDER.forEach((rating) => { counts[rating] = 0; });
      ratings.forEach((rating) => {
        if (rating) counts[rating] += 1;
      });
      setResult({ key, counts });
    });
    return () => {
      active = false;
    };
  }, [enabled, isMetadataPending, isMetadataCached, fetchMovieDetails, rows, key]);

  // The last answer stands while a new one is read, so the stacks do not
  // blink out when a movie is added with the sheet open.
  return result.counts;
}
