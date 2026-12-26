import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import AutosaveStatus from "../components/AutosaveStatus";
import CopyButton from "../components/CopyButton";
import SettingsSectionNav from "../components/SettingsSectionNav";
import SettingsSkeleton from "../components/SettingsSkeleton";
import StarterPackSection from "../components/StarterPackSection";
import BowlServiceChart from "../components/BowlServiceChart";
import DrawMethodMark from "../components/DrawMethodMark";
import ConfirmDialog from "../components/ConfirmDialog";
import useAutosave, { valuesAreEqual } from "../hooks/useAutosave";
import useConfirm from "../hooks/useConfirm";
import { supabase } from "../lib/supabase";
import { startRead } from "../utils/startRead";
import { notifyBowlChange } from "../lib/bowlChanges";
import {
  DEFAULT_DRAW_METHOD,
  DRAW_METHOD_OPTIONS,
  getDrawMethod,
  normalizeDrawMethod,
} from "../utils/drawMethods";
import { readRememberedBowl } from "../utils/rememberedReadouts";
import { getDisplayInitial, getProfileDisplayName } from "../utils/profileIdentity";
import { inBowlWords, isSlipKind, normalizeBowlKind } from "../utils/slips";

const BADGE_CLASS =
  "rounded-full border border-slate-700 bg-slate-950/60 px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-slate-400";
const NAME_HEADING_CLASS = "mt-2 truncate text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl";
const NAME_BOX_CLASS =
  "mt-2 block w-full max-w-lg rounded-xl border border-slate-800 bg-slate-950/40 px-2.5 py-1.5 text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl";
const DRAW_ACCESS_MODE_ALL = "all_members";
const DRAW_ACCESS_MODE_SELECTED = "selected_members";
const ADD_LINK_COLUMNS =
  "id, token, max_adds, adds_used, revoked_at, created_at, created_by, default_contributor_name";

