// An anything bowl's slips, counted: stands where the film strip stands in a
// movie bowl and the fork and knife in a restaurant bowl.
export default function SlipGlyph({ className = "h-4 w-4" }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 6.5 16.5 4 19 15.5 7.5 18Z" />
      <path d="M8.5 9.5 15 8M9.2 12.6l4.3-.9" />
    </svg>
  );
}
