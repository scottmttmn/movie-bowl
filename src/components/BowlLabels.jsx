import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import useModalFocus from "../hooks/useModalFocus";
import { layoutLabels } from "../utils/labelLayout";

const EDGE = 8;
const GAP = 6;
const HALO = 2;
const LABEL_HEIGHT = 28;
const REACH = 30;

// Every control on the page that carries data-help-label, where it is now.
// Those above the bowl's picture wear their label below them and those under
// it above, so both rows fall on the picture, where there is nothing to read.
function readMarks() {
  return [...document.querySelectorAll("[data-help-label]")].map((element) => {
    const box = element.getBoundingClientRect();
    return {
      element,
      text: element.dataset.helpLabel,
      isHeader: Boolean(element.closest("header")),
      left: box.left - HALO,
      top: box.top - HALO,
      width: box.width + HALO * 2,
      height: box.height + HALO * 2,
    };
  }).filter((mark) => mark.width > HALO * 2 && mark.top + mark.height < window.innerHeight - 88);
}

function placeMarks(marks, widths) {
  const placed = [];
  for (const isHeader of [true, false]) {
    const row = marks
      .map((mark, index) => ({ ...mark, index, center: mark.left + mark.width / 2, labelWidth: widths[index] || 0 }))
      .filter((mark) => mark.isHeader === isHeader)
      .sort((a, b) => a.center - b.center);
    if (row.length === 0) continue;
    const spots = layoutLabels(
      row.map((mark) => ({ center: mark.center, width: mark.labelWidth })),
      { min: EDGE, max: document.documentElement.clientWidth - EDGE, gap: GAP }
    );
    const edge = isHeader
      ? Math.max(...row.map((mark) => mark.top + mark.height))
      : Math.min(...row.map((mark) => mark.top));
    row.forEach((mark, position) => {
      const away = REACH + spots[position].line * (LABEL_HEIGHT + GAP);
      placed[mark.index] = {
        x: spots[position].x,
        y: isHeader ? edge + away : edge - away,
        center: mark.center,
        from: isHeader ? mark.top + mark.height : mark.top,
      };
    });
  }
  return placed;
}

// What ? does on a bowl's page: names its unlabelled icons where they sit. A
// label opens the thing it names, anywhere else closes, and the question box
// is one tap below. Nothing here describes the page a second time -- a control
// names itself with data-help-label, so one that moves takes its label along.
export default function BowlLabels({ onClose, onAsk, getInvoker = null }) {
  const dialog = useRef(null);
  const labels = useRef([]);
  const [marks, setMarks] = useState(readMarks);
  const [spots, setSpots] = useState([]);
  useModalFocus(dialog, { getInvoker, onEscape: onClose });

  // The page behind can still be settling -- a count arriving, a phone turned.
  useEffect(() => {
    const read = () => setMarks(readMarks());
    read();
    window.addEventListener("resize", read);
    const shell = document.querySelector(".app-shell");
    const observer = new MutationObserver(read);
    if (shell) observer.observe(shell, { childList: true, subtree: true });
    return () => {
      window.removeEventListener("resize", read);
      observer.disconnect();
    };
  }, []);

  useLayoutEffect(() => {
    setSpots(placeMarks(marks, marks.map((_, index) => labels.current[index]?.offsetWidth)));
  }, [marks]);

  const open = (element) => {
    // Closed first, so the page is live again and what opens takes the focus.
    flushSync(onClose);
    element.click();
  };

  return (
    <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Help" className="fixed inset-0 z-[60] overflow-hidden"
      onClick={(event) => { if (!event.target.closest("button")) onClose(); }}>
      <svg aria-hidden="true" className="absolute inset-0 h-full w-full">
        <defs>
          <mask id="bowl-labels-mask">
            <rect width="100%" height="100%" fill="#fff" />
            {marks.map((mark, index) => (
              <rect key={index} x={mark.left} y={mark.top} width={mark.width} height={mark.height} rx="12" fill="#000" />
            ))}
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgb(2 6 23 / 0.82)" mask="url(#bowl-labels-mask)" />
        <g fill="none" stroke="#fb7185" strokeWidth="1.5">
          {marks.map((mark, index) => (
            <g key={index}>
              <rect x={mark.left} y={mark.top} width={mark.width} height={mark.height} rx="12" />
              {spots[index] && <path d={`M${spots[index].center} ${spots[index].from}L${spots[index].x} ${spots[index].y}`} />}
            </g>
          ))}
        </g>
      </svg>
      {marks.map((mark, index) => (
        <button
          key={index}
          ref={(node) => { labels.current[index] = node; }}
          type="button"
          onClick={() => open(mark.element)}
          className="bowl-label"
          style={{ left: spots[index]?.x ?? 0, top: spots[index]?.y ?? 0, visibility: spots[index] ? "visible" : "hidden" }}
        >
          {mark.text}
        </button>
      ))}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <div className="page-container flex justify-center">
          <button type="button" onClick={onAsk} className="pointer-events-auto min-h-12 w-full max-w-sm rounded-xl border border-slate-600 bg-slate-900 px-4 text-left text-slate-300 transition hover:border-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70">
            How do I…
          </button>
        </div>
      </div>
    </div>
  );
}
