import { Link } from "react-router-dom";
import bowlImage from "../assets/movie-bowl.webp";

// The header's menu: the places an account goes, and the television, as tiles,
// and the rest as one quiet line. See output/designs/header-menu.md.

// Solid rather than see-through: a backdrop blur nested inside the header's
// own never applies, so a translucent panel showed the page through it. The
// height cap lets it scroll on a phone held sideways instead of running off.
const PANEL =
  "absolute right-0 mt-2 max-h-[calc(100dvh-5.5rem)] w-72 overflow-y-auto overscroll-contain rounded-2xl border border-slate-700/80 bg-slate-900 p-2 shadow-2xl shadow-black/60";
const TILE =
  "relative flex aspect-[5/3] w-full flex-col items-center justify-center gap-2 rounded-xl bg-slate-800/70 text-xs font-semibold text-slate-200 ring-1 ring-inset ring-slate-700/60 transition hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70";
const TILE_HERE = "pointer-events-none bg-slate-800 ring-rose-400/50";
const FOOT =
  "flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium text-slate-400 transition hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70";
const FOOT_ROSE = "text-rose-300/90 hover:bg-rose-950/60 hover:text-rose-200";

export default function NavMenu({
  isAuthenticated,
  isSettingsRoute,
  isWatchListRoute,
  isInvitesRoute,
  pendingInviteCount,
  badgeCount,
  onClose,
  onFeedback,
  onTvRequest,
  onSignOut,
}) {
  const about = (
    <Link to="/about" role="menuitem" onClick={onClose} className={FOOT}>
      <BowlGlyph />About
    </Link>
  );

  if (!isAuthenticated) {
    return (
      <div role="menu" className={PANEL}>
        <div className="flex gap-1">
          {about}
          <Link to="/login" role="menuitem" onClick={onClose} className={`${FOOT} ${FOOT_ROSE}`}>
            <DoorGlyph flip />Log in
          </Link>
        </div>
      </div>
    );
  }

  const tile = (to, here, glyph, label, extra = null) => (
    <Link
      to={to}
      role="menuitem"
      onClick={onClose}
      aria-current={here ? "page" : undefined}
      className={`${TILE} ${here ? TILE_HERE : ""}`}
    >
      {glyph}
      {label}
      {extra}
    </Link>
  );

  return (
    <div role="menu" className={PANEL}>
      <div className="grid grid-cols-2 gap-2">
        {tile("/watch-list", isWatchListRoute, <TicketGlyph />, "Watched")}
        {tile("/invites", isInvitesRoute, <EnvelopeGlyph />, "Invites", pendingInviteCount > 0 ? (
          <span className="absolute right-1.5 top-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[11px] font-bold leading-none text-white">
            {badgeCount}
          </span>
        ) : null)}
        {tile("/settings", isSettingsRoute, <GearGlyph />, "Settings")}
        <button type="button" role="menuitem" onClick={onTvRequest} className={TILE}>
          <TvGlyph />
          On your TV
        </button>
      </div>
      <div className="mt-2 flex gap-1">
        {about}
        <button type="button" role="menuitem" onClick={onFeedback} className={FOOT}>
          <BubbleGlyph />Feedback
        </button>
        <button type="button" role="menuitem" onClick={onSignOut} className={`${FOOT} ${FOOT_ROSE}`}>
          <DoorGlyph />Log out
        </button>
      </div>
    </div>
  );
}

// The ticket is the Watched strip's, in its colour, so the two read as one place.
function TicketGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-7 w-7 text-sky-300" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z" /><path d="M9 6v12" strokeDasharray="2 2" /></svg>
  );
}

function EnvelopeGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-7 w-7 text-amber-300" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round"><rect x="3" y="5.5" width="18" height="13" rx="2.5" /><path d="m4 7.5 8 6 8-6" /></svg>
  );
}

function GearGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-7 w-7 text-slate-300" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
  );
}

function TvGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-7 w-7 text-violet-300" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round"><rect x="2.5" y="4.5" width="19" height="13" rx="2" /><path d="M8.5 20.5h7" /></svg>
  );
}

function BowlGlyph() {
  return <img src={bowlImage} alt="" aria-hidden="true" className="h-4 w-4 object-contain" />;
}

function BubbleGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="M4 5.5h16v10.5H10l-4.5 3.5V16H4z" /></svg>
  );
}

// Out of the door to log out; flipped, into it to log in.
function DoorGlyph({ flip = false }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
      <path d="M14 4H6.5A1.5 1.5 0 0 0 5 5.5v13A1.5 1.5 0 0 0 6.5 20H14" />
      {flip ? <path d="M20 12H10M13.5 8.5 10 12l3.5 3.5" /> : <path d="M10 12h10M17 8.5l3.5 3.5-3.5 3.5" />}
    </svg>
  );
}
