import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import useSoloDrawPool from "./useSoloDrawPool";
import useSoloDraw from "./useSoloDraw";
import useSoloDrawReveal from "./useSoloDrawReveal";
import { groupSoloCandidatesByTitle } from "../utils/soloDrawSelection";

export const DRAW_FOR_MYSELF_SCOPES = Object.freeze({ bowl: "bowl", all: "all" });

/**
 * Drawing for yourself from a bowl's who's-here step: only you checked, so the
 * bowl's turn is not being spent and nothing ties the pick to this bowl's
 * walls. It draws from your own titles here, or from every bowl of yours.
 *
 * This is what solo draw became once the room could be chosen at the draw: a
 * second page offering the same draw with one person in it was a second way to
 * the same result. The persistence is unchanged -- `record_solo_draw` writes
 * your watch history only and stamps nothing in any bowl -- and so is the
 * reveal, the crowd and pluck of one slip per distinct title.
 *
 * The pool is read only while it can be used (`enabled`), and again whenever
 * `refreshKey` changes: the bowl page passes your titles in this bowl, so one
 * added a moment ago is in the draw. Scope is kept for this bowl visit only;
 * a television is shared, and a phone's "all my bowls" from last week should
 * not quietly widen tonight's draw.
 */
export default function useDrawForMyself({
  userId,
  bowlId,
  enabled = true,
  refreshKey = "",
  revealMinimumMs,
} = {}) {
  const { rows, isLoading, errorMessage: loadError, reload, removeRows } =
    useSoloDrawPool(userId, { enabled });
  const {
    draw,
    retrySave,
    dismissResult,
    clearError,
    isDrawing,
    errorMessage,
    canRetrySave,
  } = useSoloDraw();
  const { revealRun, isRevealing, revealCommittedDraw } = useSoloDrawReveal(
    revealMinimumMs ? { minimumMs: revealMinimumMs } : undefined
  );
  const [choice, setChoice] = useState({ bowlId, scope: DRAW_FOR_MYSELF_SCOPES.bowl });

  // The first read is the pool hook's own; only a later change asks again.
  const lastRefreshKey = useRef(refreshKey);
  useEffect(() => {
    if (lastRefreshKey.current === refreshKey) return;
    lastRefreshKey.current = refreshKey;
    if (enabled) reload();
  }, [enabled, refreshKey, reload]);

  const bowlRows = useMemo(
    () => rows.filter((row) => String(row.bowl_id) === String(bowlId)),
    [rows, bowlId]
  );
  const counts = useMemo(
    () => ({
      bowl: groupSoloCandidatesByTitle(bowlRows).length,
      all: groupSoloCandidatesByTitle(rows).length,
    }),
    [bowlRows, rows]
  );
  const requestedScope = choice.bowlId === bowlId ? choice.scope : DRAW_FOR_MYSELF_SCOPES.bowl;
  // Nothing of yours left here but titles elsewhere: "this bowl" would be a
  // draw of nothing, so the choice that can draw stands in for it.
  const scope =
    requestedScope === DRAW_FOR_MYSELF_SCOPES.bowl && counts.bowl === 0 && counts.all > 0
      ? DRAW_FOR_MYSELF_SCOPES.all
      : requestedScope;
  const scopedRows = scope === DRAW_FOR_MYSELF_SCOPES.all ? rows : bowlRows;
  const setScope = useCallback((next) => setChoice({ bowlId, scope: next }), [bowlId]);

  const reveal = useCallback(
    async (drawAction, drawPool, { originRect = null, prepareMovie = async (movie) => movie } = {}) => {
      const movie = await revealCommittedDraw(drawAction, {
        originRect,
        prepareMovie: (drawn) => {
          // Copies the draw removed leave the held pool before another draw.
          removeRows((drawn.removedCopies || []).map((copy) => copy.id));
          return prepareMovie(drawn);
        },
      });
      return movie ? { movie, pool: drawPool } : null;
    },
    [removeRows, revealCommittedDraw]
  );

  /** Draws from the chosen scope with the screen's filters, reveal included. */
  const run = useCallback(
    (filters, options) => {
      const drawPool = [...scopedRows];
      const drawOptions = { ...filters };
      return reveal((callbacks) => draw(drawPool, drawOptions, callbacks), drawPool, options);
    },
    [draw, reveal, scopedRows]
  );

  /** Finishes a draw whose save failed, with its original pick and request. */
  const retry = useCallback(
    (options) => reveal(retrySave, [...scopedRows], options),
    [reveal, retrySave, scopedRows]
  );

  return {
    scope,
    setScope,
    counts,
    scopedRows,
    isLoading,
    loadError,
    reload,
    revealRun,
    isBusy: isDrawing || isRevealing,
    errorMessage,
    canRetrySave,
    run,
    retry,
    clearError,
    dismissResult,
  };
}
