import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { awayUserIds } from "../utils/skipSeen";
import { AWAY_TTL_MS, isSeenSkipOff, readSeenSkipOff, writeSeenSkipOff } from "../utils/whoIsHere";

/**
 * With a friend here, the slips tonight's draw leaves out because someone in
 * the room watched them in the past year (`get_bowl_mix_seen_movie_ids`). On
 * whenever a friend is checked in; switched off, it stays off on this device
 * until those friends have gone or the evening is over.
 *
 * The last answer stands while a new one is on its way, so the counts change
 * once, when it lands. `getDrawCheck` hands the draw what asks again at its
 * own moment and throws when it cannot, so a draw never quietly forgets to skip.
 */
export default function useSkipSeen({ bowlId, roomId = bowlId, userId, movies, guestIds, awayKeys }) {
  const guests = useMemo(
    () => (guestIds || []).filter((id) => !(awayKeys || []).includes(`user:${id}`)),
    [guestIds, awayKeys]
  );
  const isOffered = Boolean(bowlId && userId) && guests.length > 0;
  const guestKey = [...guests].sort().join(",");

  // Storage holds the choice across visits; this copy holds it when storage
  // refuses, and re-renders the switch.
  const [choice, setChoice] = useState(null);
  const scope = `${userId}|${roomId}`;
  const record = choice?.scope === scope ? choice : readSeenSkipOff(userId, roomId);
  const { offAt } = record;
  const isOff = isSeenSkipOff(record, guests);
  const on = isOffered && !isOff;

  const setOn = useCallback((next) => {
    const offFor = next ? [] : guests;
    const now = Date.now();
    writeSeenSkipOff(userId, roomId, offFor, now);
    setChoice({ scope, offFor, offAt: now });
  }, [guests, roomId, scope, userId]);

  // A page or television left open past the evening shows it on again. Capped
  // like useWhoIsHere's timer, for a clock that was set back.
  const [, setExpiredAt] = useState(0);
  useEffect(() => {
    if (!isOff) return undefined;
    const wait = Math.min(offAt + AWAY_TTL_MS - Date.now(), AWAY_TTL_MS) + 1;
    const timer = setTimeout(() => setExpiredAt(Date.now()), wait);
    return () => clearTimeout(timer);
  }, [isOff, offAt]);

  const fetchSkippedIds = useCallback(async (away) => {
    const { data, error } = await supabase.rpc("get_bowl_mix_seen_movie_ids", {
      p_bowl_id: bowlId,
      p_away_user_ids: awayUserIds(away),
    });
    if (error) throw error;
    return Array.isArray(data) ? data : [];
  }, [bowlId]);

  const [answer, setAnswer] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const awayRef = useRef(awayKeys);
  useEffect(() => {
    awayRef.current = awayKeys;
  }, [awayKeys]);
  const awayKey = (awayKeys || []).join(",");
  const moviesKey = (movies || []).map((movie) => movie.id).join(",");
  useEffect(() => {
    if (!isOffered) return undefined;
    let cancelled = false;
    fetchSkippedIds(awayRef.current).then(
      (ids) => { if (!cancelled) setAnswer({ bowlId, guestKey, ids, failed: false }); },
      (error) => {
        console.error("[useSkipSeen] Failed to check what has been seen", error);
        if (!cancelled) setAnswer({ bowlId, guestKey, ids: null, failed: true });
      }
    );
    return () => { cancelled = true; };
  }, [attempt, awayKey, bowlId, fetchSkippedIds, guestKey, isOffered, moviesKey]);

  // An answer from another evening's friends says nothing about tonight's.
  const current = isOffered && answer?.bowlId === bowlId
    && guests.some((id) => answer.guestKey.split(",").includes(id)) ? answer : null;
  const skippedIds = current?.ids || null;
  const count = useMemo(() => {
    if (!skippedIds) return null;
    const skipped = new Set(skippedIds);
    return (movies || []).filter((movie) => skipped.has(movie.id)).length;
  }, [movies, skippedIds]);
  const seenFilter = useMemo(() => (on && skippedIds ? { skippedIds } : null), [on, skippedIds]);

  return {
    isOffered,
    on,
    setOn,
    count,
    failed: Boolean(current?.failed),
    isPending: on && !current,
    retry: useCallback(() => {
      setAnswer(null);
      setAttempt((value) => value + 1);
    }, []),
    seenFilter,
    // Read against the clock when the draw asks, not when the page last
    // rendered: a sleeping device can wake before its timer has fired.
    getDrawCheck: () => (isOffered && !isSeenSkipOff(record, guests) ? fetchSkippedIds : null),
  };
}