// Copying a link is the whole point of this screen's sharing sections, and the
// page-level banner confirming it is often scrolled out of view — so the button
// says so itself.
// Bowl-level settings screen.
// MVP scope: manage members + invites for a bowl.
// - Owner can create invite links by email.
// - Owner can remove non-owner members.
// - Members can view the membership list.
export default function BowlSettings() {
  const { bowlId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const leaveBowlList = (userId) => {
    notifyBowlChange({ userId, bowlId });
    navigate("/bowls", { replace: true });
  };

  const [bowlName, setBowlName] = useState("Bowl Settings");
  const [drawAccessMode, setDrawAccessMode] = useState(DRAW_ACCESS_MODE_ALL);
  const [drawAllowedUserIds, setDrawAllowedUserIds] = useState([]);
  const [drawMethod, setDrawMethod] = useState(DEFAULT_DRAW_METHOD);
  const [editableBowlName, setEditableBowlName] = useState("Bowl Settings");
  const [ownerId, setOwnerId] = useState(null);

  const [members, setMembers] = useState([]);
  const [starterPackSummary, setStarterPackSummary] = useState("…");
  const [streamingSummary, setStreamingSummary] = useState("…");
  const [bowlKind, setBowlKind] = useState("movies");
  // Packs, the streaming chart and public add links are all about movies.
  const isSlipBowl = isSlipKind(bowlKind);
  const [pendingInviteCount, setPendingInviteCount] = useState(0);
  const [addLinks, setAddLinks] = useState([]);

  const [newAddLinkMaxAdds, setNewAddLinkMaxAdds] = useState("3");
  const [newAddLinkDefaultContributorName, setNewAddLinkDefaultContributorName] = useState("");
  const [generatedAddLink, setGeneratedAddLink] = useState(null);
  const [editingAddLinkNames, setEditingAddLinkNames] = useState({});

  const [isLoading, setIsLoading] = useState(true);
  // What this device last knew of the bowl, so the header takes its final shape
  // before the read answers: its name, your role, and which tiles it has.
  // Display only; nothing is editable until the bowl itself has loaded.
  const heldBowl = useMemo(() => readRememberedBowl(bowlId), [bowlId]);

  // The bowl page's "Change" arrives on #drawing. The section only renders once
  // the bowl has loaded, so the browser's own anchor jump has nothing to land on.
  // Focus moves with it, as in the section nav: the button that sent you here
  // is gone, and focus left on the body tells a keyboard user nothing.
  useEffect(() => {
    if (isLoading || location.hash !== "#drawing") return;
    const section = document.getElementById("drawing");
    if (!section) return;
    section.focus({ preventScroll: true });
    section.scrollIntoView({ block: "start" });
  }, [isLoading, location.hash]);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [isDeletingBowl, setIsDeletingBowl] = useState(false);
  const [transferOwnerId, setTransferOwnerId] = useState("");
  const [confirm, confirmDialogProps] = useConfirm();
  const [isTransferring, setIsTransferring] = useState(false);
  const [actionMessage, setActionMessage] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);

  const [currentUserId, setCurrentUserId] = useState(null);
  const [currentUserEmail, setCurrentUserEmail] = useState("");

  const isOwner = useMemo(() => {
    return Boolean(ownerId && currentUserId && ownerId === currentUserId);
  }, [ownerId, currentUserId]);

  const validDrawAllowedUserIds = useMemo(() => {
    const memberIds = new Set(
      members
        .map((member) => member?.user_id)
        .filter((id) => Boolean(id && id !== ownerId))
    );
    return [...new Set(drawAllowedUserIds)]
      .filter((id) => memberIds.has(id))
      .sort();
  }, [drawAllowedUserIds, members, ownerId]);

  // Refreshes the add-link rows after a label save the database refused. Only
  // the refused link's draft is reset; edits to other links stay as typed.
  const reloadAddLinks = useCallback(
    async (refusedLinkId) => {
      const { data: rows, error } = await supabase
        .from("bowl_add_links")
        .select(ADD_LINK_COLUMNS)
        .eq("bowl_id", bowlId)
        .order("created_at", { ascending: false });

      if (error) {
        console.error("[BowlSettings] Failed to reload add links", error);
        return;
      }

      setAddLinks(rows || []);
      setEditingAddLinkNames((current) =>
        Object.fromEntries(
          (rows || []).map((row) => [
            row.id,
            row.id !== refusedLinkId && Object.prototype.hasOwnProperty.call(current, row.id)
              ? current[row.id]
              : row.default_contributor_name || "",
          ])
        )
      );
    },
    [bowlId]
  );

  const bowlSettingsSnapshot = useMemo(
    () => ({
      name: editableBowlName,
      drawMethod: normalizeDrawMethod(drawMethod),
      drawAccessMode:
        drawAccessMode === DRAW_ACCESS_MODE_SELECTED
          ? DRAW_ACCESS_MODE_SELECTED
          : DRAW_ACCESS_MODE_ALL,
      drawAllowedUserIds:
        drawAccessMode === DRAW_ACCESS_MODE_SELECTED ? validDrawAllowedUserIds : [],
      addLinkNames: editingAddLinkNames,
    }),
    [
      drawAccessMode,
      drawMethod,
      editableBowlName,
      editingAddLinkNames,
      validDrawAllowedUserIds,
    ]
  );

  const persistBowlSettings = useCallback(
    async (next, previous) => {
      const bowlPreferencesChanged =
        !valuesAreEqual(next.name, previous.name) ||
        !valuesAreEqual(next.drawMethod, previous.drawMethod) ||
        !valuesAreEqual(next.drawAccessMode, previous.drawAccessMode) ||
        !valuesAreEqual(next.drawAllowedUserIds, previous.drawAllowedUserIds);
      if (bowlPreferencesChanged && !isOwner) {
        return { error: new Error("Only the bowl owner can update bowl settings.") };
      }

      const isMissingRpcMigration = (error, rpcName) => {
        const errorText = String(error?.message || "").toLowerCase();
        return (
          error?.code === "PGRST202" ||
          (errorText.includes(rpcName) &&
            (errorText.includes("could not find") || errorText.includes("does not exist")))
        );
      };

      try {
        if (!valuesAreEqual(next.name, previous.name)) {
          const nextName = next.name.trim();
          if (!nextName) {
            return { error: new Error("Bowl name cannot be empty.") };
          }

          const { error } = await supabase
            .from("bowls")
            .update({ name: nextName })
            .eq("id", bowlId);

          if (error) {
            console.error("[BowlSettings] Failed to rename bowl", error);
            return { error: new Error("Failed to update bowl name.") };
          }
          setBowlName(nextName);
          notifyBowlChange({ bowlId });
        }

        if (!valuesAreEqual(next.drawMethod, previous.drawMethod)) {
          const { error } = await supabase.rpc("save_bowl_draw_method", {
            p_bowl_id: bowlId,
            p_method: next.drawMethod,
          });

          if (error) {
            if (isMissingRpcMigration(error, "save_bowl_draw_method")) {
              return {
                error: new Error(
                  "The draw method requires the latest database migration. Please run it and try again."
                ),
              };
            }
            console.error("[BowlSettings] Failed to save draw method", error);
            return { error: new Error("Failed to update the draw method.") };
          }
        }

        const drawAccessChanged =
          !valuesAreEqual(next.drawAccessMode, previous.drawAccessMode) ||
          !valuesAreEqual(next.drawAllowedUserIds, previous.drawAllowedUserIds);
        if (drawAccessChanged) {
          const { error } = await supabase.rpc("save_bowl_draw_access", {
            p_bowl_id: bowlId,
            p_mode: next.drawAccessMode,
            p_allowed_user_ids:
              next.drawAccessMode === DRAW_ACCESS_MODE_SELECTED
                ? next.drawAllowedUserIds
                : [],
          });

          if (error) {
            if (isMissingRpcMigration(error, "save_bowl_draw_access")) {
              return {
                error: new Error(
                  "Draw access requires the latest database migration. Please run it and try again."
                ),
              };
            }
            console.error("[BowlSettings] Failed to save draw access", error);
            return { error: new Error("Failed to update draw access.") };
          }
        }

        const changedAddLinkIds = Object.keys(next.addLinkNames).filter(
          (linkId) =>
            Object.prototype.hasOwnProperty.call(previous.addLinkNames, linkId) &&
            !valuesAreEqual(next.addLinkNames[linkId], previous.addLinkNames[linkId])
        );
        for (const linkId of changedAddLinkIds) {
          const nextName = String(next.addLinkNames[linkId] || "").trim();
          const { data: updatedLinks, error } = await supabase
            .from("bowl_add_links")
            .update({ default_contributor_name: nextName || null })
            .eq("id", linkId)
            .select("id");

          if (error) {
            console.error("[BowlSettings] Failed to save add link label", error);
            return { error: new Error("Failed to save add link label.") };
          }
          // RLS answers a refused or stale update with zero rows and no error,
          // so only a returned row proves the label was saved. The reload shows
          // what is really stored, which lets the next autosave pass succeed, so
          // the explanation goes in the page banner that outlasts this attempt.
          if (!updatedLinks?.length) {
            await reloadAddLinks(linkId);
            setErrorMessage(
              "That add link's label wasn't saved. The link may have been deleted, or only its creator and the bowl owner can rename it."
            );
            return { error: new Error("Failed to save add link label.") };
          }
          setAddLinks((current) =>
            current.map((link) =>
              link.id === linkId
                ? { ...link, default_contributor_name: nextName || null }
                : link
            )
          );
        }

        return { error: null };
      } catch (error) {
        console.error("[BowlSettings] Unexpected error saving bowl settings", error);
        return { error: new Error("Unexpected error saving bowl settings.") };
      }
    },
    [bowlId, isOwner, reloadAddLinks]
  );

  const { status: saveStatus, error: saveError, retry: retrySave } = useAutosave({
    value: bowlSettingsSnapshot,
    save: persistBowlSettings,
    enabled: !isLoading && Boolean(currentUserId),
  });

  const loadBowlAndMembers = async () => {
    if (!bowlId) return;

    setIsLoading(true);
    setErrorMessage(null);
    setActionMessage(null);

    try {
      const isMissingDrawAccessColumn = (error) =>
        String(error?.message || "").toLowerCase().includes("draw_access_mode");
      const isMissingDrawMethodColumn = (error) =>
        String(error?.message || "").toLowerCase().includes("draw_method");
      const isMissingDrawPermissionsTable = (error) => {
        const text = String(error?.message || "").toLowerCase();
        return text.includes("bowl_draw_permissions") && text.includes("does not exist");
      };
      const isMissingAddLinksTable = (error) => {
        const text = String(error?.message || "").toLowerCase();
        return text.includes("bowl_add_links") && text.includes("does not exist");
      };

      // Who am I?
      const { data: authData, error: authError } = await supabase.auth.getSession();
      if (authError) {
        console.error("[BowlSettings] Failed to get current user", authError);
      }
      setCurrentUserId(authData?.session?.user?.id ?? null);
      setCurrentUserEmail((authData?.session?.user?.email || "").toLowerCase());

      // Everything below is keyed by the bowl alone, so it is all sent now
      // rather than one read after another. Results are still applied in the
      // original order, and a failure that stops the load leaves the rest unread.
      const membersRequest = startRead(supabase
        .from("bowl_members")
        .select("user_id, role")
        .eq("bowl_id", bowlId)
        .order("role", { ascending: false }));
      const profilesRequest = startRead(supabase.rpc(
        "get_bowl_profile_directory",
        { p_bowl_id: bowlId }
      ));
      const permissionsRequest = startRead(supabase
        .from("bowl_draw_permissions")
        .select("user_id")
        .eq("bowl_id", bowlId));
      // Only the count, and only to label the link into the Invitations hub.
      // Sending and revoking live there; this screen keeps the roster.
      const invitesRequest = startRead(supabase
        .from("bowl_invites")
        .select("id")
        .eq("bowl_id", bowlId)
        .is("accepted_at", null)
        .order("created_at", { ascending: false }));
      const addLinksRequest = startRead(supabase
        .from("bowl_add_links")
        .select(ADD_LINK_COLUMNS)
        .eq("bowl_id", bowlId)
        .order("created_at", { ascending: false }));

      // Load bowl basics (name + owner).
      // Each optional column is dropped on its own so a deploy that lands
      // ahead of the migration degrades one feature instead of all of them.
      let { data: bowl, error: bowlError } = await supabase
        .from("bowls")
        .select("id, name, owner_id, draw_access_mode, draw_method, kind")
        .eq("id", bowlId)
        .single();

      if (bowlError && isMissingDrawMethodColumn(bowlError)) {
        const fallback = await supabase
          .from("bowls")
          .select("id, name, owner_id, draw_access_mode")
          .eq("id", bowlId)
          .single();
        bowl = fallback.data;
        bowlError = fallback.error;
      }

      if (bowlError && isMissingDrawAccessColumn(bowlError)) {
        const fallback = await supabase
          .from("bowls")
          .select("id, name, owner_id")
          .eq("id", bowlId)
          .single();
        bowl = fallback.data;
        bowlError = fallback.error;
      }

      if (bowlError) {
        console.error("[BowlSettings] Failed to load bowl", bowlError);
        setErrorMessage("Failed to load bowl settings.");
        setIsLoading(false);
        return;
      }

      setBowlName(bowl?.name || "Bowl Settings");
      setEditableBowlName(bowl?.name || "Bowl Settings");
      setDrawAccessMode(
        bowl?.draw_access_mode === DRAW_ACCESS_MODE_SELECTED
          ? DRAW_ACCESS_MODE_SELECTED
          : DRAW_ACCESS_MODE_ALL
      );
      setDrawMethod(normalizeDrawMethod(bowl?.draw_method));
      setOwnerId(bowl?.owner_id ?? null);
      setBowlKind(normalizeBowlKind(bowl?.kind));

      // Load membership rows separately from the bowl-scoped email directory.
      const { data: memberRows, error: membersError } = await membersRequest;

      if (membersError) {
        console.error("[BowlSettings] Failed to load members", membersError);
        setErrorMessage("Failed to load bowl members.");
        setMembers([]);
        setIsLoading(false);
        return;
      }

      const { data: profileRows, error: profilesError } = await profilesRequest;

      if (profilesError) {
        console.error("[BowlSettings] Failed to load member profiles", profilesError);
      }

      const profileByUserId = new Map(
        (profileRows || []).map((profile) => [profile.user_id, {
          display_name: profile.display_name || null,
        }])
      );
      setMembers(
        (memberRows || []).map((member) => {
          return {
            ...member,
            profiles: profileByUserId.get(member.user_id) || null,
          };
        })
      );

      const { data: permissionRows, error: permissionsError } = await permissionsRequest;

      if (permissionsError) {
        if (!isMissingDrawPermissionsTable(permissionsError)) {
          console.error("[BowlSettings] Failed to load draw permissions", permissionsError);
        }
        setDrawAllowedUserIds([]);
      } else {
        setDrawAllowedUserIds((permissionRows || []).map((row) => row.user_id).filter(Boolean));
      }

      const { data: invites, error: invitesError } = await invitesRequest;

      if (invitesError) {
        console.error("[BowlSettings] Failed to count pending invites", invitesError);
        setPendingInviteCount(0);
      } else {
        setPendingInviteCount((invites || []).length);
      }

      const { data: addLinkRows, error: addLinksError } = await addLinksRequest;

      if (addLinksError) {
        if (!isMissingAddLinksTable(addLinksError)) {
          console.error("[BowlSettings] Failed to load add links", addLinksError);
          setErrorMessage("Failed to load bowl add links.");
        }
        setAddLinks([]);
      } else {
        setAddLinks(addLinkRows || []);
        setEditingAddLinkNames(
          Object.fromEntries(
            (addLinkRows || []).map((row) => [row.id, row.default_contributor_name || ""])
          )
        );
      }
    } catch (err) {
      console.error("[BowlSettings] Unexpected error", err);
      setErrorMessage("Unexpected error loading bowl settings.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadBowlAndMembers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bowlId]);

  const handleCreateAddLink = async (event) => {
    event.preventDefault();

    setActionMessage(null);
    setErrorMessage(null);
    setGeneratedAddLink(null);

    const parsedMaxAdds = Number.parseInt(newAddLinkMaxAdds, 10);
    if (!Number.isInteger(parsedMaxAdds) || parsedMaxAdds < 1) {
      setErrorMessage("Enter a valid number of allowed adds.");
      return;
    }

    try {
      const token = crypto.randomUUID();
      const { error } = await supabase.from("bowl_add_links").insert([
        {
          bowl_id: bowlId,
          created_by: currentUserId,
          token,
          max_adds: parsedMaxAdds,
          default_contributor_name: newAddLinkDefaultContributorName.trim() || null,
        },
      ]);

      if (error) {
        console.error("[BowlSettings] Failed to create add link", error);
        setErrorMessage("Failed to create add link.");
        return;
      }

      const link = `${window.location.origin}/add-to-bowl/${token}`;
      setGeneratedAddLink(link);
      setNewAddLinkDefaultContributorName("");
      setActionMessage("Add link created.");
      await loadBowlAndMembers();
    } catch (err) {
      console.error("[BowlSettings] Unexpected error creating add link", err);
      setErrorMessage("Unexpected error creating add link.");
    }
  };

  const handleDeleteAddLink = async (linkId) => {
    setActionMessage(null);
    setErrorMessage(null);

    try {
      const { error } = await supabase
        .from("bowl_add_links")
        .delete()
        .eq("id", linkId);

      if (error) {
        console.error("[BowlSettings] Failed to delete add link", error);
        setErrorMessage("Failed to delete add link.");
        return;
      }

      await loadBowlAndMembers();
      setActionMessage("Add link deleted.");
    } catch (err) {
      console.error("[BowlSettings] Unexpected error deleting add link", err);
      setErrorMessage("Unexpected error deleting add link.");
    }
  };

  const buildAddLinkUrl = (token) => `${window.location.origin}/add-to-bowl/${token}`;

  const handleRemoveMember = async (userIdToRemove) => {
    setActionMessage(null);
    setErrorMessage(null);

    try {
      const { error } = await supabase
        .from("bowl_members")
        .delete()
        .eq("bowl_id", bowlId)
        .eq("user_id", userIdToRemove);

      if (error) {
        console.error("[BowlSettings] Failed to remove member", error);
        setErrorMessage("Failed to remove member.");
        return;
      }

      notifyBowlChange({ bowlId });
      setActionMessage("Member removed.");
      await loadBowlAndMembers();
    } catch (err) {
      console.error("[BowlSettings] Unexpected error removing member", err);
      setErrorMessage("Unexpected error removing member.");
    }
  };

  const handleTransferOwnership = async () => {
    setActionMessage(null);
    setErrorMessage(null);

    if (!transferOwnerId) {
      setErrorMessage("Choose a member to become the new owner.");
      return;
    }

    const newOwner = members.find((member) => member.user_id === transferOwnerId);
    const confirmed = await confirm({
      title: `Make ${getProfileDisplayName(newOwner?.profiles, transferOwnerId)} the owner?`,
      body: "You stay a member.",
      confirmLabel: "Transfer",
    });
    if (!confirmed) return;

    setIsTransferring(true);
    try {
      const { error } = await supabase.rpc("transfer_owned_bowl", {
        p_bowl_id: bowlId,
        p_new_owner_id: transferOwnerId,
      });

      if (error) {
        console.error("[BowlSettings] Failed to transfer ownership", error);
        setErrorMessage("Failed to transfer bowl ownership.");
        return;
      }

      notifyBowlChange({ bowlId });
      setTransferOwnerId("");
      await loadBowlAndMembers();
      setActionMessage("Ownership transferred. You are now a member of this bowl.");
    } catch (error) {
      console.error("[BowlSettings] Unexpected ownership transfer failure", error);
      setErrorMessage("Unexpected error transferring bowl ownership.");
    } finally {
      setIsTransferring(false);
    }
  };

  // The button is disabled until this matches, but the check stays here too:
  // it is the guard that actually protects the bowl.
  const isDeleteConfirmed = deleteConfirmText.trim() === "DELETE";

  const handleDeleteBowl = async (e) => {
    e.preventDefault();
    setActionMessage(null);
    setErrorMessage(null);

    if (!isOwner) {
      setErrorMessage("Only the bowl owner can delete this bowl.");
      return;
    }

    if (!isDeleteConfirmed) {
      setErrorMessage('Type "DELETE" to confirm bowl deletion.');
      return;
    }

    setIsDeletingBowl(true);

    try {
      const { error: deleteError } = await supabase.rpc("delete_owned_bowl", {
        p_bowl_id: bowlId,
      });

      if (deleteError) {
        console.error("[BowlSettings] Failed to delete bowl", deleteError);
        setErrorMessage("Failed to delete bowl.");
        return;
      }

      leaveBowlList(currentUserId);
    } catch (err) {
      console.error("[BowlSettings] Unexpected error deleting bowl", err);
      setErrorMessage("Unexpected error deleting bowl.");
    } finally {
      setIsDeletingBowl(false);
    }
  };

  const handleLeaveBowl = async () => {
    setActionMessage(null);
    setErrorMessage(null);

    if (!currentUserId || !bowlId) return;
    if (isOwner) {
      setErrorMessage("Owners cannot leave the bowl. Transfer ownership or delete the bowl.");
      return;
    }

    const confirmed = await confirm({
      title: `Leave ${bowlName}?`,
      keepLabel: "Stay",
      confirmLabel: "Leave",
    });
    if (!confirmed) return;

    try {
      const { error } = await supabase
        .from("bowl_members")
        .delete()
        .eq("bowl_id", bowlId)
        .eq("user_id", currentUserId);

      if (error) {
        console.error("[BowlSettings] Failed to leave bowl", error);
        setErrorMessage(`Failed to leave bowl: ${error.message || "unknown error"}`);
        return;
      }

      // Verify membership is truly gone (delete metadata can be ambiguous with RLS/returning settings).
      const { data: membershipAfterDelete, error: verifyError } = await supabase
        .from("bowl_members")
        .select("user_id")
        .eq("bowl_id", bowlId)
        .eq("user_id", currentUserId)
        .maybeSingle();

      if (verifyError) {
        console.error("[BowlSettings] Failed to verify leave result", verifyError);
        setErrorMessage(`Failed to verify leave result: ${verifyError.message || "unknown error"}`);
        return;
      }

      if (membershipAfterDelete) {
        setErrorMessage("Could not leave bowl. Your membership row still exists. Ask the owner to remove you or update RLS policy.");
        return;
      }

      // Cleanup accepted/pending invites for this user email to avoid stale list behavior.
      if (currentUserEmail) {
        const { error: inviteDeleteError } = await supabase
          .from("bowl_invites")
          .delete()
          .eq("bowl_id", bowlId)
          .eq("invited_email", currentUserEmail);

        if (inviteDeleteError) {
          console.error("[BowlSettings] Failed to remove invite rows after leaving", inviteDeleteError);
        }
      }

      leaveBowlList(currentUserId);
    } catch (err) {
      console.error("[BowlSettings] Unexpected error leaving bowl", err);
      setErrorMessage("Unexpected error leaving bowl.");
    }
  };

  const hasMovieTiles = !(isLoading ? isSlipKind(heldBowl?.kind) : isSlipBowl);
  const drawMethodDetail = getDrawMethod(drawMethod);
  const drawAccessSummary =
    drawAccessMode === DRAW_ACCESS_MODE_SELECTED
      ? `${validDrawAllowedUserIds.length + 1} can draw`
      : "Everyone can draw";
  const memberSummary = `${members.length} member${members.length === 1 ? "" : "s"}`;
  // Pending invites and the draw allow-list are only rendered for the owner, so
  // the tiles do not leak them either.
  const peopleSummary =
    isOwner && pendingInviteCount > 0
      ? `${memberSummary} • ${pendingInviteCount} pending`
      : memberSummary;
  const drawingSummary = isOwner
    ? `${drawMethodDetail.label} • ${drawAccessSummary}`
    : drawMethodDetail.label;
  const activeAddLinkCount = addLinks.filter(
    (link) => !link.revoked_at && Math.max(0, Number(link.max_adds || 0) - Number(link.adds_used || 0)) > 0
  ).length;
  const addLinkSummary =
    addLinks.length === 0
      ? "None yet"
      : `${activeAddLinkCount} active of ${addLinks.length}`;

  return (
    <div className="page-container py-6 sm:py-8">
      <div className="mx-auto max-w-4xl">
        <header className="page-hero mb-6">
          {/* Reversed at sm+ so the actions sit top-right on desktop while
              staying above a full-width name field on a phone. */}
          <div className="flex flex-col gap-4 sm:flex-row-reverse sm:items-start sm:justify-between">
            <div className="flex flex-wrap items-center gap-3 sm:flex-col sm:items-end">
              <button onClick={() => navigate(`/bowl/${bowlId}`)} className="btn btn-secondary">
                <span aria-hidden="true">←</span> Back
              </button>
              {!isLoading && currentUserId && <AutosaveStatus status={saveStatus} quiet />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex min-h-[1.375rem] items-center gap-2">
                <p className="eyebrow">Bowl settings</p>
                {isLoading ? heldBowl && (
                  <span className={BADGE_CLASS}>{heldBowl.role}</span>
                ) : currentUserId && (
                  <span className={BADGE_CLASS}>
                    {isOwner ? "Owner" : "Member"}
                  </span>
                )}
              </div>
              {isLoading ? (
                // The same box the name is edited in, or the plain heading a
                // member sees, so the name does not move when it becomes one.
                <h1 className={heldBowl && heldBowl.role !== "Owner" ? NAME_HEADING_CLASS : `${NAME_BOX_CLASS} truncate`}>
                  {heldBowl?.name || <span className="sr-only">Bowl Settings</span>}
                  {!heldBowl?.name && <span aria-hidden="true" className="skeleton-block inline-block h-5 w-40 rounded align-middle" />}
                </h1>
              ) : isOwner ? (
                <>
                  {/* The name is the page's heading; owners get to edit it in
                      place rather than in a panel of its own. */}
                  <h1 className="sr-only">{bowlName}</h1>
                  <input
                    id="bowl-name-input"
                    name="bowl_name"
                    aria-label="Bowl name"
                    type="text"
                    value={editableBowlName}
                    onChange={(e) => setEditableBowlName(e.target.value)}
                    maxLength={120}
                    className={`${NAME_BOX_CLASS} transition hover:border-slate-700 focus:border-rose-500 focus:outline-none`}
                  />
                </>
              ) : (
                <h1 className={NAME_HEADING_CLASS}>
                  {bowlName}
                </h1>
              )}
            </div>
          </div>

          {(isLoading || currentUserId) && (
            <SettingsSectionNav
              className="mt-6"
              isLoading={isLoading}
              items={[
                { href: "#drawing", label: "Drawing", value: drawingSummary },
                ...(hasMovieTiles ? [
                  { href: "#starter-pack", label: "Starter pack", value: starterPackSummary },
                  { href: "#streaming", label: "Streaming", value: streamingSummary },
                ] : []),
                { href: "#people", label: "People", value: peopleSummary },
                ...(hasMovieTiles ? [{ href: "#add-links", label: "Add links", value: addLinkSummary }] : []),
              ]}
            />
          )}
        </header>

        {isLoading && <SettingsSkeleton />}
        {!isLoading && currentUserId && saveStatus === "error" && (
          <div
            role="alert"
            className="sticky bottom-4 z-20 mb-4 flex flex-col gap-3 rounded-xl border border-rose-500/60 bg-rose-950/90 px-4 py-3 text-sm text-rose-100 shadow-lg backdrop-blur sm:flex-row sm:items-center sm:justify-between"
          >
            <div>
              <p className="font-semibold">Your changes haven&apos;t been saved.</p>
              <p className="mt-0.5 text-rose-200/90">
                {saveError?.message || "Something went wrong while saving. Check your connection and try again."}
              </p>
            </div>
            <button type="button" onClick={retrySave} className="btn btn-primary shrink-0">
              Retry
            </button>
          </div>
        )}
        {!isLoading && errorMessage && <div className="status-error mb-4">{errorMessage}</div>}
        {!isLoading && actionMessage && <div className="status-success mb-4">{actionMessage}</div>}

        {!isLoading && (
          <div className="space-y-4">
            {/* Gated on load: naming the wrong method, even for a frame, is
                exactly the falsehood this setting exists to prevent. */}
            <section id="drawing" tabIndex={-1} className="panel scroll-mt-24" aria-labelledby="drawing-heading">
              <h2 id="drawing-heading" className="section-title">Drawing</h2>
              <div className="mt-4">
                <h3 className="eyebrow">Draw method</h3>
                {isOwner ? (
                  <>
                    <div className="mt-3 space-y-2">
                      {DRAW_METHOD_OPTIONS.map((method) => {
                        const inputId = `draw-method-${method.id}`;
                        const isSelected = drawMethod === method.id;
                        return (
                          <label
                            key={method.id}
                            htmlFor={inputId}
                            className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${
                              isSelected
                                ? "border-rose-700 bg-rose-950/30"
                                : "border-slate-700 bg-slate-950/35 hover:border-slate-600 hover:bg-slate-900/60"
                            }`}
                          >
                            <input
                              id={inputId}
                              name="draw_method"
                              type="radio"
                              className="mt-1"
                              value={method.id}
                              checked={isSelected}
                              onChange={(e) => setDrawMethod(e.target.value)}
                            />
                            <DrawMethodMark drawMethod={method.id} className="h-9 w-9 shrink-0" decorative />
                            <span className="min-w-0">
                              <span className="block text-sm font-semibold text-slate-100">{method.label}</span>
                              <span className="mt-0.5 block text-xs text-slate-400">{inBowlWords(bowlKind, method.description)}</span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <div className="surface-card mt-2 flex items-start gap-3 p-3">
                    <DrawMethodMark drawMethod={drawMethodDetail.id} className="h-9 w-9 shrink-0" decorative />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-100">{drawMethodDetail.label}</p>
                      <p className="mt-1 text-sm text-slate-400">{drawMethodDetail.description}</p>
                      <p className="mt-2 text-xs text-slate-500">Only the bowl owner can change this.</p>
                    </div>
                  </div>
                )}
              </div>

              {isOwner && (
                <div className="mt-6 border-t border-slate-800 pt-5">
                  <h3 className="eyebrow">Draw access</h3>
                  <p className="mt-1 text-sm text-slate-400">
                    You always can.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
                    <label
                      htmlFor="draw-access-all-members"
                      className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-100"
                    >
                      <input
                        id="draw-access-all-members"
                        name="draw_access_mode"
                        type="radio"
                        value={DRAW_ACCESS_MODE_ALL}
                        checked={drawAccessMode === DRAW_ACCESS_MODE_ALL}
                        onChange={(e) => {
                          setDrawAccessMode(e.target.value);
                          setDrawAllowedUserIds([]);
                        }}
                      />
                      Everyone in bowl
                    </label>
                    <label
                      htmlFor="draw-access-selected-members"
                      className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-100"
                    >
                      <input
                        id="draw-access-selected-members"
                        name="draw_access_mode"
                        type="radio"
                        value={DRAW_ACCESS_MODE_SELECTED}
                        checked={drawAccessMode === DRAW_ACCESS_MODE_SELECTED}
                        onChange={(e) => setDrawAccessMode(e.target.value)}
                      />
                      Only selected members
                    </label>
                  </div>

                  {drawAccessMode === DRAW_ACCESS_MODE_SELECTED && (
                    <div className="surface-card mt-3 p-3">
                      <div className="space-y-1.5">
                        {members
                          .filter((member) => member?.user_id === ownerId)
                          .map((member) => (
                            <p key={member.user_id} className="text-sm text-slate-400">
                              {getProfileDisplayName(member.profiles, member.user_id)}{" "}
                              <span className="text-xs">(always allowed)</span>
                            </p>
                          ))}
                        {members
                          .filter((member) => member?.user_id && member.user_id !== ownerId)
                          .map((member) => {
                            const displayName = getProfileDisplayName(member.profiles, member.user_id);
                            const checkboxId = `draw-access-member-${member.user_id}`;
                            return (
                              <label
                                key={member.user_id}
                                htmlFor={checkboxId}
                                className="flex min-h-9 w-full cursor-pointer items-center gap-2 text-sm text-slate-100"
                              >
                                <input
                                  id={checkboxId}
                                  name="draw_access_allowed_members"
                                  type="checkbox"
                                  checked={drawAllowedUserIds.includes(member.user_id)}
                                  onChange={(event) => {
                                    const checked = event.target.checked;
                                    setDrawAllowedUserIds((prev) => {
                                      if (checked) {
                                        return prev.includes(member.user_id) ? prev : [...prev, member.user_id];
                                      }
                                      return prev.filter((id) => id !== member.user_id);
                                    });
                                  }}
                                />
                                <span className="truncate">{displayName}</span>
                              </label>
                            );
                          })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            {!isSlipBowl && (
              <>
                <StarterPackSection bowlId={bowlId} isOwner={isOwner} onSummaryChange={setStarterPackSummary} />
                <BowlServiceChart bowlId={bowlId} onSummaryChange={setStreamingSummary} />
              </>
            )}

            <section id="people" tabIndex={-1} className="panel scroll-mt-24" aria-labelledby="people-heading">
              <div className="flex items-start justify-between gap-3">
                <h2 id="people-heading" className="section-title">People</h2>
                <span className="shrink-0 rounded-full border border-slate-700 bg-slate-950/60 px-3 py-1 text-xs font-semibold text-slate-300">
                  {memberSummary}
                </span>
              </div>
              {!isOwner && (
                <p className="mt-1 text-sm text-slate-400">Only the bowl owner can invite or remove members.</p>
              )}

              <div className="mt-4 space-y-2">
                {members.length === 0 ? (
                  <p className="surface-card px-3.5 py-3 text-sm text-slate-400">No members found.</p>
                ) : (
                  members.map((m) => {
                    const displayName = getProfileDisplayName(m.profiles, m.user_id);
                    const isOwnerRole = m.role === "Owner";

                    return (
                      <div
                        key={m.user_id}
                        className="surface-card flex items-center justify-between gap-3 px-3.5 py-3"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            aria-hidden="true"
                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-950/70 text-xs font-semibold uppercase text-slate-400"
                          >
                            {getDisplayInitial(displayName)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-slate-100">{displayName}</p>
                            <p className="text-xs text-slate-400">{m.role}</p>
                          </div>
                        </div>

                        {isOwner && !isOwnerRole && (
                          <button
                            onClick={() => handleRemoveMember(m.user_id)}
                            className="btn btn-secondary shrink-0 px-3 py-1.5 text-sm"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {isOwner && (
                <div className="mt-6 border-t border-slate-800 pt-5">
                  <h3 className="eyebrow">Invite people</h3>
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <Link className="btn btn-secondary" to={`/invites?bowl=${bowlId}#invite-people`}>
                      Invite people
                    </Link>
                    {pendingInviteCount > 0 && (
                      <Link
                        className="text-sm font-medium text-rose-300 hover:text-rose-200"
                        to={`/invites?bowl=${bowlId}#sent`}
                      >
                        {pendingInviteCount} pending
                      </Link>
                    )}
                  </div>
                </div>
              )}

              {isOwner && members.some((member) => member.user_id !== ownerId) && (
                <div className="mt-6 border-t border-slate-800 pt-5">
                  <h3 className="eyebrow">Transfer ownership</h3>
                  <p className="mt-1 text-sm text-slate-400">
                    They get these settings. You stay as a member.
                  </p>
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <select
                      aria-label="New bowl owner"
                      value={transferOwnerId}
                      onChange={(event) => setTransferOwnerId(event.target.value)}
                      className="input-field sm:flex-1"
                    >
                      <option value="">Choose a member</option>
                      {members
                        .filter((member) => member.user_id !== ownerId)
                        .map((member) => (
                          <option key={member.user_id} value={member.user_id}>
                            {getProfileDisplayName(member.profiles, member.user_id)}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-secondary shrink-0"
                      disabled={!transferOwnerId || isTransferring}
                      onClick={() => { void handleTransferOwnership(); }}
                    >
                      {isTransferring ? "Transferring..." : "Transfer bowl"}
                    </button>
                  </div>
                </div>
              )}
            </section>

            {currentUserId && !isSlipBowl && (
              <section id="add-links" tabIndex={-1} className="panel scroll-mt-24" aria-labelledby="add-links-heading">
                <h2 id="add-links-heading" className="section-title">Add links</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Anyone with the link can add a few movies, no account needed.
                </p>

                <form
                  onSubmit={handleCreateAddLink}
                  className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end"
                >
                  <div>
                    <label htmlFor="add-link-max-adds" className="mb-1 block text-sm text-slate-300">
                      Allowed adds
                    </label>
                    <input
                      id="add-link-max-adds"
                      name="add_link_max_adds"
                      type="number"
                      min="1"
                      step="1"
                      value={newAddLinkMaxAdds}
                      onChange={(e) => setNewAddLinkMaxAdds(e.target.value)}
                      className="input-field w-36"
                    />
                  </div>
                  <div className="sm:flex-1">
                    <label
                      htmlFor="add-link-default-contributor-name"
                      className="mb-1 block text-sm text-slate-300"
                    >
                      Default contributor label
                    </label>
                    <input
                      id="add-link-default-contributor-name"
                      name="add_link_default_contributor_name"
                      type="text"
                      value={newAddLinkDefaultContributorName}
                      onChange={(e) => setNewAddLinkDefaultContributorName(e.target.value)}
                      placeholder="Dad"
                      className="input-field"
                    />
                  </div>
                  <button type="submit" className="btn btn-secondary">
                    Create add link
                  </button>
                </form>

                {generatedAddLink && (
                  <div className="surface-card mt-3 p-3">
                    <p className="mb-1.5 text-xs text-slate-400">New add link</p>
                    <div className="flex items-center gap-2">
                      <input readOnly value={generatedAddLink} className="input-field flex-1 text-xs" />
                      <CopyButton
                        value={generatedAddLink}
                        ariaLabel="Copy new add link"
                        onCopied={() => setActionMessage("Add link copied.")}
                      />
                    </div>
                  </div>
                )}

                <div className="mt-4 space-y-2">
                  {addLinks.length === 0 ? (
                    <p className="surface-card px-3.5 py-3 text-sm text-slate-400">No add links yet.</p>
                  ) : (
                    addLinks.map((link) => {
                      const remainingAdds = Math.max(
                        0,
                        Number(link.max_adds || 0) - Number(link.adds_used || 0)
                      );
                      const linkUrl = buildAddLinkUrl(link.token);
                      // Mirrors the delete and relabel policies: the owner or the
                      // link's creator. Anyone else would only be refused by RLS.
                      const canManageLink = isOwner || link.created_by === currentUserId;
                      const status = link.revoked_at
                        ? { label: "Revoked", tone: "border-rose-800/70 bg-rose-950/40 text-rose-300" }
                        : remainingAdds === 0
                          ? { label: "Exhausted", tone: "border-amber-800/70 bg-amber-950/40 text-amber-300" }
                          : { label: "Active", tone: "border-emerald-800/70 bg-emerald-950/40 text-emerald-300" };

                      return (
                        <div key={link.id} className="surface-card p-3.5 transition hover:border-slate-600">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider ${status.tone}`}
                                >
                                  {status.label}
                                </span>
                                <span className="text-sm font-medium text-slate-100">
                                  {remainingAdds} of {link.max_adds} adds remaining
                                </span>
                              </div>
                              <p className="mt-2 truncate text-xs text-slate-400">{linkUrl}</p>
                            </div>
                            <div className="flex shrink-0 gap-2">
                              <CopyButton
                                value={linkUrl}
                                ariaLabel="Copy add link"
                                onCopied={() => setActionMessage("Add link copied.")}
                              />
                              {canManageLink && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    void handleDeleteAddLink(link.id);
                                  }}
                                  className="btn btn-danger px-3 py-1.5 text-sm"
                                >
                                  Delete
                                </button>
                              )}
                            </div>
                          </div>
                          <label
                            htmlFor={`add-link-label-${link.id}`}
                            className="mt-3 block text-xs text-slate-400"
                          >
                            Contributor label
                            <input
                              id={`add-link-label-${link.id}`}
                              type="text"
                              value={editingAddLinkNames[link.id] ?? ""}
                              readOnly={!canManageLink}
                              onChange={(event) =>
                                setEditingAddLinkNames((prev) => ({
                                  ...prev,
                                  [link.id]: event.target.value,
                                }))
                              }
                              placeholder="Link Guest"
                              className={`input-field mt-1 text-sm${canManageLink ? "" : " cursor-default opacity-70"}`}
                            />
                          </label>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>
            )}

            {!isOwner && currentUserId && (
              <section className="panel-muted border border-amber-900/60 bg-amber-950/10 sm:flex sm:items-center sm:justify-between sm:gap-4">
                <div>
                  <h2 className="text-base font-semibold text-amber-300">Leave bowl</h2>
                  <p className="mt-1 text-sm text-slate-400">
                    You will be removed from this bowl and can rejoin only by invite.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLeaveBowl}
                  className="btn mt-3 shrink-0 border border-amber-800 bg-amber-950/40 text-amber-300 hover:bg-amber-900/40 sm:mt-0"
                >
                  Leave bowl
                </button>
              </section>
            )}

            {isOwner && (
              <section className="panel-muted border border-rose-900/60 bg-rose-950/10">
                <h2 className="text-sm font-semibold uppercase tracking-[0.16em] text-rose-400">Danger zone</h2>
                <p className="mt-2 text-base font-semibold text-slate-100">Delete bowl</p>
                <p className="mt-1 text-sm text-slate-400">
                  {inBowlWords(bowlKind, "Permanently deletes this bowl, including movies, members, and pending invites.")}
                </p>
                <form onSubmit={handleDeleteBowl} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                  <input
                    id="delete-bowl-confirm"
                    name="delete_bowl_confirm"
                    type="text"
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    placeholder='Type "DELETE"'
                    className="input-field sm:flex-1"
                    autoComplete="off"
                  />
                  <button
                    type="submit"
                    disabled={isDeletingBowl || !isDeleteConfirmed}
                    className="btn btn-danger shrink-0"
                  >
                    {isDeletingBowl ? "Deleting..." : "Delete bowl"}
                  </button>
                </form>
              </section>
            )}
          </div>
        )}
      </div>
      <ConfirmDialog {...confirmDialogProps} />
    </div>
  );
}
