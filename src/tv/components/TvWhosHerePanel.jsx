import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import BowlIllustration from "../../components/BowlIllustration";
import FilmStripGlyph from "../../components/FilmStripGlyph";
import SeenGlyph from "../../components/SeenGlyph";
import { getMixJoinUrl } from "../../utils/bowlMix";
import { describeSkipSeen, SKIP_SEEN_FAILED, SKIP_SEEN_LABEL } from "../../utils/skipSeen";

// The one-night mix's code, big enough to scan from the couch. The panel
// listens for arrivals while it is up, and the first friend in puts it away.
function TvMixCode({ getLink, setWatching, guestCount, onDone }) {
  const [image, setImage] = useState(null);
  const [failed, setFailed] = useState(false);
  const arrivedFrom = useRef(guestCount);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { token } = await getLink();
      if (cancelled) return;
      if (!token) {
        setFailed(true);
        return;
      }
      try {
        const url = await QRCode.toDataURL(getMixJoinUrl(token), { margin: 1, width: 480, color: { dark: "#0f172a", light: "#ffffff" } });
        if (!cancelled) setImage(url);
      } catch (error) {
        console.error("[TvWhosHerePanel] Failed to draw the code", error);
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [getLink]);

  useEffect(() => {
    setWatching?.(true);
    return () => setWatching?.(false);
  }, [setWatching]);

  useEffect(() => {
    if (guestCount > arrivedFrom.current) onDone();
  }, [guestCount, onDone]);

  return (
    <div className="tv-mix-code">
      <div className="tv-mix-code-frame">
        {image
          ? <img src={image} alt="Code to bring your movies" data-testid="tv-mix-code" />
          : <span aria-hidden="true" className="tv-mix-code-blank" />}
      </div>
      <p role={failed ? "alert" : undefined}>
        {failed ? "Couldn't make a code. Try again in a moment." : "Scan to bring your movies"}
      </p>
    </div>
  );
}

// "+ Friends": a dashed sky-blue face at the end of the row.
function TvFriendsFace({ open, onOpen }) {
  return (
    <button
      type="button"
      className="tv-whos-here-face tv-whos-here-add"
      data-open={open ? "true" : "false"}
      data-tv-focusable
      data-tv-nav-group="whos-here-faces"
      aria-label="Friends"
      aria-expanded={open}
      onClick={onOpen}
    >
      <span className="tv-whos-here-initial" aria-hidden="true">+</span>
      <span className="tv-whos-here-name" aria-hidden="true">Friends</span>
    </button>
  );
}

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
        {row.isMixGuest && (
          <span className="tv-whos-here-friend" data-testid="tv-friend-badge">
            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 9h18a9 9 0 0 1-18 0z" /></svg>
          </span>
        )}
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

function ScopeGlyph({ all }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 32 20" className="tv-whos-here-scope-glyph" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {all ? (
        <>
          <path d="M1 8h9a4.5 4.5 0 0 1-9 0z" />
          <path d="M11.5 8h9a4.5 4.5 0 0 1-9 0z" />
          <path d="M22 8h9a4.5 4.5 0 0 1-9 0z" />
          <path d="M4 16h24" opacity="0.5" />
        </>
      ) : (
        <>
          <path d="M8 7h16a8 8 0 0 1-16 0z" />
          <path d="M13 18h6" />
        </>
      )}
    </svg>
  );
}

// Only you checked in: your titles in this bowl, or in all your bowls, each
// with its count. The phone's sheet offers the same two.
function TvForMyselfScope({ scope, onScopeChange, counts, bowlName, loadError = "", onRetry }) {
  // Without the account's movies there is nothing to count or draw: say so,
  // and put asking again where the tiles would be, in reach of the remote.
  if (loadError) {
    return (
      <div className="tv-whos-here-scope" role="alert">
        <p className="tv-whos-here-failed">{loadError}</p>
        {onRetry && (
          <button
            type="button"
            className="tv-button tv-button-quiet"
            data-tv-focusable
            data-tv-nav-group="whos-here-scope"
            onClick={onRetry}
          >
            Try again
          </button>
        )}
      </div>
    );
  }
  const options = [
    { id: "bowl", label: bowlName || "This bowl", count: counts?.bowl, all: false },
    { id: "all", label: "All my bowls", count: counts?.all, all: true },
  ];
  return (
    <div className="tv-whos-here-scope" role="radiogroup" aria-label="Draw from">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={scope === option.id}
          aria-label={typeof option.count === "number"
            ? `${option.label}, ${option.count === 1 ? "1 of your movies" : `${option.count} of your movies`}`
            : option.label}
          // Dimmed rather than disabled, for the same reason as Draw: a
          // disabled button cannot take focus, and the D-pad would skip it
          // without saying why.
          aria-disabled={option.count === 0 ? "true" : undefined}
          className="tv-whos-here-scope-option"
          data-on={scope === option.id ? "true" : "false"}
          data-tv-focusable
          data-tv-nav-group="whos-here-scope"
          onClick={() => {
            if (option.count !== 0) onScopeChange(option.id);
          }}
        >
          <ScopeGlyph all={option.all} />
          <span className="tv-whos-here-scope-label" aria-hidden="true">{option.label}</span>
          <span className="tv-whos-here-scope-count" aria-hidden="true">
            <FilmStripGlyph />
            {typeof option.count === "number" ? option.count : "\u00a0"}
          </span>
        </button>
      ))}
    </div>
  );
}

// The phone's switch, with a friend here: leave out what someone in the room
// has seen in the past year. How many, never which.
function TvSkipSeen({ on, count, failed, onChange, onRetry }) {
  return (
    <>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={describeSkipSeen(on, count)}
        className="tv-skip-seen"
        data-on={on ? "true" : "false"}
        data-tv-focusable
        onClick={() => onChange(!on)}
      >
        <SeenGlyph className="tv-skip-seen-glyph" />
        <span>{SKIP_SEEN_LABEL}</span>
        {on && !failed && (
          <span className="tv-skip-seen-count" aria-hidden="true">
            <FilmStripGlyph />
            {count ?? "\u00a0"}
          </span>
        )}
        <span className="tv-skip-seen-track" aria-hidden="true"><span /></span>
      </button>
      {on && failed && (
        <div className="tv-skip-seen-failed" role="alert">
          <p className="tv-whos-here-failed">{SKIP_SEEN_FAILED}</p>
          <button type="button" className="tv-button tv-button-quiet" data-tv-focusable onClick={onRetry}>
            Try again
          </button>
        </div>
      )}
    </>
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
  forMyself = null,
  mix = null,
  skipSeen = null,
}) {
  const away = new Set(awayKeys || []);
  const [showCode, setShowCode] = useState(false);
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
            {mix && !isLoading && <TvFriendsFace open={showCode} onOpen={() => setShowCode((open) => !open)} />}
          </div>
        )}
        {mix && showCode && !loadFailed && (
          <TvMixCode {...mix} onDone={() => setShowCode(false)} />
        )}
        {drawsForMyself && forMyself && !loadFailed && !showCode && <TvForMyselfScope {...forMyself} />}
        {skipSeen && !showCode && !loadFailed && <TvSkipSeen {...skipSeen} />}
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
              <svg aria-hidden="true" viewBox="0 0 24 24" className="tv-whos-here-me" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>
            )}
            {drawsForMyself ? "Draw for myself" : "Draw"}
          </button>
        </div>
      </section>
    </div>
  );
}
