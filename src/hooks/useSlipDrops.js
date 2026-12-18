import { useEffect, useRef, useState } from "react";

// Long enough for the CSS drop (bowl-add-drop) to land before the next slip.
export const SLIP_DROP_MS = 1300;
// A long adding spree drops its last few, not a minute of slips.
export const MAX_SLIP_DROPS = 3;

function prefersReducedMotion() {
  try {
    return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  } catch {
    // No matchMedia means no preference to honour; the drop simply plays.
    return false;
  }
}

// After someone adds to this bowl, each title drops into the bowl as a slip --
// once the add sheet is closed, because it covers the bowl while it is open and
// stays open between adds. Only additions that landed while this page was up
// drop: anything already in the add session when the page mounted (a quick add
// on another route) is history, not news.
export default function useSlipDrops(bowlAdd, bowlId) {
  const additions = bowlAdd?.additions;
  const isSheetOpen = Boolean(bowlAdd?.open);
  const seen = useRef(null);
  const [queue, setQueue] = useState([]);

  if (seen.current === null) {
    seen.current = new Set((additions || []).map((entry) => entry.movie?.id));
  }

  useEffect(() => {
    if (isSheetOpen || !bowlId || !additions?.length) return;
    // Every unseen addition is spent here, other bowls' included, so a later
    // visit back to that bowl does not drop a slip added long before.
    const unseen = additions.filter((entry) => entry.movie?.id && !seen.current.has(entry.movie.id));
    unseen.forEach((entry) => seen.current.add(entry.movie.id));
    const fresh = unseen.filter((entry) => entry.bowlId === bowlId);
    if (!fresh.length || prefersReducedMotion()) return;
    // additions is newest first; the bowl receives them in the order they were added.
    const drops = fresh.slice(0, MAX_SLIP_DROPS).reverse()
      .map((entry) => ({ key: entry.movie.id, title: entry.movie.title || "" }));
    setQueue((current) => [...current, ...drops]);
  }, [additions, isSheetOpen, bowlId]);

  const current = queue[0] || null;
  useEffect(() => {
    if (!current) return undefined;
    const timer = setTimeout(() => setQueue((items) => items.slice(1)), SLIP_DROP_MS);
    return () => clearTimeout(timer);
  }, [current]);

  return current;
}
