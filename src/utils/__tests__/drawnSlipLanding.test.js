import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { landDrawnSlip } from "../drawnSlipLanding";

const copies = () => document.querySelectorAll(".draw-reveal-stage.is-landing");
const heroFrames = () => Element.prototype.animate.mock.contexts
  .map((node, index) => ({ node, frames: Element.prototype.animate.mock.calls[index][0] }))
  .filter(({ node }) => node.classList.contains("draw-reveal-hero"))
  .map(({ frames }) => frames);

function buildStage() {
  const stage = document.createElement("div");
  stage.className = "draw-reveal-stage";
  stage.innerHTML = `
    <div class="draw-reveal-veil"></div><span class="draw-reveal-slip"></span>
    <div class="draw-reveal-bowl"></div><div class="draw-reveal-hero">Heat</div>`;
  return stage;
}

function addPoster({ covered = false } = {}) {
  const poster = document.createElement("div");
  poster.setAttribute("data-drawn-slip-target", "");
  poster.getBoundingClientRect = () => ({ left: 20, top: 600, width: 100, height: 150 });
  document.body.appendChild(poster);
  document.elementFromPoint = () => (covered ? document.body : poster);
}

describe("landDrawnSlip", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Element.prototype.animate = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
    delete Element.prototype.animate;
    delete document.elementFromPoint;
    document.body.innerHTML = "";
  });

  it("flies the opened slip onto the poster and then leaves nothing behind", () => {
    addPoster();
    landDrawnSlip(buildStage());
    expect(copies()).toHaveLength(1);
    expect(document.querySelector(".draw-reveal-slip")).toBeNull();

    vi.advanceTimersByTime(280);
    expect(heroFrames()[0].transform[1]).toContain("translate(70px, 675px)");
    vi.advanceTimersByTime(500);
    expect(copies()).toHaveLength(0);
  });

  it.each([["there is no poster", null], ["previews cover it", { covered: true }]])("fades in place when %s", (_, poster) => {
    if (poster) addPoster(poster);
    landDrawnSlip(buildStage());
    vi.advanceTimersByTime(280);
    expect(heroFrames()).toEqual([{ opacity: 0 }]);
    vi.advanceTimersByTime(200);
    expect(copies()).toHaveLength(0);
  });

  it("does nothing where the browser cannot animate", () => {
    delete Element.prototype.animate;
    landDrawnSlip(buildStage());
    expect(copies()).toHaveLength(0);
  });
});
