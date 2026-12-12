import { useId } from "react";

// Finish by's mark: a checkered flag, waving, because "done by" is a finish
// line. Each column of squares rides the curve of the cloth so it reads as
// fabric rather than a grid, which is what keeps it a flag at slider size.
const CLOTH = "M5.5 3.5 C9.5 1.8 13 5.2 21 3.5 L21 15 C13 16.7 9.5 13.3 5.5 15 Z";
const COLUMNS = 4;
const ROWS = 3;
const SQUARE_WIDTH = 15.5 / COLUMNS;
const SQUARE_HEIGHT = 11.5 / ROWS;
const SQUARES = [];
for (let row = 0; row < ROWS; row += 1) {
  for (let column = 0; column < COLUMNS; column += 1) {
    if ((row + column) % 2) continue;
    const wave = -Math.sin(((column + 0.5) / COLUMNS) * Math.PI * 2) * 1.1;
    SQUARES.push({ key: `${row}-${column}`, x: 5.5 + column * SQUARE_WIDTH, y: 3.5 + row * SQUARE_HEIGHT + wave });
  }
}

export default function FinishFlagGlyph({ className = "h-5 w-5" }) {
  const clipId = useId();
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className}>
      <defs>
        <clipPath id={clipId}><path d={CLOTH} /></clipPath>
      </defs>
      <path d="M4.25 22V2" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <g clipPath={`url(#${clipId})`}>
        {SQUARES.map(({ key, x, y }) => (
          <rect key={key} x={x} y={y} width={SQUARE_WIDTH} height={SQUARE_HEIGHT} fill="currentColor" />
        ))}
      </g>
      <path d={CLOTH} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}
