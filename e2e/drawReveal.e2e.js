import { expect, test } from "./support/fakeBackend";

for (const viewport of [null, { width: 844, height: 390 }, { width: 568, height: 320 }]) {
  test(`the drawn title is readable before the reveal closes${viewport ? ` at ${viewport.width}×${viewport.height}` : ""}`, async ({ page, backend, browserName }) => {
    if (viewport) await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    backend.state.bowls.push({
      id: "reveal-bowl", name: "Reveal Night", owner_id: "user-smoke",
      draw_access_mode: "all_members", draw_method: "person_first",
    });
    backend.state.bowl_members.push({ id: "reveal-member", bowl_id: "reveal-bowl", user_id: "user-smoke", role: "Owner" });
    const title = "A Very Long Movie Title for Tonight";
    backend.state.bowl_movies.push(...Array.from({ length: 8 }, (_, index) => ({
      id: `reveal-movie-${index}`, bowl_id: "reveal-bowl", title, tmdb_id: -(index + 1),
      added_by: null, added_by_name: `Guest ${index + 1}`,
      added_at: "2026-09-01T12:00:00.000Z", drawn_at: null,
    })));
    await backend.authenticate(page);
    await page.goto("/bowl/reveal-bowl");
    await expect(page.getByRole("button", { name: /Drawing from 8 titles/ })).toBeVisible();
    const drawButton = page.getByRole("button", { name: /Draw movie from bowl\. Press and hold to draw\./i });
    await expect(drawButton).toBeEnabled();
    await drawButton.press("Enter");
    await expect(page.getByRole("dialog", { name: "Reveal a movie?" })).toBeVisible();

    // Observe real animation frames through the dashboard's unmount: jsdom
    // cannot catch ink hidden by CSS or a slip clipped by its fixed stage.
    await page.evaluate(() => {
      window.revealFrames = [];
      window.revealClosedAt = null;
      let sawHero = false;
      // Every change to the page is a sample too: headless WebKit on a busy
      // runner can paint so few frames that a reveal opens and closes between
      // two of them.
      const observer = new MutationObserver(() => {
        record();
        if (sawHero && !document.querySelector(".draw-reveal-stage:not(.is-landing) .draw-reveal-hero")) {
          window.revealClosedAt = performance.now();
          observer.disconnect();
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
      function record() {
        const hero = document.querySelector(".draw-reveal-stage:not(.is-landing) .draw-reveal-hero");
        if (hero) {
          sawHero = true;
          const titleNode = hero.querySelector(".draw-reveal-hero-title");
          const rect = hero.getBoundingClientRect();
          const animations = hero.getAnimations({ subtree: true });
          window.revealFrames.push({
            at: performance.now(),
            opacity: Number(getComputedStyle(titleNode).opacity),
            finished: animations.every((animation) => animation.playState === "finished"),
            finishedAt: Math.max(...animations.map((animation) => Number(animation.startTime ?? document.timeline.currentTime) + animation.effect.getComputedTiming().endTime)),
            top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right,
            headerBottom: document.querySelector(".draw-reveal-header").getBoundingClientRect().bottom,
            width: window.innerWidth, height: window.innerHeight,
          });
        }
        return hero;
      }
      const sample = () => {
        const hero = record();
        if (!sawHero || hero) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    await page.getByRole("button", { name: "Reveal Movie" }).click();
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible({ timeout: 10_000 });

    const { frames, closedAt } = await page.evaluate(() => ({ frames: window.revealFrames, closedAt: window.revealClosedAt }));
    const readable = frames.filter((frame) => frame.opacity === 1 && frame.finished);
    // Headless WebKit on a CI runner paints a handful of frames a second, so
    // there a frame count measures the runner, not the reveal: it can close
    // between two samples after a hold of 200ms. The hold itself comes from
    // the animations' own timing and is checked on every engine.
    if (browserName === "chromium") {
      expect(readable.length, "the title and folds should finish while the stage is still mounted").toBeGreaterThan(1);
    }
    const finishedAt = frames.at(-1).finishedAt;
    // Measure the actual hold, including intervals between sampled frames.
    expect(closedAt - finishedAt, "hold the fully opened title long enough to see it").toBeGreaterThan(600);
    // Where no sample caught the title settled, the last one still has to fit.
    for (const frame of readable.length ? readable : frames.slice(-1)) {
      expect(frame.top).toBeGreaterThanOrEqual(frame.headerBottom);
      expect(frame.bottom).toBeLessThan(frame.height);
      expect(frame.left).toBeGreaterThanOrEqual(0);
      expect(frame.right).toBeLessThanOrEqual(frame.width);
    }
    // The slip lands on the movie and takes the last of the stage with it.
    await expect(page.locator(".draw-reveal-stage")).toHaveCount(0);
  });
}
