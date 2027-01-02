import React, { Suspense, useCallback, useEffect, useRef } from "react";
import { BrowserRouter as Router, Routes, Route, Navigate, matchPath, useLocation, useNavigate, useParams } from "react-router-dom";
import useAuth from "./hooks/useAuth";
import useAppUpdate from "./hooks/useAppUpdate";
import usePendingInvites, { PendingInvitesProvider } from "./hooks/usePendingInvites";
import useBowlAdd, { BowlAddProvider } from "./hooks/useBowlAdd";
import BowlAddStatusBanner from "./components/BowlAddStatusBanner";
import BowlAddDialog from "./components/BowlAddDialog";
import { acceptBowlInvite } from "./lib/bowlInvites";
import useUserBowls, { UserBowlsProvider } from "./hooks/useUserBowls";
import TopNav from "./components/TopNav";
import OfflineBanner from "./components/OfflineBanner";
import UpdateBanner from "./components/UpdateBanner";
import HelpLanding from "./components/HelpLanding";
import AppErrorBoundary from "./components/AppErrorBoundary";
import { recoverFromStaleChunkError } from "./utils/appVersion";
import { trackRouteLoad } from "./utils/routeLoading";
import RouteProgressBar from "./components/RouteProgressBar";
import ScreenLoading from "./components/ScreenLoading";
// Not lazy like the rest: it is a few lines, and it is where a launch starts.
// Waiting for its chunk made it miss the bowl lookup already on its way and
// send a second one, so every launch paid for two round trips before the bowl
// page could begin.
import HomeRedirect from "./screens/HomeRedirect";

// Every screen is loaded on demand, which means every navigation can outlive
// the build it was compiled into: a deploy replaces the hashed chunks, and an
// open tab asks for a file that is no longer there. Reload once on that failure
// -- the fresh document points at chunks that do exist -- and leave anything
// the reload cannot fix to the error boundary.
function lazyScreen(importScreen) {
  let modulePromise = null;
  let settled = false;

  // One download however many callers ask: a prefetch and the render that
  // follows it share this promise.
  const begin = () => {
    if (!modulePromise) {
      modulePromise = importScreen()
        .catch((error) => {
          if (recoverFromStaleChunkError(error)) {
            // The reload is already in flight. Never settling keeps the
            // Suspense fallback up instead of flashing an error on the way out.
            return new Promise(() => {});
          }

          throw error;
        })
        .finally(() => {
          settled = true;
        });
    }

    return modulePromise;
  };

  const Screen = React.lazy(() =>
    // Only counted when someone is actually kept waiting. An already-resolved
    // chunk would otherwise flash the indicator for a frame on every visit,
    // and a prefetch nobody is waiting on would show it for no reason at all.
    settled ? begin() : trackRouteLoad(begin())
  );
  // Warms the chunk without claiming anyone is waiting for it. Nobody awaits a
  // prefetch, so its failure must not surface as an unhandled rejection: a
  // page left mid-download (WebKit cancels the import and says "Importing a
  // module script failed") is not an error, and a render that does wait still
  // gets the rejection through begin().
  Screen.preload = () => {
    begin().catch(() => {});
  };
  return Screen;
}

const MyBowlsScreen = lazyScreen(() => import("./screens/MyBowlsScreen"));
const BowlDashboard = lazyScreen(() => import("./screens/BowlDashboard"));
const MixJoinScreen = lazyScreen(() => import("./screens/MixJoinScreen"));
const JoinBowlScreen = lazyScreen(() => import("./screens/JoinBowlScreen"));
const LoginPage = lazyScreen(() => import("./screens/LoginPage"));
const UserSettings = lazyScreen(() => import("./screens/UserSettings"));
const BowlSettings = lazyScreen(() => import("./screens/BowlSettings"));
const AboutPage = lazyScreen(() => import("./screens/AboutPage"));
const VoiceProbePrivacyPage = lazyScreen(() => import("./screens/VoiceProbePrivacyPage"));
const PublicAddLinkPage = lazyScreen(() => import("./screens/PublicAddLinkPage"));
const WatchListPage = lazyScreen(() => import("./screens/WatchListPage"));
const SharedWatchHistoryPage = lazyScreen(() => import("./screens/SharedWatchHistoryPage"));
const RecommendationPage = lazyScreen(() => import("./screens/RecommendationPage"));
const InvitesPage = lazyScreen(() => import("./screens/InvitesPage"));
const QuickAddRedirect = lazyScreen(() => import("./screens/QuickAddRedirect"));
const TvApp = lazyScreen(() => import("./tv/TvApp"));
const TvAuthGate = lazyScreen(() => import("./tv/TvAuthGate"));
const TvActivationPage = lazyScreen(() => import("./screens/TvActivationPage"));
const AssistantConsentPage = lazyScreen(() => import("./screens/AssistantConsentPage"));
const NotFoundPage = lazyScreen(() => import("./screens/NotFoundPage"));

