import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router-dom";
import FeedbackSheet from "./FeedbackSheet";
import NavBowlSwitcher from "./NavBowlSwitcher";
import bowlImage from "../assets/movie-bowl.webp";

// Loaded on the first tap of ?, so the guide is not in every page's bundle.
const HelpSheet = lazy(() => import("./HelpSheet"));

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export default function TopNav({
  isSettingsRoute,
  isWatchListRoute = false,
  isInvitesRoute = false,
  isSoloDrawRoute = false,
  onSignOut,
  onAddMovie,
  homeBowlId = null,
  homeBowlName = "",
  showBowlSwitcher = false,
  isAuthenticated = true,
  pendingInviteCount = 0,
}) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [feedbackSource, setFeedbackSource] = useState(null);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const location = useLocation();
  // Help about a bowl means the bowl on screen, else home.
  const viewedBowlId = location.pathname.match(/^\/bowl\/([^/]+)/)?.[1] || null;
  const helpBowlId = (viewedBowlId && safeDecode(viewedBowlId)) || homeBowlId || null;
  const helpButtonRef = useRef(null);
  const navigate = useNavigate();
  // The TV's QR code lands here with ?feedback=tv. Open the sheet once per
  // arrival and drop the parameter, so a reload or Back is an ordinary visit.
  const feedbackParam = isAuthenticated ? new URLSearchParams(location.search).get("feedback") : null;
  const [handledFeedbackKey, setHandledFeedbackKey] = useState(null);
  if (feedbackParam != null && handledFeedbackKey !== location.key) {
    setHandledFeedbackKey(location.key);
    setFeedbackSource(feedbackParam === "tv" ? "tv" : "app");
  }
  useEffect(() => {
    if (feedbackParam == null) return;
    const params = new URLSearchParams(location.search);
    params.delete("feedback");
    const search = params.toString();
    navigate({ pathname: location.pathname, search: search ? `?${search}` : "", hash: location.hash }, { replace: true });
  }, [feedbackParam, location.pathname, location.search, location.hash, navigate]);
  const menuRef = useRef(null);
  const getMenuButton = useCallback(() => menuRef.current?.querySelector("button"), []);
  const [blockingOverlay, setBlockingOverlay] = useState(false);
  useEffect(() => {
    const update = () => setBlockingOverlay(Boolean(document.querySelector('[aria-modal="true"], [data-blocks-global-add]')));
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-modal", "data-blocks-global-add"] });
    return () => observer.disconnect();
  }, []);
  const hasPendingInvites = isAuthenticated && pendingInviteCount > 0;
  const pendingInviteLabel = `${pendingInviteCount} pending invite${
    pendingInviteCount === 1 ? "" : "s"
  }`;
  const badgeCount = pendingInviteCount > 9 ? "9+" : pendingInviteCount;

  useEffect(() => {
    if (!isMenuOpen) return undefined;

    const handlePointerDown = (event) => {
      if (!menuRef.current?.contains(event.target)) {
        setIsMenuOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setIsMenuOpen(false);
      }
    };

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isMenuOpen]);

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-slate-800/80 bg-slate-950/88 shadow-lg shadow-black/10 backdrop-blur-xl">
      <div className="page-container flex h-16 items-center justify-between gap-2">
        {/* The wordmark leads home; away from a bowl it hands that job to the
            switcher, which leads to the same place and names where it goes. */}
        {showBowlSwitcher && homeBowlName ? (
          <NavBowlSwitcher homeBowlName={homeBowlName} />
        ) : (
          <Link
            to={homeBowlId ? `/bowl/${homeBowlId}` : "/"}
            aria-label="Go to your home bowl"
            className="inline-flex min-w-0 items-center gap-2.5 rounded-xl text-lg min-[360px]:text-xl font-semibold tracking-tight text-slate-100 transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-800/60 sm:text-2xl"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center">
              <img
                src={bowlImage}
                alt=""
                aria-hidden="true"
                className="h-8 w-8 object-contain"
              />
            </span>
            Movie Bowl
          </Link>
        )}
        <div className="flex shrink-0 items-center gap-2">
          {/* Help sits back from +: a bare glyph, no box, quieter than the
              buttons people came for. */}
          {isAuthenticated && <button ref={helpButtonRef} type="button" disabled={blockingOverlay} className="flex h-11 w-9 disabled:opacity-45 items-center justify-center rounded-lg text-slate-500 transition hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70"
            aria-label="Help" title="Help"
            onClick={() => { setIsMenuOpen(false); setIsHelpOpen(true); }}>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8.6 8.8a3.4 3.4 0 1 1 4.8 3.1c-.9.4-1.4 1.2-1.4 2.2v.6" /><path d="M12 18.6h.01" strokeWidth="2.8" /></svg>
          </button>}
          {isAuthenticated && onAddMovie && <button type="button" className="icon-btn h-11 w-11 disabled:opacity-45"
            aria-label="Add a movie" title="Add a movie" disabled={blockingOverlay}
            onClick={() => { setIsMenuOpen(false); onAddMovie(); }}>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
          </button>}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={isMenuOpen}
            aria-label={
              hasPendingInvites
                ? `Navigation menu (${pendingInviteLabel})`
                : "Navigation menu"
            }
            className="icon-btn relative h-11 w-11"
            onClick={() => setIsMenuOpen((prev) => !prev)}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M4 6h16" />
              <path d="M4 12h16" />
              <path d="M4 18h16" />
            </svg>
            {hasPendingInvites && (
              <span
                aria-hidden="true"
                className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-none text-white"
              >
                {badgeCount}
              </span>
            )}
          </button>

          {isMenuOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-2 w-56 rounded-2xl border border-slate-700/80 bg-slate-900/95 p-2 shadow-2xl shadow-black/50 backdrop-blur-xl"
            >
              <Link
                to="/about"
                role="menuitem"
                onClick={() => setIsMenuOpen(false)}
                className="flex min-h-10 w-full items-center rounded-lg px-3 py-2 text-sm text-slate-200 transition hover:bg-slate-800 hover:text-white"
              >
                About
              </Link>
              {isAuthenticated ? (
                <>
                  <Link
                    to="/invites"
                    role="menuitem"
                    onClick={() => setIsMenuOpen(false)}
                    className={`flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm text-slate-200 transition hover:bg-slate-800 hover:text-white ${
                      isInvitesRoute ? "pointer-events-none bg-slate-800 text-slate-400" : ""
                    }`}
                  >
                    <span>Invitations</span>
                    {hasPendingInvites && (
                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[11px] font-bold leading-none text-white">
                        {badgeCount}
                      </span>
                    )}
                  </Link>
                  {import.meta.env.VITE_MOCK_KEEP_SOLO && <Link
                    to="/solo-draw"
                    role="menuitem"
                    onClick={() => setIsMenuOpen(false)}
                    className={`flex min-h-10 w-full items-center rounded-lg px-3 py-2 text-sm text-slate-200 transition hover:bg-slate-800 hover:text-white ${
                      isSoloDrawRoute ? "pointer-events-none bg-slate-800 text-slate-400" : ""
                    }`}
                  >
                    Solo draw
                  </Link>}
                  <Link
                    to="/watch-list"
                    role="menuitem"
                    onClick={() => setIsMenuOpen(false)}
                    className={`flex min-h-10 w-full items-center rounded-lg px-3 py-2 text-sm text-slate-200 transition hover:bg-slate-800 hover:text-white ${
                      isWatchListRoute ? "pointer-events-none bg-slate-800 text-slate-400" : ""
                    }`}
                  >
                    Watch History
                  </Link>
                  <Link
                    to="/settings"
                    role="menuitem"
                    onClick={() => setIsMenuOpen(false)}
                    className={`flex min-h-10 w-full items-center rounded-lg px-3 py-2 text-sm text-slate-200 transition hover:bg-slate-800 hover:text-white ${
                      isSettingsRoute ? "pointer-events-none bg-slate-800 text-slate-400" : ""
                    }`}
                  >
                    Settings
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { setIsMenuOpen(false); setFeedbackSource("app"); }}
                    className="flex min-h-10 w-full items-center rounded-lg px-3 py-2 text-sm text-slate-200 transition hover:bg-slate-800 hover:text-white"
                  >
                    Send feedback
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsMenuOpen(false);
                      onSignOut?.();
                    }}
                    className="mt-1 flex min-h-10 w-full items-center rounded-lg px-3 py-2 text-sm text-rose-300 transition hover:bg-rose-950/60 hover:text-rose-200"
                  >
                    Log out
                  </button>
                </>
              ) : (
                <Link
                  to="/login"
                  role="menuitem"
                  onClick={() => setIsMenuOpen(false)}
                  className="mt-1 flex min-h-10 w-full items-center rounded-lg px-3 py-2 text-sm text-rose-300 transition hover:bg-rose-950/60 hover:text-rose-200"
                >
                  Log in
                </Link>
              )}
            </div>
          )}
        </div>
        </div>
      </div>
      {/* Portalled: the header's backdrop blur would otherwise pin the sheet
          inside a 64px strip. */}
      {isHelpOpen && createPortal(
        <Suspense fallback={null}>
          <HelpSheet
            bowlId={helpBowlId}
            getInvoker={() => helpButtonRef.current}
            onClose={() => setIsHelpOpen(false)}
          />
        </Suspense>,
        document.body
      )}
      {feedbackSource && createPortal(
        <FeedbackSheet
          page={feedbackSource === "tv" ? "/tv" : null}
          getInvoker={getMenuButton}
          onClose={() => setFeedbackSource(null)}
        />,
        document.body
      )}
    </header>
  );
}
