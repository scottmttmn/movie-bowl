import { useEffect, useState } from "react";
import QRCode from "qrcode";

/**
 * A link as a code for the phone beside this one, in place of a sheet's list:
 * the square, whatever line goes under it (`children`), Back, and Share link
 * for someone who would rather tap a text. `url` is null while it is on its
 * way, and its place is held.
 */
export default function ScanCode({ url, failed = false, alt, testId, frameClassName = "", onBack, children }) {
  const [drawn, setDrawn] = useState({ url: null, image: null });
  const [copiedUrl, setCopiedUrl] = useState(null);

  useEffect(() => {
    if (!url) return undefined;
    let cancelled = false;
    QRCode.toDataURL(url, { margin: 1, width: 480, color: { dark: "#0f172a", light: "#ffffff" } })
      .then((image) => {
        if (!cancelled) setDrawn({ url, image });
      })
      .catch((error) => {
        console.error("[ScanCode] Failed to draw the code", error);
        if (!cancelled) setDrawn({ url, image: null });
      });
    return () => {
      cancelled = true;
    };
  }, [url]);

  const image = url && drawn.url === url ? drawn.image : null;
  const isLoading = !failed && (!url || drawn.url !== url);

  const share = async () => {
    if (!url) return;
    try {
      if (navigator.share) {
        await navigator.share({ url });
        return;
      }
    } catch (error) {
      // Dismissing the share sheet is not a failure worth showing.
      if (error?.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
    } catch (error) {
      console.error("[ScanCode] Failed to copy the link", error);
    }
  };

  return (
    <div className="mt-3 flex flex-col items-center">
      <div className={`rounded-3xl bg-white p-3 shadow-lg ${frameClassName}`}>
        {image ? (
          <img src={image} alt={alt} className="h-52 w-52" data-testid={testId} />
        ) : (
          <span aria-hidden="true" className={`block h-52 w-52 rounded-xl ${isLoading ? "skeleton-block" : ""}`} />
        )}
      </div>
      {failed ? (
        <p role="alert" className="mt-3 text-sm text-rose-300">Couldn&apos;t make a code. Try again in a moment.</p>
      ) : children}
      <div className="mt-4 flex w-full items-center justify-between gap-3">
        <button type="button" className="btn btn-ghost" onClick={onBack}>Back</button>
        <button type="button" className="btn btn-secondary gap-2" onClick={share} disabled={!url}>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12" /><path d="M7 8l5-5 5 5" /><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" /></svg>
          {url && copiedUrl === url ? "Copied" : "Share link"}
        </button>
      </div>
    </div>
  );
}
