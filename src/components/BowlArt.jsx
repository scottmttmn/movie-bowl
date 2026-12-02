import movieBowlImage from "../assets/movie-bowl.webp";
import restaurantBowlImage from "../assets/restaurant-bowl.webp";
import anythingBowlImage from "../assets/anything-bowl.webp";
import BowlEmoji from "./BowlEmoji";
import ForkKnifeGlyph from "./ForkKnifeGlyph";
import { isAnythingKind, isRestaurantKind, normalizeBowlEmoji } from "../utils/restaurants";

// The bowl a bowl is drawn as in lists and pickers. A restaurant bowl is the
// same bowl in teal, so it stands apart from across a list, with a fork and
// knife on its corner that says what it holds up close. An anything bowl is
// violet, and its owner's emoji is on the corner. `className` sizes it.
export default function BowlArt({ kind, emoji = null, className = "h-9 w-9" }) {
  const isAnything = isAnythingKind(kind);
  if (!isAnything && !isRestaurantKind(kind)) {
    return <img src={movieBowlImage} alt="" aria-hidden="true" className={`${className} object-contain`} />;
  }
  return (
    <span aria-hidden="true" data-bowl-kind={isAnything ? "anything" : "restaurants"} className={`relative inline-block ${className}`}>
      <img src={isAnything ? anythingBowlImage : restaurantBowlImage} alt="" className="h-full w-full object-contain" />
      <span className="absolute -bottom-0.5 -right-1 flex h-[46%] w-[46%] items-center justify-center rounded-full bg-amber-100 text-slate-900 ring-2 ring-slate-900">
        {isAnything
          ? <BowlEmoji emoji={normalizeBowlEmoji(emoji)} className="h-[78%] w-[78%]" />
          : <ForkKnifeGlyph className="h-[68%] w-[68%]" />}
      </span>
    </span>
  );
}
