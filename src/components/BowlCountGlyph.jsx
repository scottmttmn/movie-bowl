import FilmStripGlyph from "./FilmStripGlyph";
import SlipGlyph from "./SlipGlyph";
import { isSlipKind } from "../utils/slips";

// What a bowl's count is counted in: films or slips.
export default function BowlCountGlyph({ kind, className = "h-4 w-4" }) {
  const Glyph = isSlipKind(kind) ? SlipGlyph : FilmStripGlyph;
  return <Glyph className={className} />;
}
