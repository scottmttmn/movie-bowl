import { useEffect, useRef, useState } from "react";
import DrawRevealStage from "./DrawRevealStage";
import { getDrawRevealAnnouncement } from "../utils/drawReveal";
import { getSoloDrawRevealMethod } from "../utils/soloDrawReveal";

// The About page's sample draw plays through here too, with its own method and
// intro: it has the same full screen to hold and no draw request behind it.
export default function SoloDrawReveal({ run, presentation = "web", method: givenMethod = null, intro = "Drawing for you." }) {
  const [phase, setPhase] = useState("gather");
  const statusRef = useRef(null);
  const method = givenMethod || getSoloDrawRevealMethod(run.preview || run.reveal?.title);
  const announcement = getDrawRevealAnnouncement(run.reveal, phase);

  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    statusRef.current?.focus({ preventScroll: true });
    const holdFocus = (event) => {
      if (event.key === "Tab" || event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener("keydown", holdFocus);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", holdFocus);
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, []);

  return (
    <>
      <div ref={statusRef} tabIndex={-1} data-blocks-global-add className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {intro} {announcement || `${method.revealPending}…`}
      </div>
      <DrawRevealStage {...run} method={method} presentation={presentation} onPhaseChange={setPhase} />
    </>
  );
}
