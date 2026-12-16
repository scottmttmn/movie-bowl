import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";

// While the code is up, a friend's arrival should show in a moment, not a
// minute. Otherwise the list is read again as friends lapse, and once a
// minute while there are any, so a draw made elsewhere that kept them longer
// is heard.
const WATCH_INTERVAL_MS = 3000;
const GUEST_INTERVAL_MS = 60 * 1000;
// A shared link can bring a friend in after the code is closed, so while it
// is still good the bowl keeps listening, a little less eagerly.
const LINK_INTERVAL_MS = 15 * 1000;

function signature(guests) {
  // When they joined is in it because bringing movies again replaces every
  // copy, often with the same count.
  return guests.map((guest) => `${guest.userId}:${guest.movieCount}:${guest.joinedAt}`).join(",");
}

/**
 * Tonight's friends in a bowl (the one-night mix): who is visiting, how many
 * of their movies came, and when they go. `get_bowl_mix` clears friends whose
 * evening is over before it answers, so each read is also the cleanup, and a
 * change in who is here calls `onGuestsChanged` for the bowl to read its
 * slips again. `guestIds` is null until the first answer, which the draw
 * reads as "nothing known yet" rather than "nobody".
 */
export default function useBowlMix(bowlId, { enabled = false, onGuestsChanged } = {}) {
  const [state, setState] = useState({ bowlId: null, status: "idle", guests: [] });
  const [isWatching, setWatching] = useState(false);
  const [linkOpenUntil, setLinkOpenUntil] = useState(null);
  const lastSignature = useRef(null);
  const onChangedRef = useRef(onGuestsChanged);
  useEffect(() => {
    onChangedRef.current = onGuestsChanged;
  }, [onGuestsChanged]);
  const requestRef = useRef(0);

  const refresh = useCallback(async () => {
    if (!enabled || !bowlId) return null;
    const request = ++requestRef.current;
    let data;
    let error;
    try {
      ({ data, error } = await supabase.rpc("get_bowl_mix", { p_bowl_id: bowlId }));
    } catch (thrown) {
      error = thrown;
    }
    if (request !== requestRef.current) return null;
    if (error) {
      console.error("[useBowlMix] Failed to load tonight's friends", error);
      setState((previous) => (previous.bowlId === bowlId
        ? { ...previous, status: previous.status === "ready" ? "ready" : "error" }
        : { bowlId, status: "error", guests: [] }));
      return null;
    }
    const guests = (Array.isArray(data) ? data : [])
      .filter((row) => row?.user_id)
      .map((row) => ({
        userId: row.user_id,
        name: String(row.display_name || "").trim() || "Friend",
        expiresAt: row.expires_at ? Date.parse(row.expires_at) : null,
        movieCount: Number(row.movie_count) || 0,
        joinedAt: row.joined_at || null,
      }));
    const next = signature(guests);
    const changed = lastSignature.current !== null && lastSignature.current !== next;
    lastSignature.current = next;
    setState({ bowlId, status: "ready", guests });
    if (changed) {
      try {
        onChangedRef.current?.(guests);
      } catch (callbackError) {
        console.error("[useBowlMix] Guest change listener failed", callbackError);
      }
    }
    return guests;
  }, [bowlId, enabled]);

  useEffect(() => {
    lastSignature.current = null;
    if (!enabled || !bowlId) return undefined;
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [bowlId, enabled, refresh]);

  const guests = state.bowlId === bowlId ? state.guests : [];
  const hasGuests = guests.length > 0;

  const isLinkOpen = Boolean(linkOpenUntil);
  useEffect(() => {
    if (!enabled || !bowlId || (!isWatching && !hasGuests && !isLinkOpen)) return undefined;
    const interval = isWatching ? WATCH_INTERVAL_MS : isLinkOpen ? LINK_INTERVAL_MS : GUEST_INTERVAL_MS;
    const timer = window.setInterval(() => { void refresh(); }, interval);
    return () => window.clearInterval(timer);
  }, [bowlId, enabled, hasGuests, isLinkOpen, isWatching, refresh]);

  // The link stops listening when it stops working.
  useEffect(() => {
    if (!linkOpenUntil) return undefined;
    const timer = window.setTimeout(
      () => setLinkOpenUntil(null),
      Math.min(Math.max(0, linkOpenUntil - Date.now()), 2 ** 31 - 1)
    );
    return () => window.clearTimeout(timer);
  }, [linkOpenUntil]);

  // Read again the moment the first friend's evening ends, so their movies
  // leave the bowl when they do rather than at the next minute's read.
  const nextExpiry = guests.reduce((soonest, guest) => (
    guest.expiresAt && (!soonest || guest.expiresAt < soonest) ? guest.expiresAt : soonest
  ), null);
  useEffect(() => {
    if (!enabled || !nextExpiry) return undefined;
    const wait = Math.max(1000, nextExpiry - Date.now() + 1000);
    const timer = window.setTimeout(() => { void refresh(); }, Math.min(wait, 2 ** 31 - 1));
    return () => window.clearTimeout(timer);
  }, [enabled, nextExpiry, refresh]);

  const getLink = useCallback(async () => {
    const { data, error } = await supabase.rpc("get_bowl_mix_link", { p_bowl_id: bowlId });
    if (error) {
      console.error("[useBowlMix] Failed to get the bowl's code", error);
      return { token: null, error };
    }
    const row = Array.isArray(data) ? data[0] : data;
    const expiresAt = row?.expires_at ? Date.parse(row.expires_at) : NaN;
    if (row?.token && Number.isFinite(expiresAt)) setLinkOpenUntil(expiresAt);
    return { token: row?.token || null, error: row?.token ? null : new Error("No code") };
  }, [bowlId]);

  const isReady = state.bowlId === bowlId && state.status === "ready";
  return {
    status: state.bowlId === bowlId ? state.status : "idle",
    guests,
    guestIds: isReady ? guests.map((guest) => guest.userId) : null,
    refresh,
    getLink,
    setWatching,
  };
}