function AppShell({ children }) {
  const { session, signOut } = useAuth();
  const bowlAdd = useBowlAdd();
  const { pendingInviteCount } = usePendingInvites();
  // App-wide, so the reloads it takes on its own reach the TV too. Only the
  // notice below is phone-and-desktop: a TV screen is sized to the viewport and
  // driven by a D-pad, so a strip that pushes it down and offers a button no
  // remote can reach would be worse than waiting for the automatic reload.
  const { updateReady } = useAppUpdate();
  const location = useLocation();
  const isLoginRoute = location.pathname === "/login";
  const isSettingsRoute = location.pathname === "/settings";
  const isAboutRoute = location.pathname === "/about";
  const isVoiceProbePrivacyRoute = location.pathname === "/voice-probe/privacy";
  const isWatchListRoute = location.pathname === "/watch-list";
  const isInvitesRoute = location.pathname === "/invites";
  const isPublicAddRoute = location.pathname.startsWith("/add-to-bowl/");
  const isSharedHistoryRoute = location.pathname.startsWith("/w/");
  const isRecommendationRoute = location.pathname.startsWith("/r/");
  const isBowlRoute = location.pathname.startsWith("/bowl/");
  const isBowlsRoute = location.pathname === "/bowls";
  const isTvRoute = location.pathname === "/tv" || location.pathname.startsWith("/tv/");
  const shouldShowTopNav =
    !isLoginRoute &&
    !isPublicAddRoute &&
    !isSharedHistoryRoute &&
    !isRecommendationRoute &&
    !isTvRoute &&
    !isVoiceProbePrivacyRoute &&
    (Boolean(session) || isAboutRoute);
  const { bowls, defaultBowlId } = useUserBowls();
  const homeBowlName = bowls.find((bowl) => bowl.id === defaultBowlId)?.name || "";
  // A bowl dashboard already carries the picker in its own header, and /bowls is
  // the list itself; everywhere else the header is the only way back to a bowl.
  // Home is on its way to a bowl, so it wears the header that bowl will: no
  // switcher and no +, both of which came and went within a second.
  const isHomeRoute = location.pathname === "/";
  const showBowlSwitcher = Boolean(session) && !isBowlRoute && !isBowlsRoute && !isHomeRoute;
  // The header + adds to the bowl on screen, so on a bowl page it and "Add to
  // this bowl" agree; away from a bowl there is none, and home is the answer.
  const viewedBowlId = matchPath("/bowl/:bowlId/*", location.pathname)?.params.bowlId || null;
  const { openBowlAdd, openGlobalAdd } = bowlAdd;
  const handleAddMovie = useCallback(
    () => {
      const firstBowlName = document.getElementById("first-bowl-name");
      if (firstBowlName) {
        firstBowlName.focus();
        return;
      }
      return viewedBowlId ? openBowlAdd(viewedBowlId) : openGlobalAdd();
    },
    [viewedBowlId, openBowlAdd, openGlobalAdd]
  );
  // /quick-add (the home-screen shortcut and Android's share sheet) lands on
  // the home bowl carrying what to search for. The sheet opens here, once that
  // route is current, because the dialog closes itself when the location
  // changes under it.
  const quickAdd = location.state?.quickAdd;
  const { openQuickAdd } = bowlAdd;
  const quickAddOpened = useRef(null);
  useEffect(() => {
    if (!quickAdd || !session || !viewedBowlId || quickAddOpened.current === location.key) return;
    quickAddOpened.current = location.key;
    // Dropped from the history entry too, so reloading the bowl later does not
    // open the sheet again. React Router keeps its state under "usr".
    try {
      window.history.replaceState({ ...window.history.state, usr: null }, "");
    } catch {
      // A browser that refuses only reopens the sheet on reload.
    }
    void openQuickAdd(viewedBowlId, quickAdd.query || "");
  }, [quickAdd, session, viewedBowlId, location.key, openQuickAdd]);
  usePrefetchLikelyRoutes(session, location.pathname);

  return (
    <div className={`app-shell ${isTvRoute ? "app-shell-tv" : ""}`}>
      {/* Not on the television: it is driven by a D-pad from across a room,
          where a 3px line at the top of the screen says nothing. */}
      {!isTvRoute && <RouteProgressBar />}
      {/* Global actions stay pinned to the top for quick access */}
      {shouldShowTopNav && (
        <TopNav
          isSettingsRoute={isSettingsRoute}
          isWatchListRoute={isWatchListRoute}
          isInvitesRoute={isInvitesRoute}
          onSignOut={signOut}
          isAuthenticated={Boolean(session)}
          pendingInviteCount={pendingInviteCount}
          homeBowlId={defaultBowlId}
          homeBowlName={homeBowlName}
          showBowlSwitcher={showBowlSwitcher}
          onAddMovie={isHomeRoute ? undefined : handleAddMovie}
        />
      )}

      <div className={shouldShowTopNav ? "pt-16" : ""}>
        {updateReady && !isTvRoute && <UpdateBanner />}
        <HelpLanding />
        {shouldShowTopNav && !bowlAdd.open && <BowlAddStatusBanner />}
        {children}
      </div>
      {shouldShowTopNav && (bowlAdd.open || bowlAdd.pending || bowlAdd.actionsPending) && <BowlAddDialog key={bowlAdd.id} />}

      {/* Global, so no screen has to explain a dropped connection on its own */}
      <OfflineBanner />
    </div>
  );
}

