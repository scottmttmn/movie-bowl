import movieBowlImage from "../assets/movie-bowl.webp";
import anythingBowlImage from "../assets/anything-bowl.webp";
import BowlEmoji from "./BowlEmoji";
import { isSlipKind, normalizeBowlEmoji } from "../utils/slips";

// The bowl a bowl is drawn as in lists and pickers. An anything bowl is the
// same bowl in violet, so it stands apart from across a list, with its
// owner's emoji on the corner that says what it holds up close. `className`
// sizes it.
export default function BowlArt({ kind, emoji = null, className = "h-9 w-9" }) {
  if (!isSlipKind(kind)) {
    return <img src={movieBowlImage} alt="" aria-hidden="true" className={`${className} object-contain`} />;
  }
  return (
    <span aria-hidden="true" data-bowl-kind="anything" className={`relative inline-block ${className}`}>
      <img src={anythingBowlImage} alt="" className="h-full w-full object-contain" />
      <span className="absolute -bottom-0.5 -right-1 flex h-[46%] w-[46%] items-center justify-center rounded-full bg-amber-100 text-slate-900 ring-2 ring-slate-900">
        <BowlEmoji emoji={normalizeBowlEmoji(emoji)} className="h-[78%] w-[78%]" />
      </span>
    </span>
  );
}
