import { useCallback, useEffect, useRef, useState } from "react";
import ScanCode from "./ScanCode";
import { getBowlJoinUrl } from "../lib/bowlInvites";

function formatTimeLeft(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * The code someone beside the owner scans to join the bowl for good, in the
 * bowl's rose where the friends' code for one evening is sky blue. It counts
 * down its ten minutes and is replaced when they run out. While it is up the
 * sheet listens for arrivals, and the person who joins takes it back to the
 * list, where they now are.
 */
export default function BowlJoinCode({ getCode, setWatching, memberCount = 0, onDone }) {
  const [state, setState] = useState({ failed: false, url: null, endsAt: null, secondsLeft: null });
  const arrivedFrom = useRef(memberCount);
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const request = ++requestRef.current;
    const { token, secondsLeft } = await getCode();
    if (request !== requestRef.current) return;
    setState(token
      ? { failed: false, url: getBowlJoinUrl(token), endsAt: Date.now() + secondsLeft * 1000, secondsLeft }
      : { failed: true, url: null, endsAt: null, secondsLeft: null });
  }, [getCode]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => {
      window.clearTimeout(timer);
      requestRef.current += 1;
    };
  }, [load]);

  // Read off the clock each second, so a phone that slept wakes up right.
  const { endsAt } = state;
  useEffect(() => {
    if (!endsAt) return undefined;
    const timer = window.setInterval(() => {
      const secondsLeft = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setState((previous) => ({ ...previous, secondsLeft }));
      if (secondsLeft === 0) {
        window.clearInterval(timer);
        void load();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [endsAt, load]);

  useEffect(() => {
    setWatching?.(true);
    return () => setWatching?.(false);
  }, [setWatching]);

  useEffect(() => {
    if (memberCount > arrivedFrom.current) onDone?.();
  }, [memberCount, onDone]);

  return (
    <ScanCode
      url={state.url}
      failed={state.failed}
      alt="Code to join this bowl"
      testId="join-code"
      frameClassName="shadow-rose-950/40 ring-4 ring-rose-500/70"
      onBack={onDone}
    >
      <p role="timer" aria-label="Time left on this code" className="mt-3 text-sm tabular-nums text-rose-300">
        {state.secondsLeft === null ? "\u00a0" : formatTimeLeft(state.secondsLeft)}
      </p>
    </ScanCode>
  );
}
