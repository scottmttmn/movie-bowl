// The end of the draw reveal: the slip that was just opened shrinks onto the
// drawn movie's poster while the dark stage fades off the screen under it.
//
// By then the draw is over and its screen has closed the stage, so this plays
// on a copy of the stage's last frame. The movie is already open, focused and
// usable underneath, and no screen has to wait for the slip or know about it.
// See output/designs/draw-method-reveals.md.

const FADE_MS = 420;
// A phone's sheet rises for 240ms, and the poster has no resting place until
// it is up.
const SETTLE_MS = 280;
const FLIGHT_MS = 500;
const GIVE_UP_MS = 200;

// Marks what the slip lands on: the drawn movie's poster, or an anything
// bowl's paper slip.
const TARGET = "[data-drawn-slip-target]";
const EASE = "cubic-bezier(0.5, 0, 0.2, 1)";

function getTarget() {
  const target = document.querySelector(TARGET);
  const rect = target?.getBoundingClientRect();
  if (!rect?.width || !rect.height) return null;
  // Previews may already be playing over the movie. A slip landing on a poster
  // nobody can see would cross them for no reason.
  const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
  return target.contains(hit) ? rect : null;
}

export function landDrawnSlip(stage) {
  // Decoration only: a browser that cannot animate simply shows the movie.
  if (!stage || typeof stage.animate !== "function") return;
  const slip = stage.querySelector(".draw-reveal-hero");
  if (!slip) return;

  const copy = stage.cloneNode(true);
  copy.classList.add("is-landing");
  // Everything else on the stage has already flown or faded.
  copy.querySelectorAll(".draw-reveal-slip, .draw-reveal-card, .draw-reveal-header, .draw-reveal-drawn-by")
    .forEach((node) => node.remove());
  document.body.appendChild(copy);

  copy.querySelectorAll(".draw-reveal-veil, .draw-reveal-glow, .draw-reveal-bowl").forEach((node) => {
    node.animate({ opacity: 0 }, { duration: FADE_MS, easing: "ease", fill: "forwards" });
  });

  const hero = copy.querySelector(".draw-reveal-hero");
  window.setTimeout(() => {
    const target = getTarget();
    if (!target) {
      hero.animate({ opacity: 0 }, { duration: GIVE_UP_MS, fill: "forwards" });
      window.setTimeout(() => copy.remove(), GIVE_UP_MS);
      return;
    }
    const from = hero.getBoundingClientRect();
    const x = target.left + target.width / 2 - (from.left + from.width / 2);
    const y = target.top + target.height / 2 - (from.top + from.height / 2);
    const landed = `translate(${x}px, ${y}px) rotate(0deg) scale(${target.width / from.width})`;
    hero.animate(
      { transform: ["translate(0, 0) rotate(-1.5deg) scale(1)", landed] },
      { duration: FLIGHT_MS, easing: EASE, fill: "forwards" }
    );
    hero.animate(
      { opacity: [1, 1, 0], offset: [0, 0.7, 1] },
      { duration: FLIGHT_MS, fill: "forwards" }
    );
    window.setTimeout(() => copy.remove(), FLIGHT_MS);
  }, SETTLE_MS);
}
