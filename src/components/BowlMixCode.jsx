import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { getMixJoinUrl } from "../utils/bowlMix";

/**
 * The code a friend scans to bring their movies to tonight's draw, inside the
 * who's-here sheet. Share link sends the same address for a friend who would
 * rather tap a text. While it is up the sheet listens for arrivals, and the
 * first friend to join takes it back to the list, where they now are.
 */
export default function BowlMixCode({ getLink, setWatching, guestCount = 0, onDone }) {
  const [state, setState] = useState({ status: "loading", url: null, image: null });
  const [copied, setCopied] = useState(false);
  const arrivedFrom = useRef(guestCount);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { token } = await getLink();
      if (cancelled) return;
      if (!token) {
        setState({ status: "error", url: null, image: null });
        return;
      }
      const url = getMixJoinUrl(token);
      try {
        const image = await QRCode.toDataURL(url, { margin: 1, width: 480, color: { dark: "#0f172a", light: "#ffffff" } });
        if (!cancelled) setState({ status: "ready", url, image });
      } catch (error) {
        console.error("[BowlMixCode] Failed to draw the code", error);
        if (!cancelled) setState({ status: "ready", url, image: null });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [getLink]);

  useEffect(() => {
    setWatching?.(true);
    return () => setWatching?.(false);
  }, [setWatching]);

  useEffect(() => {
    if (guestCount > arrivedFrom.current) onDone?.();
  }, [guestCount, onDone]);

  const share = async () => {
    if (!state.url) return;
    try {
      if (navigator.share) {
        await navigator.share({ url: state.url });
        return;
      }
    } catch (error) {
      // Dismissing the share sheet is not a failure worth showing.
      if (error?.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(state.url);
      setCopied(true);
    } catch (error) {
      console.error("[BowlMixCode] Failed to copy the link", error);
    }
  };

  return (
    <div className="mt-3 flex flex-col items-center">
      <div className="rounded-3xl bg-white p-3 shadow-lg shadow-sky-950/40">
        {state.image ? (
          <img src={state.image} alt="Code to bring your movies" className="h-52 w-52" data-testid="mix-code" />
        ) : (
          <span aria-hidden="true" className={`block h-52 w-52 rounded-xl ${state.status === "loading" ? "skeleton-block" : ""}`} />
        )}
      </div>
      {state.status === "error" ? (
        <p role="alert" className="mt-3 text-sm text-rose-300">Couldn&apos;t make a code. Try again in a moment.</p>
      ) : (
        <p className="mt-3 text-sm text-slate-300">Scan to bring your movies</p>
      )}
      <div className="mt-4 flex w-full items-center justify-between gap-3">
        <button type="button" className="btn btn-ghost" onClick={onDone}>Back</button>
        <button type="button" className="btn btn-secondary gap-2" onClick={share} disabled={!state.url}>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12" /><path d="M7 8l5-5 5 5" /><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" /></svg>
          {copied ? "Copied" : "Share link"}
        </button>
      </div>
    </div>
  );
}
