import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

// While a join code is up, whoever scanned it should show in a moment.
const WATCH_INTERVAL_MS = 3000;

// Who is in a bowl, read only while the people sheet is open: the roster with
// roles, the names the profile directory will share, and for the owner the
// invitations still waiting. A failed name or invite read degrades to fewer
// details rather than an empty sheet; only the roster itself is required.
// `watching` keeps reading, each time a few seconds after the last answer.
export default function useBowlPeople(bowlId, { enabled = false, includeInvites = false, refreshKey = null, watching = false } = {}) {
  const key = `${bowlId}|${includeInvites}`;
  const [state, setState] = useState({ key: null, status: "idle", members: [], invites: [], names: {} });

  useEffect(() => {
    if (!enabled || !bowlId) return undefined;
    let cancelled = false;
    let timer = null;

    // A missed read while watching is asked again in a moment, so it leaves
    // the list it had rather than putting an error in its place.
    const fail = () => setState((previous) => (watching && previous.key === key && previous.status === "ready"
      ? { ...previous, refreshKey }
      : { key, refreshKey, status: "error", members: [], invites: [], names: {} }));

    const load = async () => {
      const [membersResult, profilesResult, invitesResult] = await Promise.all([
        supabase.from("bowl_members").select("user_id, role").eq("bowl_id", bowlId),
        supabase.rpc("get_bowl_profile_directory", { p_bowl_id: bowlId }),
        includeInvites
          ? supabase
            .from("bowl_invites")
            .select("id, invited_email, created_at")
            .eq("bowl_id", bowlId)
            .is("accepted_at", null)
            .order("created_at", { ascending: true })
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (cancelled) return;

      if (membersResult.error) {
        console.error("[useBowlPeople] Failed to load members", membersResult.error);
        fail();
        return;
      }
      if (profilesResult.error) {
        console.error("[useBowlPeople] Failed to load member names", profilesResult.error);
      }
      if (invitesResult.error) {
        console.error("[useBowlPeople] Failed to load pending invites", invitesResult.error);
      }

      const nameByUserId = new Map(
        (profilesResult.data || []).map((row) => [row.user_id, row.display_name || null])
      );
      setState({
        key,
        refreshKey,
        status: "ready",
        members: (membersResult.data || [])
          .filter((row) => row?.user_id)
          .map((row) => ({
            userId: row.user_id,
            role: row.role,
            displayName: nameByUserId.get(row.user_id) || null,
          })),
        invites: (invitesResult.data || []).filter((row) => row?.invited_email),
        // Older bowls can have an owner with no bowl_members row; the
        // directory still names them, so the rows can add them back.
        names: Object.fromEntries(nameByUserId),
      });
    };

    // The dashboard now reads the roster before any sheet opens (the draw asks
    // who's here), so a read that throws rather than returning an error must
    // land in the same error state instead of escaping as an unhandled rejection.
    const read = async () => {
      try {
        await load();
      } catch (error) {
        if (cancelled) return;
        console.error("[useBowlPeople] Failed to load people", error);
        fail();
      }
      if (watching && !cancelled) timer = window.setTimeout(read, WATCH_INTERVAL_MS);
    };
    void read();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // refreshKey asks for a fresh read while enabled stays on (a reopened
    // sheet, a changed member count); the last answer shows meanwhile.
  }, [bowlId, enabled, includeInvites, key, refreshKey, watching]);

  // Reopening shows what the last read found while the next one runs; another
  // bowl's people are never shown for this one.
  if (state.key !== key) return { status: enabled ? "loading" : "idle", members: [], invites: [], names: {}, isRefreshing: false };
  // isRefreshing: the rows are an earlier answer and a newer read is out, so
  // anything deciding on who is in the bowl should wait for it.
  return { ...state, isRefreshing: enabled && state.refreshKey !== refreshKey };
}
