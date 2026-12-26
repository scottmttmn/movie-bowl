import { useCallback, useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import ScreenLoading from "../components/ScreenLoading";
import useUserBowls from "../hooks/useUserBowls";

// state rides along to the home bowl; /quick-add uses it to open the add sheet.
export default function HomeRedirect({ state = null }) {
  const { error: contextError, refresh } = useUserBowls();
  const [destination, setDestination] = useState(null);
  const [resolutionError, setResolutionError] = useState(null);
  const error = contextError || resolutionError;
  const resolve = useCallback(() => refresh().then((context) => {
    if (context) setDestination(context.defaultBowlId ? `/bowl/${context.defaultBowlId}` : "/bowls");
    else setResolutionError("Could not load your bowls. Please try again.");
  }), [refresh]);
  useEffect(() => { void resolve(); }, [resolve]);
  if (destination) return <Navigate to={destination} state={destination === "/bowls" ? null : state} replace />;
  if (!error) return <ScreenLoading label="Loading your bowls…" />;
  return (
    <div className="page-container py-10">
      <div className="panel mx-auto max-w-lg space-y-3 text-sm text-slate-400">
        <p role="alert">{error}</p>
        <div className="flex gap-3">
          <button className="btn btn-secondary" onClick={resolve}>Retry</button>
          <Link className="btn btn-ghost" to="/bowls">Browse bowls</Link>
        </div>
      </div>
    </div>
  );
}