function Layout({ children }) {
  const { session } = useAuth();

  const { pathname } = useLocation();
  const bowlContextEnabled = Boolean(session) && pathname !== "/login"
    && pathname !== "/tv" && !pathname.startsWith("/tv/")
    && !pathname.startsWith("/add-to-bowl/")
    && !pathname.startsWith("/w/")
    && pathname !== "/voice-probe/privacy";

  // Re-key on the signed-in user so invites reload on login, logout, and
  // account switches without the provider needing its own auth subscription.
  return (
    <PendingInvitesProvider key={session?.user?.id || "anonymous"} enabled={Boolean(session)} userId={session?.user?.id || null}>
      <UserBowlsProvider userId={session?.user?.id} enabled={bowlContextEnabled}>
        <BowlAddProvider><AppShell>{children}</AppShell></BowlAddProvider>
      </UserBowlsProvider>
    </PendingInvitesProvider>
  );
}

function RequireAuth({ children }) {
  const { session, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <ScreenLoading />;
  }

  // If user is not logged in, redirect to /login
  // and preserve the page they were trying to access
  if (!session) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
}

function AcceptInvite() {
  const { token } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { session, loading } = useAuth();

  const [status, setStatus] = React.useState("loading");
  const [message, setMessage] = React.useState("Processing invite…");

  React.useEffect(() => {
    const run = async () => {
      if (loading) return;

      // Must be logged in to accept an invite.
      if (!session?.user) {
        navigate("/login", { replace: true, state: { from: location } });
        return;
      }

      if (!token) {
        setStatus("error");
        setMessage("Missing invite token.");
        return;
      }

      try {
        const result = await acceptBowlInvite(token);

        if (!result.ok) {
          setStatus("error");
          setMessage(result.message);
          return;
        }

        setStatus("success");
        setMessage("Invite accepted. Redirecting…");
        navigate(`/bowl/${result.bowlId}`, { replace: true });
      } catch (err) {
        console.error("[AcceptInvite] Unexpected error", err);
        setStatus("error");
        setMessage("Unexpected error accepting invite.");
      }
    };

    run();
  }, [loading, session, token, navigate, location]);

  return (
    <div className="p-6 max-w-md mx-auto">
      <h2 className="text-lg font-semibold mb-2">Accept Invite</h2>
      <div className={status === "error" ? "text-rose-300" : "text-slate-300"}>{message}</div>
    </div>
  );
}

