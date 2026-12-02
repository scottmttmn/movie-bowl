import FilmStripGlyph from "./FilmStripGlyph";
import ForkKnifeGlyph from "./ForkKnifeGlyph";
import SlipGlyph from "./SlipGlyph";
import { isAnythingKind, isRestaurantKind } from "../utils/restaurants";

// What a bowl's count is counted in: films, places to eat, or slips.
export default function BowlCountGlyph({ kind, className = "h-4 w-4" }) {
  const Glyph = isAnythingKind(kind) ? SlipGlyph : isRestaurantKind(kind) ? ForkKnifeGlyph : FilmStripGlyph;
  return <Glyph className={className} />;
}
