import BowlEmoji from "./BowlEmoji";
import { useBowlEmoji } from "../context/BowlKindContext";
import { normalizeBowlEmoji } from "../utils/slips";

// A slip has no poster, so its card is the paper slip itself: its bowl's
// emoji, the name as it was written, and its tag under it.
export default function PaperSlip({ slip, size = "card", className = "", style }) {
  const big = size === "big";
  const emoji = useBowlEmoji();
  return (
    <div
      className={`paper-slip ${big ? "paper-slip-big" : "h-40 w-28"} ${className}`}
      style={style}
      data-drawn-slip-target={big ? "" : undefined}
    >
      <BowlEmoji emoji={normalizeBowlEmoji(emoji)} className={big ? "h-9 w-9" : "h-6 w-6"} />
      <p className={`paper-slip-name ${big ? "text-xl sm:text-2xl" : "text-[0.95rem]"}`}>{slip.title}</p>
      {slip.cuisine && <span className="paper-slip-tag">{slip.cuisine}</span>}
    </div>
  );
}
