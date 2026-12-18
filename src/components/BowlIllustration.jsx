import movieBowlImage from "../assets/movie-bowl.webp";
import { useBowlKind } from "../context/BowlKindContext";
import anythingBowlImage from "../assets/anything-bowl.webp";
import { isSlipKind } from "../utils/slips";

// holdState comes from HoldToDrawButton: "holding" rattles the bowl harder as
// the fill grows, "tap" gives it one wobble. slipDrop ({ key, title }) is a
// movie just added, falling in as a paper slip; a new key replays the fall.
export default function BowlIllustration({ className = "", drawTitle = "", isDrawing = false, holdState = "idle", slipDrop = null }) {
  // An anything bowl is the violet bowl here too, as it is in every list.
  const bowlImage = isSlipKind(useBowlKind()) ? anythingBowlImage : movieBowlImage;
  const holdClass = holdState === "holding" ? "is-holding" : holdState === "tap" ? "is-nudged" : "";
  return (
    <div
      aria-hidden="true"
      className={`bowl-illustration-stage ${isDrawing ? "is-drawing" : ""} ${holdClass} ${className}`}
    >
      <img
        key={slipDrop ? `drop-${slipDrop.key}` : "bowl"}
        src={bowlImage}
        alt=""
        className={`bowl-illustration-image ${slipDrop ? "is-receiving" : ""}`}
      />
      {slipDrop ? (
        <span key={slipDrop.key} className="bowl-add-drop-slip" data-testid="bowl-slip-drop">
          <span>{slipDrop.title}</span>
        </span>
      ) : null}
      <span className="bowl-draw-pop-slip">
        <span className="bowl-draw-pop-fold bowl-draw-pop-fold-left" />
        <span className="bowl-draw-pop-fold bowl-draw-pop-fold-right" />
        <span className="bowl-draw-pop-title">{drawTitle || "Drawing..."}</span>
      </span>
    </div>
  );
}
