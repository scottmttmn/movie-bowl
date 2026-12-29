import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { awayUserIds } from "../utils/skipSeen";
import { isSeenSkipOff, writeSeenSkipOff } from "../utils/whoIsHere";

/**
 * With a friend here, the slips tonight's draw leaves out because someone in
 * the room watched them in the past year (`get_bowl_mix_seen_movie_ids`). On
 * whenever a friend is checked in; switched off, it stays off on this device
 * until those friends have gone.
 *
 * The last answer stands while a new one is on its way, so the counts change
 * once, when it lands. `fetchSkippedIds` asks again at the moment of the draw
 * and throws when it cannot, so a draw never quietly forgets to skip.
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
  const isOff = choice?.scope === scope
    ? choice.offFor.some((id) => guests.includes(id))
    : isSeenSkipOff(userId, roomId, guests);
  const on = isOffered && !isOff;

  const setOn = useCallback((next) => {
    const offFor = next ? [] : guests;
    writeSeenSkipOff(userId, roomId, offFor);
    setChoice({ scope, offFor });
  }, [guests, roomId, scope, userId]);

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
    fetchSkippedIds: on ? fetchSkippedIds : null,
  };
}
