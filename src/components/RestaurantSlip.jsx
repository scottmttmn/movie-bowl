import BowlEmoji from "./BowlEmoji";
import ForkKnifeGlyph from "./ForkKnifeGlyph";
import { useBowlEmoji, useBowlKind } from "../context/BowlKindContext";
import { isAnythingKind, normalizeBowlEmoji } from "../utils/restaurants";

// A slip has no poster, so its card is the paper slip itself: the name as it
// was written, and its cuisine or tag under it. A restaurant carries a fork
// and knife; an anything slip carries its bowl's emoji.
export default function RestaurantSlip({ slip, size = "card", className = "", style }) {
  const big = size === "big";
  const isAnything = isAnythingKind(useBowlKind());
  const emoji = useBowlEmoji();
  return (
    <div
      className={`restaurant-slip ${big ? "restaurant-slip-big" : "h-40 w-28"} ${className}`}
      style={style}
    >
      {isAnything
        ? <BowlEmoji emoji={normalizeBowlEmoji(emoji)} className={big ? "h-9 w-9" : "h-6 w-6"} />
        : <ForkKnifeGlyph className={big ? "h-7 w-7 text-rose-700/80" : "h-5 w-5 text-rose-700/80"} />}
      <p className={`restaurant-slip-name ${big ? "text-xl sm:text-2xl" : "text-[0.95rem]"}`}>{slip.title}</p>
      {slip.cuisine && <span className={`restaurant-slip-cuisine ${isAnything ? "restaurant-slip-tag" : ""}`}>{slip.cuisine}</span>}
    </div>
  );
}
