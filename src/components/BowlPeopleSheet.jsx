import { useCallback, useRef, useState } from "react";
import BowlJoinCode from "./BowlJoinCode";
import BowlMixCode from "./BowlMixCode";
import useModalFocus from "../hooks/useModalFocus";
import BowlCountGlyph from "./BowlCountGlyph";
import PeopleGlyph from "./PeopleGlyph";
import DrawMethodMark from "./DrawMethodMark";
import FinishByPicker from "./FinishByPicker";
import SkipSeenToggle from "./SkipSeenToggle";
import { sortRowsByTurn } from "../utils/rotationTurns";
import { useBowlKind } from "../context/BowlKindContext";
import { countSlips, inBowlWords } from "../utils/slips";

// The owner's mark: a badge on the corner of their initial, the way the
// draw method's person badge sits on its slip.
function OwnerBadge() {
  return (
    <span
      aria-hidden="true"
      className="absolute -bottom-1 -right-1 grid h-[1.05rem] w-[1.05rem] place-items-center rounded-full bg-rose-600 text-white ring-2 ring-slate-900"
    >
      <svg viewBox="0 0 24 24" className="h-[0.7rem] w-[0.7rem]" fill="currentColor">
        <path d="M3 18h18l-1.5-9-4.5 4-3-7-3 7-4.5-4z" />
      </svg>
    </span>
  );
}

// A friend visiting tonight: a little bowl on the corner of their initial,
// because they brought their own.
function FriendBadge() {
  return (
    <span
      aria-hidden="true"
      data-testid="friend-badge"
      className="absolute -bottom-1 -right-1 grid h-[1.05rem] w-[1.05rem] place-items-center rounded-full bg-sky-600 text-white ring-2 ring-slate-900"
    >
      <svg viewBox="0 0 24 24" className="h-[0.7rem] w-[0.7rem]" fill="currentColor">
        <path d="M3 9h18a9 9 0 0 1-18 0z" />
      </svg>
    </span>
  );
}

function OneBowlGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 32 20" className="h-5 w-8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 7h16a8 8 0 0 1-16 0z" />
      <path d="M13 18h6" />
    </svg>
  );
}

function AllBowlsGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 32 20" className="h-5 w-8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 8h9a4.5 4.5 0 0 1-9 0z" />
      <path d="M11.5 8h9a4.5 4.5 0 0 1-9 0z" />
      <path d="M22 8h9a4.5 4.5 0 0 1-9 0z" />
      <path d="M4 16h24" opacity="0.5" />
    </svg>
  );
}

/**
 * Just you: the bowl's turn is not being spent, so its walls stop mattering.
 * Two tiles choose between your titles here and your titles in every bowl,
 * each with its count, one per movie however many bowls hold it. Counts that
 * have not answered hold their place rather than read zero.
 */
