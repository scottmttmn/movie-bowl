import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router-dom";
import FeedbackSheet from "./FeedbackSheet";
import BowlLabels from "./BowlLabels";
import NavBowlSwitcher from "./NavBowlSwitcher";
import NavMenu from "./NavMenu";
import TvRequestSheet from "./TvRequestSheet";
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
  // "labels" names what is on a bowl's page; "ask" is the question box.
  const [helpMode, setHelpMode] = useState(null);
  const closeHelp = useCallback(() => setHelpMode(null), []);
  const getHelpButton = useCallback(() => helpButtonRef.current, []);
  const [isTvRequestOpen, setIsTvRequestOpen] = useState(false);
  const location = useLocation();
  // Help about a bowl means the bowl on screen, else home.
  const viewedBowlId = location.pathname.match(/^\/bowl\/([^/]+)/)?.[1] || null;
  const isOnBowlPage = /^\/bowl\/[^/]+\/?$/.test(location.pathname);
  const helpBowlId = (viewedBowlId && safeDecode(viewedBowlId)) || homeBowlId || null;
  const helpButtonRef = useRef(null);
  // A bowl's page answers ? by naming its own icons, which are all at its top.
  // Anywhere else, or before the page has drawn them, ? asks.
  const openHelp = () => {
    const hasLabels = isOnBowlPage && Boolean(document.querySelector("[data-help-label]"));
    if (hasLabels) window.scrollTo({ top: 0, behavior: "instant" });
    setHelpMode(hasLabels ? "labels" : "ask");
  };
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
            onClick={() => { setIsMenuOpen(false); openHelp(); }}>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8.6 8.8a3.4 3.4 0 1 1 4.8 3.1c-.9.4-1.4 1.2-1.4 2.2v.6" /><path d="M12 18.6h.01" strokeWidth="2.8" /></svg>
          </button>}
          {/* On a bowl's own page its Add a movie sits under the bowl, so a
              second one up here was the same button twice. */}
          {isAuthenticated && onAddMovie && !isOnBowlPage && <button type="button" className="icon-btn icon-btn-quiet h-11 w-11 disabled:opacity-45"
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
            className="icon-btn icon-btn-quiet relative h-11 w-11"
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
            <NavMenu
              isAuthenticated={isAuthenticated}
              isSettingsRoute={isSettingsRoute}
              isWatchListRoute={isWatchListRoute}
              isInvitesRoute={isInvitesRoute}
              pendingInviteCount={hasPendingInvites ? pendingInviteCount : 0}
              badgeCount={badgeCount}
              onClose={() => setIsMenuOpen(false)}
              onFeedback={() => { setIsMenuOpen(false); setFeedbackSource("app"); }}
              onTvRequest={() => { setIsMenuOpen(false); setIsTvRequestOpen(true); }}
              onSignOut={() => { setIsMenuOpen(false); onSignOut?.(); }}
            />
          )}
        </div>
        </div>
      </div>
      {/* Portalled: the header's backdrop blur would otherwise pin the sheet
          inside a 64px strip. */}
      {helpMode === "labels" && createPortal(
        <BowlLabels getInvoker={getHelpButton} onClose={closeHelp} onAsk={() => setHelpMode("ask")} />,
        document.body
      )}
      {helpMode === "ask" && createPortal(
        <Suspense fallback={null}>
          <HelpSheet
            bowlId={helpBowlId}
            getInvoker={getHelpButton}
            onClose={closeHelp}
          />
        </Suspense>,
        document.body
      )}
      {isTvRequestOpen && createPortal(
        <TvRequestSheet getInvoker={getMenuButton} onClose={() => setIsTvRequestOpen(false)} />,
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
