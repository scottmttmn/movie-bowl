import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchOwnDrawWatchEntry } from "../lib/watchComments";
import { dismissHowWasIt, getHowWasItDraw, readDismissedHowWasIt } from "../utils/howWasIt";

/**
 * Whether the bowl page asks "How was it?" about its newest draw, and about
 * which one. It asks only someone the draw is in the history of -- members who
 * were away, and anyone who joined later, have no entry to rate -- and only
 * while they have not rated it. A thumb tapped on the card keeps it up for the
 * rest of the visit, so the others' thumbs can turn over where you tapped;
 * the next visit it is gone.
 *
 * `ratings` is the bowl's grouped thumbs, null until read: until they are
 * known the card cannot tell a rated draw from an unrated one, so it waits.
 */
export default function useHowWasIt({ enabled, userId, watched, ratings }) {
  const draw = useMemo(() => (enabled ? getHowWasItDraw(watched) : null), [enabled, watched]);
  const drawEventId = draw ? String(draw.drawEventId ?? draw.id) : null;

  // Bumped by ✕, so the saved list is read again; a ✕ that storage could not
  // keep is held here for the visit.
  const [dismissedHere, setDismissedHere] = useState([]);
  const savedDismissed = useMemo(
    () => (userId ? readDismissedHowWasIt(userId) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-read after each ✕
    [userId, dismissedHere]
  );
  const [entry, setEntry] = useState({ drawEventId: null, value: null });
  const [ratedHere, setRatedHere] = useState(null);
  // A thumb keeps the card up only while this draw stays on screen. Leaving
  // for another bowl and coming back is a new visit, even though the route
  // keeps this component mounted.
  const [shownDraw, setShownDraw] = useState(drawEventId);
  if (shownDraw !== drawEventId) {
    setShownDraw(drawEventId);
    setRatedHere(null);
  }

  useEffect(() => {
    if (!drawEventId || !userId) return undefined;
    let cancelled = false;
    fetchOwnDrawWatchEntry(drawEventId).then((value) => {
      if (!cancelled) setEntry({ drawEventId, value });
    });
    return () => {
      cancelled = true;
    };
  }, [drawEventId, userId]);

  const dismiss = useCallback(() => {
    if (!drawEventId) return;
    dismissHowWasIt(userId, drawEventId);
    setDismissedHere((current) => [...current, `${userId}:${drawEventId}`]);
  }, [drawEventId, userId]);

  const noteRated = useCallback(() => {
    if (drawEventId) setRatedHere(drawEventId);
  }, [drawEventId]);

  const ownEntry = entry.drawEventId === drawEventId ? entry.value : null;
  const group = drawEventId && ratings ? ratings.get(drawEventId) || { mine: null, others: [] } : null;
  const isDismissed = Boolean(drawEventId) && (
    savedDismissed.includes(drawEventId) || dismissedHere.includes(`${userId}:${drawEventId}`)
  );
  const show = Boolean(
    draw && ownEntry && group && !isDismissed && (group.mine == null || ratedHere === drawEventId)
  );

  return {
    movie: show ? draw : null,
    drawEventId: show ? drawEventId : null,
    entry: show ? ownEntry : null,
    group: show ? group : null,
    dismiss,
    noteRated,
  };
}
