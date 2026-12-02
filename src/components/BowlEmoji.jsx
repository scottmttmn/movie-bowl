// An anything bowl's emoji, scaled to whatever box holds it: an SVG text
// grows with its box, where a font size would have to be set per surface.
export default function BowlEmoji({ emoji, className = "h-full w-full" }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className={className}>
      <text x="10" y="16.5" textAnchor="middle" fontSize="17">{emoji}</text>
    </svg>
  );
}
