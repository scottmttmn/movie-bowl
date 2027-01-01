import { useEffect, useRef, useState } from "react";
import ScanCode from "./ScanCode";
import { getMixJoinUrl } from "../utils/bowlMix";

/**
 * The code a friend scans to bring their movies to tonight's draw, inside the
 * who's-here sheet. While it is up the sheet listens for arrivals, and the
 * first friend to join takes it back to the list, where they now are.
 */
export default function BowlMixCode({ getLink, setWatching, guestCount = 0, onDone }) {
  const [state, setState] = useState({ failed: false, url: null });
  const arrivedFrom = useRef(guestCount);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { token } = await getLink();
      if (!cancelled) setState({ failed: !token, url: token ? getMixJoinUrl(token) : null });
    })();
    return () => {
      cancelled = true;
    };
  }, [getLink]);

  useEffect(() => {
    setWatching?.(true);
    return () => setWatching?.(false);
  }, [setWatching]);

  useEffect(() => {
    if (guestCount > arrivedFrom.current) onDone?.();
  }, [guestCount, onDone]);

  return (
    <ScanCode
      url={state.url}
      failed={state.failed}
      alt="Code to bring your movies"
      testId="mix-code"
      frameClassName="shadow-sky-950/40"
      onBack={onDone}
    >
      <p className="mt-3 text-sm text-slate-300">Scan to bring your movies</p>
    </ScanCode>
  );
}
