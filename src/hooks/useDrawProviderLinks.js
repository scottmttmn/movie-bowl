import { useCallback, useEffect, useState } from "react";
import { fetchProviderLinks } from "../lib/providerLinks";
import { fetchTitleDepartures } from "../lib/titleDepartures";
import { normalizeStreamingServices } from "../utils/streamingServices";
import { matchDepartureServices } from "../utils/titleDepartures";

// Watchmode's links come first. Movie of the Night's, read through the
// departure lookup, fill in the services Watchmode does not track -- Kanopy
// above all -- and cost nothing more when the notice already asked.
export default function useDrawProviderLinks(bowlId, movie, userServices) {
  const [request, setRequest] = useState(null);
  const [result, setResult] = useState(null);
  const tmdbId = Number(movie?.tmdb_id ?? request?.tmdbId);
  const startLookup = useCallback((drawn) => {
    setResult(null);
    setRequest({ tmdbId: drawn?.tmdb_id ?? null });
  }, []);
  const servicesKey = normalizeStreamingServices(userServices).sort().join("|");

  useEffect(() => {
    if (!Number.isSafeInteger(tmdbId) || tmdbId <= 0) return;
    let cancelled = false;
    const services = servicesKey ? servicesKey.split("|") : [];
    // Each answer lands on its own, so a slow departure lookup never holds
    // back a Watchmode link that is ready, or the auto-start it allows.
    const settle = (key, links) => {
      if (cancelled) return;
      setResult((current) => ({
        ...(current?.bowlId === bowlId && current?.tmdbId === tmdbId ? current : {}),
        bowlId,
        tmdbId,
        [key]: Array.isArray(links) ? links : [],
      }));
    };
    fetchProviderLinks(tmdbId, bowlId).then(({ links }) => settle("watchmode", links));
    if (matchDepartureServices(services, services).length > 0) {
      fetchTitleDepartures(tmdbId, servicesKey, { bowlId }).then(
        ({ links }) => settle("titleLinks", links),
        () => settle("titleLinks", [])
      );
    }
    return () => { cancelled = true; };
  }, [bowlId, tmdbId, request, servicesKey]);

  return {
    startLookup,
    providerLinks: result?.bowlId === bowlId && result?.tmdbId === Number(movie?.tmdb_id)
      ? [...(result.watchmode || []), ...(result.titleLinks || [])] : [],
  };
}
