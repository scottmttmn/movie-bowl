import { useCallback, useEffect, useState } from "react";
import { liveFinishBy, minutesUntil, readFinishBy, writeFinishBy } from "../utils/finishBy";

// How often the clock moves the limit. A minute is the resolution of a runtime.
const TICK_MS = 30 * 1000;

/**
 * Tonight's finish time for one bowl on this device (see utils/finishBy.js).
 * It keeps the clock too, because the limit it implies shrinks as the evening
 * goes on, and it lets the time go on its own once it has passed.
 */
export default function useFinishBy({ userId, scope }) {
  const key = `${userId || ""}|${scope || ""}`;
  const [state, setState] = useState(() => ({ key, endsAt: readFinishBy(userId, scope) }));
  const [now, setNow] = useState(() => Date.now());
  let current = state;
  if (state.key !== key) {
    current = { key, endsAt: readFinishBy(userId, scope) };
    setState(current);
  }

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, TICK_MS);
    // A phone asleep in a pocket does not tick; it catches up on waking.
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  const endsAt = liveFinishBy(current.endsAt, now);

  const setEndsAt = useCallback((next) => {
    const value = next === null ? null : liveFinishBy(next, Date.now());
    writeFinishBy(userId, scope, value);
    setState({ key, endsAt: value });
    setNow(Date.now());
  }, [userId, scope, key]);

  return {
    endsAt,
    maxMinutes: endsAt === null ? null : minutesUntil(endsAt, now),
    now,
    setEndsAt,
  };
}
