import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import useAuth from "../hooks/useAuth";
import bowlImage from "../assets/movie-bowl.webp";
import { answerAssistantRequest, getRedirectHost, loadAssistantRequest } from "../lib/assistantConsent";

// Where Supabase's OAuth server sends someone connecting an assistant to
// Movie Bowl. The route sits behind RequireAuth, which keeps the query string
// through sign-in, so this page always has an account to ask for.
const leaveForAssistant = (url) => window.location.assign(url);

export default function AssistantConsentPage({ navigateTo = leaveForAssistant }) {
  const { session } = useAuth();
  const location = useLocation();
  const authorizationId = new URLSearchParams(location.search).get("authorization_id") || "";
  const [request, setRequest] = useState(null);
  const [status, setStatus] = useState(authorizationId ? "loading" : "missing");

  useEffect(() => {
    if (!authorizationId) return undefined;
    let active = true;
    loadAssistantRequest(authorizationId).then((result) => {
      if (!active) return;
      if (result.redirectUrl) {
        setStatus("leaving");
        navigateTo(result.redirectUrl);
        return;
      }
      setRequest(result.request);
      setStatus("ready");
    }).catch((error) => {
      console.error("[AssistantConsentPage] Failed to load request", error);
      if (active) setStatus("missing");
    });
    return () => { active = false; };
  }, [authorizationId, navigateTo]);

  const answer = async (approve) => {
    setStatus("answering");
    try {
      const redirectUrl = await answerAssistantRequest(authorizationId, approve);
      setStatus("leaving");
      if (redirectUrl) navigateTo(redirectUrl);
    } catch (error) {
      console.error("[AssistantConsentPage] Failed to answer request", error);
      setStatus("failed");
    }
  };

  const known = Boolean(request?.assistant);
  const busy = status === "answering" || status === "leaving";

  return (
    <div className="page-container flex min-h-screen items-center py-10">
      <main className="page-hero mx-auto w-full max-w-lg text-center">
        <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center">
          <img src={bowlImage} alt="" aria-hidden="true" className="h-16 w-16 object-contain" />
        </div>
        {status === "loading" ? (
          <p className="text-sm text-slate-400" role="status">Loading…</p>
        ) : status === "missing" ? (
          <div className="status-warning text-left" role="status">
            This link has expired. Start connecting again from your assistant.
          </div>
        ) : known ? (
          <>
            <h1 className="mb-3 text-3xl font-semibold tracking-tight text-slate-50">
              Connect {request.assistant}?
            </h1>
            <p className="mx-auto mb-6 max-w-md text-sm text-slate-400">
              {request.assistant} will see your bowls, add to them and draw from them as{" "}
              <span className="text-slate-200">{session?.user?.email}</span>.
            </p>
            <div className="flex flex-col gap-3">
              <button type="button" className="btn btn-primary w-full" disabled={busy} onClick={() => answer(true)}>
                Connect
              </button>
              <button type="button" className="btn btn-ghost w-full" disabled={busy} onClick={() => answer(false)}>
                Cancel
              </button>
            </div>
            <p className="mt-4 text-xs text-slate-500">Returns to {getRedirectHost(request.redirectUri)}</p>
          </>
        ) : (
          <>
            <h1 className="mb-3 text-3xl font-semibold tracking-tight text-slate-50">Not connected</h1>
            <p className="mx-auto mb-6 max-w-md text-sm text-slate-400">
              Movie Bowl doesn&apos;t connect to {getRedirectHost(request?.redirectUri) || "this app"}.
            </p>
            <button type="button" className="btn btn-secondary w-full" disabled={busy} onClick={() => answer(false)}>
              Go back
            </button>
          </>
        )}
        {status === "failed" ? (
          <p className="status-error mt-4" role="alert">That didn&apos;t go through. Try again.</p>
        ) : null}
      </main>
    </div>
  );
}
