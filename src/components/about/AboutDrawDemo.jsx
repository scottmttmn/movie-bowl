import { useEffect, useRef, useState } from "react";
import BowlIllustration from "../BowlIllustration";
import SoloDrawReveal from "../SoloDrawReveal";
import { DEFAULT_DRAW_METHOD, getDrawMethod } from "../../utils/drawMethods";
import { getContributorBucketKey } from "../../utils/drawBuckets";
import { getDrawReveal, getDrawRevealPreview, getDrawRevealTimeline } from "../../utils/drawReveal";
import { prefersReducedMotion } from "../../utils/houseLights";

// What a new bowl draws by, so the sample shows the method people start with.
const SAMPLE_METHOD = getDrawMethod(DEFAULT_DRAW_METHOD);

// The second name is short on purpose: a pile's card on a phone cuts a long one.
const SAMPLE_BOWL = [
  {
    id: "you",
    chipLabel: "You",
    pickLabel: "your picks",
    movieCount: 47,
    titles: ["Moonlight", "The Nice Guys", "Knives Out"],
  },
  {
    id: "maya",
    chipLabel: "Maya",
    pickLabel: "Maya's picks",
    movieCount: 28,
    titles: ["Arrival", "Spirited Away", "The Thing"],
  },
];

// The reveal reads only who each slip belongs to, so the pool is names alone.
const SAMPLE_POOL = SAMPLE_BOWL.flatMap((person) =>
  Array.from({ length: person.movieCount }, () => ({ added_by_name: person.chipLabel }))
);

function pickFromSampleBowl(previousResult) {
  const contributorIndex = Math.floor(Math.random() * SAMPLE_BOWL.length);
  const contributor = SAMPLE_BOWL[contributorIndex];
  const titleIndex = Math.floor(Math.random() * contributor.titles.length);
  let title = contributor.titles[titleIndex];

  if (previousResult?.id === contributor.id && previousResult?.title === title) {
    title = contributor.titles[(titleIndex + 1) % contributor.titles.length];
  }

  return {
    id: contributor.id,
    chipLabel: contributor.chipLabel,
    pickLabel: contributor.pickLabel,
    title,
  };
}

export default function AboutDrawDemo() {
  const [run, setRun] = useState(null);
  const bowlRef = useRef(null);
  const [result, setResult] = useState(null);
  const [announcement, setAnnouncement] = useState("");
  const lastResultRef = useRef(null);
  const timerRef = useRef(null);

  useEffect(
    () => () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    },
    []
  );

  const drawMovie = () => {
    if (run) return;
    const nextResult = pickFromSampleBowl(lastResultRef.current);
    lastResultRef.current = nextResult;
    const next = {
      startedAt: Date.now(),
      previewAt: 0,
      resultAt: 0,
      reducedMotion: prefersReducedMotion(),
      preview: getDrawRevealPreview({ drawMethod: SAMPLE_METHOD.id, pool: SAMPLE_POOL }),
      reveal: getDrawReveal({
        drawMethod: SAMPLE_METHOD.id,
        pool: SAMPLE_POOL,
        drawn: { title: nextResult.title, added_by_name: nextResult.chipLabel },
        turnBucketKey: getContributorBucketKey({ added_by_name: nextResult.chipLabel }),
      }),
      title: nextResult.title,
      originRect: bowlRef.current?.getBoundingClientRect() || null,
    };
    setResult(null);
    setRun(next);
    setAnnouncement("");
    timerRef.current = window.setTimeout(() => {
      setResult(nextResult);
      setRun(null);
      setAnnouncement(`${nextResult.title} was drawn from ${nextResult.pickLabel}.`);
    }, getDrawRevealTimeline(next).openAt);
  };

  return (
    <article className="about-demo-card about-demo-card-featured flex h-full flex-col">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-[0.16em] text-rose-300">
          A sample bowl
        </h2>
        <span className="text-xs font-medium text-slate-400">75 movies</span>
      </div>

      <div className="relative mt-2 flex flex-1 flex-col justify-center">
        <div ref={bowlRef}>
          <BowlIllustration className="mx-auto h-36 w-full max-w-sm sm:h-44" />
        </div>

        <div className="mt-1 flex flex-wrap justify-center gap-1.5" aria-label="Sample contributors">
          {SAMPLE_BOWL.map((group) => (
            <span
              key={group.id}
              className="rounded-full border border-slate-700/80 bg-slate-950/65 px-2.5 py-1 text-xs text-slate-300"
            >
              {group.chipLabel} · {group.movieCount}
            </span>
          ))}
        </div>

        {/* Laid over the bowl's front rather than under it, so a draw never
            pushes the button off the bottom of a small phone. The position is on
            a wrapper because the ticket's own class is relative and rotated. */}
        {result ? (
          <div className="absolute inset-x-0 bottom-0 mx-auto max-w-xs">
            <div className="about-paper-ticket w-full text-center">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-rose-800/70">
                Tonight&apos;s draw
              </p>
              <p className="mt-1 text-xl font-bold tracking-tight text-slate-950">{result.title}</p>
              <p className="mt-1 text-xs font-semibold text-slate-600">From {result.pickLabel}</p>
            </div>
          </div>
        ) : null}
      </div>

      <div className="mt-5">
        <button type="button" className="btn btn-primary w-full" onClick={drawMovie}>
          {result ? "Draw again" : "Draw tonight's movie"}
        </button>
      </div>

      {run && <SoloDrawReveal run={run} method={SAMPLE_METHOD} intro="Drawing from the sample bowl." />}

      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>
    </article>
  );
}
