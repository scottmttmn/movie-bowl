import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

const EXPIRED = "This code has expired. Ask for a new one.";

/**
 * The friend's side of the one-night mix, after scanning a bowl's code: whose
 * bowl it is, the friend's own undrawn movies (only the ones they added, so a
 * partner's never leave home), and joining or taking them back.
 */
export default function useMixJoin(token, userId) {
  const [state, setState] = useState({ status: "loading", invite: null, ownMovies: [], error: "", joinedCount: null });
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  const load = useCallback(async () => {
    if (!token || !userId) return;
    const [inviteResult, moviesResult] = await Promise.all([
      supabase.rpc("get_bowl_mix_invite", { p_token: token }),
      supabase
        .from("bowl_movies")
        .select("id, bowl_id, tmdb_id, title, poster_path, added_at")
        .eq("added_by", userId)
        .is("drawn_at", null)
        .is("starter_pack", null)
        .is("mix_guest_id", null)
        .order("added_at", { ascending: true }),
    ]);
    if (inviteResult.error) {
      const expired = inviteResult.error.code === "P0001";
      if (!expired) console.error("[useMixJoin] Failed to read the code", inviteResult.error);
      setState({ status: "error", invite: null, ownMovies: [], error: expired ? EXPIRED : "Couldn't open this code. Try again in a moment." });
      return;
    }
    if (moviesResult.error) {
      console.error("[useMixJoin] Failed to load your movies", moviesResult.error);
      setState({ status: "error", invite: null, ownMovies: [], error: "Couldn't load your movies. Try again in a moment." });
      return;
    }
    const invite = Array.isArray(inviteResult.data) ? inviteResult.data[0] : inviteResult.data;
    if (!invite) {
      setState({ status: "error", invite: null, ownMovies: [], error: EXPIRED });
      return;
    }
    setState({
      status: "ready",
      invite: {
        bowlId: invite.bowl_id,
        bowlName: invite.bowl_name,
        hostName: String(invite.host_name || "").trim(),
        isMember: invite.is_member === true,
        joinedBowlIds: Array.isArray(invite.joined_bowl_ids) ? invite.joined_bowl_ids : null,
      },
      ownMovies: (moviesResult.data || []).filter((row) => row.bowl_id !== invite.bowl_id),
      error: "",
    });
  }, [token, userId]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const join = useCallback(async (bowlIds) => {
    setBusy(true);
    setActionError("");
    const { data, error } = await supabase.rpc("join_bowl_mix", { p_token: token, p_source_bowl_ids: bowlIds });
    setBusy(false);
    if (error) {
      console.error("[useMixJoin] Failed to bring movies", error);
      setActionError(error.code === "P0001" && error.message ? error.message : "Couldn't bring your movies. Try again.");
      return false;
    }
    setState((previous) => ({
      ...previous,
      invite: previous.invite ? { ...previous.invite, joinedBowlIds: bowlIds } : previous.invite,
      joinedCount: Number.isFinite(Number(data)) ? Number(data) : null,
    }));
    return true;
  }, [token]);

  const leave = useCallback(async () => {
    const bowlId = state.invite?.bowlId;
    if (!bowlId) return false;
    setBusy(true);
    setActionError("");
    const { error } = await supabase.rpc("leave_bowl_mix", { p_bowl_id: bowlId });
    setBusy(false);
    if (error) {
      console.error("[useMixJoin] Failed to take movies back", error);
      setActionError("Couldn't take your movies back. Try again.");
      return false;
    }
    setState((previous) => ({
      ...previous,
      invite: previous.invite ? { ...previous.invite, joinedBowlIds: null } : previous.invite,
    }));
    return true;
  }, [state.invite?.bowlId]);

  return { ...state, busy, actionError, join, leave, reload: load };
}
