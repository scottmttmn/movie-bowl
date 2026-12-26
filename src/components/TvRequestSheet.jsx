import { useCallback, useEffect, useRef, useState } from "react";
import useModalFocus from "../hooks/useModalFocus";
import { supabase } from "../lib/supabase";
import { requestTvApp } from "../lib/feedback";
import bowlImage from "../assets/movie-bowl.webp";

// Movie Bowl on a television: the Google TV app is an invite-only Play test,
// so a Google TV asks for it here, and anything else opens /tv in its
// browser and signs in with the code it shows. See
// output/designs/tv-app-request.md.
const readSession = () => supabase.auth.getSession();

export default function TvRequestSheet({ onClose, getInvoker = null, send = requestTvApp, getSession = readSession }) {
  const [kind, setKind] = useState("google");
  const [email, setEmail] = useState("");
  const edited = useRef(false);
  const [status, setStatus] = useState("idle");
  const [failure, setFailure] = useState("");
  const isSending = status === "sending";
  const address = email.trim();
  const canSend = !isSending && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address);

  // Focus returns to the menu button: the tile that opened this is gone.
  const dialog = useRef(null);
  const [opener] = useState(() => (typeof document === "undefined" ? null : document.activeElement));
  const getReturnTarget = useCallback(() => getInvoker?.() || opener, [getInvoker, opener]);
  useModalFocus(dialog, {
    getInvoker: getReturnTarget,
    onEscape: () => {
      if (!isSending) onClose();
    },
  });

  // The sign-in is usually the Google account on the TV too, so it starts
  // filled in -- unless someone has already started typing another.
  useEffect(() => {
    let cancelled = false;
    Promise.resolve()
      .then(getSession)
      .then((result) => {
        const signedIn = result?.data?.session?.user?.email;
        if (!cancelled && signedIn && !edited.current) setEmail(signedIn);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [getSession]);

  const submit = async () => {
    if (!canSend) return;
    setStatus("sending");
    setFailure("");
    const result = await send({ googleEmail: address });
    if (result?.ok) {
      setStatus("sent");
    } else {
      setStatus("idle");
      setFailure(result?.message || "Could not send that. Try again.");
    }
  };

  // The address the TV should open, on whichever deploy this is.
  const tvAddress = `${typeof window === "undefined" ? "moviebowl.app" : window.location.host}/tv`;

  return (
    <div className="modal-overlay modal-overlay-type z-50" role="presentation">
      <div ref={dialog} tabIndex={-1} className="modal-surface max-w-lg p-5 sm:p-7" role="dialog" aria-modal="true" aria-labelledby="tv-request-title">
        <div className="mb-4 flex items-center justify-between">
          <h3 id="tv-request-title" className="section-title text-xl">On your TV</h3>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose} disabled={isSending}>✕</button>
        </div>

        <TvPicture />

        {status === "sent" ? (
          <div className="flex flex-col items-center gap-2 pb-4 pt-6 text-center" role="status">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-2xl text-emerald-300" aria-hidden="true">✓</span>
            <p className="text-lg font-semibold text-white">Requested</p>
            <p className="break-all text-sm text-slate-400">The install link comes to {address}</p>
          </div>
        ) : (
          <>
            <div role="radiogroup" aria-label="Your TV" className="mt-5 grid grid-cols-2 gap-2 text-sm">
              <TvChoice checked={kind === "google"} onSelect={() => setKind("google")} title="Google TV" sub="Android TV · Shield" disabled={isSending} />
              <TvChoice checked={kind === "other"} onSelect={() => setKind("other")} title="Other TVs" sub="Fire TV · others" disabled={isSending} />
            </div>
            {kind === "google" ? (
              <>
                <label className="mt-5 block">
                  <span className="eyebrow">Google account on your TV</span>
                  <input
                    type="email"
                    autoComplete="email"
                    className="input-field mt-1.5"
                    maxLength={254}
                    value={email}
                    disabled={isSending}
                    onChange={(event) => {
                      edited.current = true;
                      setEmail(event.target.value);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") submit();
                    }}
                  />
                </label>
                {failure && <div className="status-error mt-3" role="alert">{failure}</div>}
                <div className="mt-5 flex justify-end">
                  <button type="button" className="btn btn-primary w-full sm:w-auto" disabled={!canSend} onClick={submit}>
                    {isSending ? "Sending…" : "Request the app"}
                  </button>
                </div>
              </>
            ) : (
              <div className="mt-5">
                <p className="eyebrow">In your TV&apos;s browser</p>
                <div className="mt-1.5 flex items-center gap-2 rounded-xl bg-slate-950/70 px-4 py-3 ring-1 ring-inset ring-slate-700/80">
                  <GlobeGlyph />
                  <span className="break-all font-mono text-lg font-semibold tracking-wide text-white">{tvAddress}</span>
                </div>
                <div className="mt-3 flex items-center gap-3 rounded-xl bg-slate-800/40 px-4 py-3 text-sm text-slate-300">
                  <ScanGlyph />
                  <span>Scan the code it shows with your phone</span>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function TvChoice({ checked, onSelect, title, sub, disabled }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      disabled={disabled}
      onClick={onSelect}
      className={`rounded-xl px-3 py-2.5 text-left ring-1 ring-inset transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70 ${
        checked ? "bg-rose-500/15 ring-rose-400/60" : "bg-slate-800/60 ring-slate-700/60 hover:bg-slate-800"
      }`}
    >
      <span className={`block font-semibold ${checked ? "text-white" : "text-slate-300"}`}>{title}</span>
      <span className={`block text-xs ${checked ? "text-rose-100/80" : "text-slate-400"}`}>{sub}</span>
    </button>
  );
}

// A television with the bowl on its screen: what this gets you, without a sentence.
function TvPicture() {
  return (
    <div className="flex justify-center" aria-hidden="true">
      <div>
        <div className="flex h-28 w-48 items-center justify-center rounded-xl border-4 border-slate-700 bg-gradient-to-b from-slate-900 to-slate-950 shadow-lg shadow-rose-950/40">
          <img src={bowlImage} alt="" className="h-16 w-16 object-contain" />
        </div>
        <div className="mx-auto h-2 w-16 rounded-b-md bg-slate-700" />
      </div>
    </div>
  );
}

function GlobeGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.7 2.5 15.3 0 18M12 3c-2.5 2.7-2.5 15.3 0 18" /></svg>
  );
}

// A camera frame around a QR mark: "scan", without a sample code someone
// could mistake for theirs.
function ScanGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-9 w-9 shrink-0 text-rose-200" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 7.5V5a2 2 0 0 1 2-2h2.5M16.5 3H19a2 2 0 0 1 2 2v2.5M21 16.5V19a2 2 0 0 1-2 2h-2.5M7.5 21H5a2 2 0 0 1-2-2v-2.5" />
      <rect x="7" y="7" width="4" height="4" rx=".6" /><rect x="13" y="7" width="4" height="4" rx=".6" /><rect x="7" y="13" width="4" height="4" rx=".6" />
      <path d="M13.5 13.5h1.5v1.5M17 13.5V17h-3.5" />
    </svg>
  );
}