// The bowl dashboard is where nearly every session goes next, so its chunk is
// warmed once the app has settled rather than at the moment someone taps. This
// is the difference between a navigation that waits for a download and one that
// does not, and it costs an idle callback.
function usePrefetchLikelyRoutes(session, pathname) {
  // Home exists only to hand over to a bowl, so the dashboard is not a likely
  // next screen there but the certain one. Fetching it beside the home bowl
  // lookup, instead of once that lookup has answered, takes a download off
  // the path of every launch.
  const isHomeRoute = pathname === "/";
  useEffect(() => {
    if (session && isHomeRoute) BowlDashboard.preload?.();
  }, [session, isHomeRoute]);

  useEffect(() => {
    if (!session) return undefined;
    const schedule = window.requestIdleCallback
      ? window.requestIdleCallback
      : (fn) => window.setTimeout(fn, 800);
    const cancel = window.cancelIdleCallback || window.clearTimeout;
    const handle = schedule(() => {
      BowlDashboard.preload?.();
      MyBowlsScreen.preload?.();
    });
    return () => cancel(handle);
  }, [session]);
}

function App() {
  return (
    <Router>
      <Layout>
        <AppErrorBoundary>
          <Suspense
            fallback={<ScreenLoading />}
          >
            <Routes>
              <Route path="/settings" element={
                <RequireAuth><UserSettings />
                </RequireAuth>
              } />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/voice-probe/privacy" element={<VoiceProbePrivacyPage />} />
              <Route path="/activate-tv" element={<TvActivationPage />} />
              <Route path="/oauth/consent" element={
                <RequireAuth><AssistantConsentPage />
                </RequireAuth>
              } />
              <Route path="/accept-invite/:token" element={<AcceptInvite />} />
              <Route path="/add-to-bowl/:token" element={<PublicAddLinkPage />} />
              <Route path="/w/:token" element={<SharedWatchHistoryPage />} />
              <Route path="/r/:token" element={<RecommendationPage />} />
              <Route path="/watch-list" element={
                <RequireAuth>
                  <WatchListPage />
                </RequireAuth>
              } />
              <Route path="/join/:token" element={
                <RequireAuth><JoinBowlScreen />
                </RequireAuth>
              } />
              {/* Solo draw became the who's-here sheet's "Draw for myself";
                  an old link lands on the home bowl, where it lives now. */}
              <Route path="/mix/:token" element={
                <RequireAuth><MixJoinScreen />
                </RequireAuth>
              } />
              <Route path="/solo-draw" element={<Navigate to="/" replace />} />
              <Route path="/invites" element={
                <RequireAuth>
                  <InvitesPage />
                </RequireAuth>
              } />
              <Route path="/tv/*" element={
                <TvAuthGate>
                  <TvApp />
                </TvAuthGate>
              } />
              <Route path="/" element={
                <RequireAuth>
                  <HomeRedirect />
                </RequireAuth>
              } />
              <Route path="/quick-add" element={
                <RequireAuth>
                  <QuickAddRedirect />
                </RequireAuth>
              } />
              <Route path="/bowls" element={
                <RequireAuth>
                  <MyBowlsScreen />
                </RequireAuth>
              } />
              <Route path="/bowl/:bowlId" element={
                <RequireAuth>
                  <BowlDashboard />
                </RequireAuth>
              } />
              <Route path="/bowl/:bowlId/settings" element={
                <RequireAuth>
                  <BowlSettings />
                </RequireAuth>
              } />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </AppErrorBoundary>
      </Layout>
    </Router>
  );
}


export default App;
