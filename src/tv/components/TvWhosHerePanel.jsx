import BowlIllustration from "../../components/BowlIllustration";

// Here or not, the way the phone's sheet shows it: a filled rose face for
// someone on the couch, a gray one for someone who isn't. Nothing to read.
function TvHereFace({ row, here, onToggle }) {
  return (
    <button
      type="button"
      className="tv-whos-here-face"
      data-here={here ? "true" : "false"}
      data-tv-focusable
      data-tv-nav-group="whos-here-faces"
      aria-pressed={here}
      aria-label={`${row.name}${row.isYou ? " (you)" : ""} is here`}
      onClick={() => onToggle(row.key)}
    >
      <span className="tv-whos-here-initial" aria-hidden="true">
        {row.initial}
        <span className="tv-whos-here-check">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
      </span>
      <span className="tv-whos-here-name" aria-hidden="true">{row.name}</span>
    </button>
  );
}

/**
 * The television's who's-here panel: pressing Draw asks who is in the room
 * before it draws, which is why it replaces the old "Draw a movie?" screen
 * rather than following it. Faces in a row, OK to check one in or out, and
 * focus starts on Draw so OK twice draws for everyone. "Don't ask again" is
 * kept on this television, not the account: whoever holds the remote is not
 * the person it is signed in as.
 */
export default function TvWhosHerePanel({
  rows,
  awayKeys,
  onToggle,
  skipAsk,
  onSkipAskChange,
  canDraw,
  onDraw,
  isLoading = false,
  loadFailed = false,
  drawsForMyself = false,
  bowlName = "",
  soloScope = "bowl",
  onSoloScopeChange = () => {},
  soloCounts = null,
}) {
  const away = new Set(awayKeys || []);
  return (
    <div className="tv-dialog-backdrop" role="presentation">
      <section
        className="tv-dialog tv-whos-here"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tv-whos-here-title"
      >
        <BowlIllustration className="tv-dialog-bowl" />
        <h2 id="tv-whos-here-title">Who&apos;s here?</h2>
        {/* Without a roster there are no faces to check out, so Draw draws
            for everyone; Back and Draw again asks for the roster again. */}
        {loadFailed ? (
          <p className="tv-whos-here-failed">Couldn&apos;t load who&apos;s in this bowl.</p>
        ) : (
          <div className="tv-whos-here-faces" aria-busy={isLoading ? "true" : undefined}>
            {rows.map((row) => (
              <TvHereFace key={row.key} row={row} here={!away.has(row.key)} onToggle={onToggle} />
            ))}
          </div>
        )}
        {drawsForMyself && soloCounts && !loadFailed && (
          <div className="tv-solo-scope" role="radiogroup" aria-label="Draw from">
            {[
              { id: "bowl", label: bowlName || "This bowl", count: soloCounts.bowl, all: false },
              { id: "all", label: "All my bowls", count: soloCounts.all, all: true },
            ].map((option) => (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={soloScope === option.id}
                className="tv-solo-scope-option"
                data-on={soloScope === option.id ? "true" : "false"}
                data-tv-focusable
                data-tv-nav-group="whos-here-scope"
                onClick={() => onSoloScopeChange(option.id)}
              >
                <svg aria-hidden="true" viewBox="0 0 32 20" className="tv-solo-scope-glyph" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  {option.all ? (<>
                    <path d="M1 8h9a4.5 4.5 0 0 1-9 0z" />
                    <path d="M11.5 8h9a4.5 4.5 0 0 1-9 0z" />
                    <path d="M22 8h9a4.5 4.5 0 0 1-9 0z" />
                    <path d="M4 16h24" opacity="0.5" />
                  </>) : (<>
                    <path d="M8 7h16a8 8 0 0 1-16 0z" />
                    <path d="M13 18h6" />
                  </>)}
                </svg>
                <span className="tv-solo-scope-label">{option.label}</span>
                <span className="tv-solo-scope-count">
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 3v18M16 3v18M4 8h4M4 16h4M16 8h4M16 16h4" /></svg>
                  {option.count}
                </span>
              </button>
            ))}
          </div>
        )}
        <div className="tv-dialog-actions">
          <button
            type="button"
            className="tv-button tv-button-quiet tv-whos-here-skip"
            data-tv-focusable
            data-tv-nav-group="whos-here-actions"
            aria-pressed={skipAsk}
            onClick={() => onSkipAskChange(!skipAsk)}
          >
            <span className="tv-whos-here-box" data-checked={skipAsk ? "true" : "false"} aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            </span>
            Don&apos;t ask again
          </button>
          <button
            type="button"
            className="tv-button tv-button-primary"
            data-tv-focusable
            data-tv-nav-group="whos-here-actions"
            data-tv-autofocus="true"
            // Dimmed rather than disabled while the roster settles: a disabled
            // button cannot take focus, so the panel would open on "Don't ask
            // again" and the second OK would change the setting, not draw.
            aria-disabled={canDraw ? undefined : "true"}
            onClick={() => {
              if (canDraw) onDraw();
            }}
          >
            {drawsForMyself && (
              <svg aria-hidden="true" viewBox="0 0 24 24" style={{ width: "1.2em", height: "1.2em", marginRight: "0.4em", verticalAlign: "-0.2em" }} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>
            )}
            {drawsForMyself ? "Draw for myself" : "Draw"}
          </button>
        </div>
      </section>
    </div>
  );
}