function ForMyselfScope({ scope, onScopeChange, counts, bowlName, loadError = "", onRetry }) {
  // Without your movies there is nothing to count or draw, so the tiles give
  // way to the failure and a way to ask again, not to an unexplained dim Draw.
  if (loadError) {
    return (
      <div role="alert" className="status-error mt-4 flex items-center justify-between gap-3 rounded-2xl px-3 py-2.5 text-sm">
        <span>{loadError}</span>
        {onRetry && (
          <button type="button" className="btn btn-secondary shrink-0" onClick={onRetry}>
            Try again
          </button>
        )}
      </div>
    );
  }
  const options = [
    { id: "bowl", label: bowlName || "This bowl", count: counts?.bowl, glyph: <OneBowlGlyph /> },
    { id: "all", label: "All my bowls", count: counts?.all, glyph: <AllBowlsGlyph /> },
  ];
  return (
    <div role="radiogroup" aria-label="Draw from" className="mt-4 grid grid-cols-2 gap-2">
      {options.map((option) => {
        const on = scope === option.id;
        const isEmpty = option.count === 0;
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={typeof option.count === "number"
              ? `${option.label}, ${option.count === 1 ? "1 of your movies" : `${option.count} of your movies`}`
              : option.label}
            disabled={isEmpty}
            onClick={() => onScopeChange(option.id)}
            className={`flex min-w-0 flex-col items-start gap-1.5 rounded-2xl border px-3 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-800/60 disabled:opacity-40 ${
              on ? "border-rose-500/80 bg-rose-950/40 text-slate-100" : "border-slate-700 bg-slate-950/40 text-slate-400 hover:border-slate-600"
            }`}
          >
            <span className={on ? "text-rose-300" : "text-slate-500"}>{option.glyph}</span>
            <span className="w-full truncate text-sm font-semibold" aria-hidden="true">{option.label}</span>
            <span aria-hidden="true" className={`inline-flex items-center gap-1 text-xs font-semibold ${on ? "text-slate-300" : "text-slate-500"}`}>
              <BowlCountGlyph kind="movies" className="h-3.5 w-3.5" />
              {typeof option.count === "number" ? option.count : <span className="skeleton-block inline-block h-3 w-4 rounded" />}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Initial({ children, dashed = false, tone = "idle", badge = null }) {
  const tones = {
    idle: "border-slate-700 bg-slate-950/70 text-slate-300",
    invite: "border-rose-800 bg-transparent text-rose-300",
    friend: "border-sky-700 bg-transparent text-sky-300",
  };
  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-sm font-semibold uppercase ${
        dashed ? "border-dashed" : ""
      } ${tones[tone]}`}
    >
      {children}
      {badge}
    </span>
  );
}

// Here or not: a filled rose check for someone on the couch, an empty ring
// for someone who isn't. Nothing to read.
function HereCheck({ here }) {
  return (
    <span
      aria-hidden="true"
      className={`ml-1 grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 transition ${
        here ? "border-rose-500 bg-rose-600 text-white" : "border-slate-600 bg-transparent text-transparent"
      }`}
    >
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
    </span>
  );
}

function describeRow(row, showLeftOut, showCounts, isNext, kind, isAway = false) {
  if (isAway) return `${row.name}${row.isYou ? " (you)" : ""}: not here tonight`;
  const role = row.isOwner ? ", owner" : row.isMixGuest ? ", visiting tonight" : "";
  const you = row.isYou ? " (you)" : "";
  const next = isNext ? ", up next" : "";
  if (!showCounts) return `${row.name}${you}${role}${next}`;
  const leftOut = showLeftOut && row.isLeftOut ? ", left out by tonight's filters" : "";
  return `${row.name}${you}${role}${next}: ${countSlips(kind, row.count)} in the draw${leftOut}`;
}

/**
 * The people behind the people count under the bowl: who is in it, how many of
 * their movies are in tonight's draw, and for the owner, who is still invited
 * and the way to invite more. When filters leave someone out the count turns
 * into a reached/total ratio and that person is dimmed with an amber zero.
 * Until the filters' pool is known the counts are left off, the way the stat
 * line offers "Preview filter matches" instead of a number.
 *
 * On a rotation bowl `turns` puts the list in the order the next draws will
 * reach people, and whoever is up next wears the rotation slip -- everyone
 * tied for the next turn wears it, because chance decides between them. The
 * list waits for that order rather than reshuffling under the reader when it
 * arrives (`isOrderPending`); without one it keeps its usual order.
 *
 * It is also where tonight's room is chosen. With `onToggleHere` each member
 * carries a check: unchecked, their slips sit the draw out. Opened from the
 * draw button (`mode="draw"`) it ends in Draw -- that step is
 * the draw's confirmation, which is why the button is a tap, not a hold.
 * "Don't ask again" skips it on this device, and the same box here, reached
 * from the people count, is how it comes back.
 */
export default function BowlPeopleSheet({
  rows = [],
  invites = [],
  status = "ready",
  memberCount = null,
  reach = null,
  showLeftOut = false,
  showCounts = true,
  isOwner = false,
  onInvite,
  onClose,
  turns = null,
  isOrderPending = false,
  awayKeys = [],
  onToggleHere = null,
  mode = "list",
  skipAsk = false,
  onSkipAskChange = null,
  onDraw = null,
  canDraw = true,
  drawsForMyself = false,
  forMyself = null,
  finishBy = null,
  skipSeen = null,
  mix = null,
  joinCode = null,
}) {
  const kind = useBowlKind();
  const awayCount = rows.filter((row) => (row.isMember || row.isMixGuest) && awayKeys.includes(row.key)).length;
  const leftOutCount = reach ? reach.totalCount - reach.reachedCount : 0;
  const showReach = showLeftOut && leftOutCount > 0;
  // Tonight's friends count as people in the room, on top of the bowl's own.
  const friendCount = rows.filter((row) => row.isMixGuest).length;
  const shownCount = (memberCount ?? rows.filter((row) => row.key.startsWith("user:") && !row.isMixGuest).length) + friendCount;
  const dialog = useRef(null);
  const invoker = useRef(document.activeElement);
  const getInvoker = useCallback(() => invoker.current, []);
  useModalFocus(dialog, { onEscape: onClose, getInvoker });
  const isLoading = status === "loading" || (status === "ready" && isOrderPending);
  const shownRows = isLoading ? [] : sortRowsByTurn(rows, turns);
  // A code takes the list's place: "friends" for one evening, "join" for good.
  const [shownCode, setShownCode] = useState(null);
  const closeCode = () => setShownCode(null);

  return (
    <div className="modal-overlay modal-overlay-rise z-[70]" role="presentation" onClick={onClose}>
      <div
        ref={dialog}
        tabIndex={-1}
        className="modal-surface max-h-[92dvh] max-w-md overflow-y-auto p-5 sm:p-6"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bowl-people-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <h3 id="bowl-people-title" className="flex items-center gap-2 text-lg font-semibold text-slate-100">
            <PeopleGlyph className={`h-5 w-5 ${showReach ? "text-amber-300" : awayCount ? "text-rose-300" : "text-slate-400"}`} />
            {awayCount > 0 && !showReach ? (
              <span className="text-rose-200">
                {shownCount - awayCount}/{shownCount}
                <span className="sr-only"> people here</span>
              </span>
            ) : showReach ? (
              <span className="text-amber-200">
                {reach.reachedCount}/{reach.totalCount}
                <span className="sr-only">{inBowlWords(kind, " people have a movie in tonight's draw")}</span>
              </span>
            ) : (
              <span>
                {shownCount}
                <span className="sr-only">{shownCount === 1 ? " person in this bowl" : " people in this bowl"}</span>
              </span>
            )}
          </h3>
          <button type="button" onClick={onClose} className="icon-btn shrink-0" aria-label="Close">✕</button>
        </div>

        {shownCode === "join" && joinCode ? (
          <BowlJoinCode
            getCode={joinCode.getCode}
            setWatching={joinCode.setWatching}
            memberCount={rows.filter((row) => row.isMember).length}
            onDone={closeCode}
          />
        ) : shownCode === "friends" && mix ? (
          <BowlMixCode
            getLink={mix.getLink}
            setWatching={mix.setWatching}
            guestCount={friendCount}
            onDone={closeCode}
          />
        ) : status === "error" ? (
          <p className="mt-4 text-sm text-slate-400">Couldn&apos;t load who is in this bowl. Try again in a moment.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-800/80" aria-busy={isLoading || undefined}>
            {isLoading && shownRows.length === 0 && Array.from({ length: Math.min(shownCount || 3, 6) }, (_, index) => (
              <li key={`placeholder-${index}`} className="flex items-center gap-3 py-2.5" aria-hidden="true">
                <span className="skeleton-block h-9 w-9 rounded-full" />
                <span className="skeleton-block h-4 w-28 rounded" />
              </li>
            ))}
            {shownRows.map((row) => {
              const isAway = awayKeys.includes(row.key);
              const isLeftOut = !isAway && showLeftOut && row.isLeftOut;
              const isNext = !isAway && turns?.get(row.key) === 0;
              // Only members and tonight's friends can be away: a link guest or
              // someone who left has no seat to be missing from, so their slips
              // always stay in.
              const canToggle = Boolean(onToggleHere) && (row.isMember || row.isMixGuest);
              const Row = canToggle ? "button" : "div";
              return (
                <li
                  key={row.key}
                  aria-label={describeRow(row, showLeftOut, showCounts, isNext, kind, isAway)}
                  data-left-out={isLeftOut || undefined}
                  data-up-next={isNext || undefined}
                  data-away={isAway || undefined}
                >
                  <Row
                    {...(canToggle ? {
                      type: "button",
                      onClick: () => onToggleHere(row.key),
                      "aria-pressed": !isAway,
                      "aria-label": `${row.name}${row.isYou ? " (you)" : ""} is here`,
                    } : {})}
                    className={`flex w-full items-center gap-3 py-2.5 text-left ${canToggle ? "rounded-xl transition hover:bg-slate-800/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-800/60" : ""}`}
                  >
                    <span className={isLeftOut ? "opacity-50" : isAway ? "opacity-70" : undefined}>
                      <Initial badge={row.isOwner ? <OwnerBadge /> : row.isMixGuest ? <FriendBadge /> : null}>{row.initial}</Initial>
                    </span>
                    <span className={`min-w-0 flex-1 truncate font-medium ${isAway ? "text-slate-400" : isLeftOut ? "text-slate-500" : "text-slate-100"}`} aria-hidden="true">
                      {row.name}
                      {row.isYou && <span className="font-normal text-slate-500"> (you)</span>}
                    </span>
                    {isNext && (
                      <span aria-hidden="true" className="shrink-0">
                        <DrawMethodMark drawMethod="rotation" className="block h-7 w-7" />
                      </span>
                    )}
                    {showCounts && !isAway && (
                      <span
                        aria-hidden="true"
                        className={`inline-flex items-center gap-1 text-sm font-semibold ${isLeftOut ? "text-amber-300" : "text-slate-400"}`}
                      >
                        <BowlCountGlyph kind={kind} className="h-4 w-4" />
                        {row.count}
                      </span>
                    )}
                    {canToggle && <HereCheck here={!isAway} />}
                  </Row>
                </li>
              );
            })}
            {isOwner && mode !== "draw" && invites.map((invite) => (
              <li key={invite.id} className="flex items-center gap-3 py-2.5">
                <Initial dashed>?</Initial>
                <span className="min-w-0 flex-1 truncate text-slate-400">{invite.invited_email}</span>
                <span className="text-sm text-slate-400">Invited</span>
              </li>
            ))}
          </ul>
        )}

        {mix && !isLoading && !shownCode && status !== "error" && (
          <button
            type="button"
            onClick={() => setShownCode("friends")}
            className="mt-1 flex w-full items-center gap-3 rounded-xl py-2.5 font-semibold text-sky-300 transition hover:text-sky-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-800/60"
          >
            <Initial dashed tone="friend">
              <span className="text-xl font-normal leading-none">+</span>
            </Initial>
            Friends
          </button>
        )}
        {isOwner && mode !== "draw" && !shownCode && (
          <div className="mt-2 flex items-center gap-3">
            <button
              type="button"
              onClick={onInvite}
              className="flex min-w-0 flex-1 items-center gap-3 rounded-xl py-2.5 font-semibold text-rose-300 transition hover:text-rose-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-800/60"
            >
              <Initial dashed tone="invite">
                <span className="text-xl font-normal leading-none">+</span>
              </Initial>
              Invite people
            </button>
            {/* For someone in the room: nothing to type and no mail. It waits
                for the list, which is how the sheet knows who is new. */}
            {joinCode && !isLoading && status !== "error" && (
              <button
                type="button"
                onClick={() => setShownCode("join")}
                className="icon-btn shrink-0 border-rose-900 text-rose-300 hover:text-rose-200"
                aria-label="Show a code to join this bowl"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
                  <rect x="3" y="3" width="7" height="7" rx="1.5" />
                  <rect x="14" y="3" width="7" height="7" rx="1.5" />
                  <rect x="3" y="14" width="7" height="7" rx="1.5" />
                  <path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 20h2M20 14v2" />
                </svg>
              </button>
            )}
          </div>
        )}

        {/* The other question a draw answers: how late the movie may run. */}
        {mode === "draw" && finishBy && !shownCode && <FinishByPicker className="mt-3" {...finishBy} />}

        {/* In the list too, so it can be reached where Draw no longer asks. */}
        {skipSeen && !shownCode && <SkipSeenToggle className="mt-2" {...skipSeen} />}

        {mode === "draw" && drawsForMyself && forMyself && !shownCode && (
          <ForMyselfScope {...forMyself} />
        )}

        {!shownCode && (onSkipAskChange || mode === "draw") && <div className="mt-4 flex items-center justify-between gap-3">
          {onSkipAskChange ? (
            <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-slate-400">
              <input
                type="checkbox"
                checked={skipAsk}
                onChange={(event) => onSkipAskChange(event.target.checked)}
                className="h-4 w-4 accent-rose-600"
              />
              Don&apos;t ask again
            </label>
          ) : <span />}
          {mode === "draw" && (
            <button
              type="button"
              onClick={onDraw}
              disabled={!canDraw}
              className="btn btn-primary min-w-28 gap-2 disabled:opacity-50"
            >
              {/* Just you: the same person mark as My Movies' "Draw for
                  myself", because that is the draw this becomes. */}
              {drawsForMyself && (
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>
              )}
              {drawsForMyself ? "Draw for myself" : "Draw"}
            </button>
          )}
        </div>}
      </div>
    </div>
  );
}
