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
    const titleLinks = matchDepartureServices(services, services).length > 0
      ? fetchTitleDepartures(tmdbId, servicesKey, { bowlId }).then(
        ({ links }) => (Array.isArray(links) ? links : []),
        () => []
      )
      : Promise.resolve([]);
    Promise.all([fetchProviderLinks(tmdbId, bowlId), titleLinks]).then(([{ links }, extra]) => {
      if (!cancelled) setResult({ bowlId, tmdbId, links: [...(links || []), ...extra] });
    });
    return () => { cancelled = true; };
  }, [bowlId, tmdbId, request, servicesKey]);

  return {
    startLookup,
    providerLinks: result?.bowlId === bowlId && result?.tmdbId === Number(movie?.tmdb_id)
      ? result.links : [],
  };
}
