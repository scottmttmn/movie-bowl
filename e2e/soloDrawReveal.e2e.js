import { expect, test } from "./support/fakeBackend";

for (const scenario of [
  { name: "web title crowd", tv: false, pinned: false },
  { name: "web pinned crowd", tv: false, pinned: true },
  { name: "TV title crowd", tv: true, pinned: false },
]) {
  test(`drawing for yourself reveals the ${scenario.name} before opening the saved result`, async ({ page, backend, browserName }, testInfo) => {
    test.skip(scenario.tv && Boolean(testInfo.project.use.isMobile), "TV uses the desktop browser.");
    const mobile = Boolean(testInfo.project.use.isMobile);
    if (scenario.tv) await page.setViewportSize({ width: 1920, height: 1080 });
    else if (scenario.pinned) await page.setViewportSize(mobile ? { width: 568, height: 320 } : { width: 844, height: 390 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await backend.authenticate(page);
    for (const id of ["solo-one", "solo-two"]) {
      backend.state.bowls.push({ id, name: id, owner_id: "user-smoke", draw_access_mode: "all_members", draw_method: "rotation" });
      backend.state.bowl_members.push({ id: `member-${id}`, bowl_id: id, user_id: "user-smoke", role: "Owner" });
    }
    // Someone to leave out, so the bowl asks who's here.
    backend.state.bowl_members.push({ id: "member-jordan", bowl_id: "solo-one", user_id: "jordan", role: "Member" });
    backend.state.profiles.push({ id: "jordan", email: "jordan@example.com", display_name: "Jordan", streaming_services: [] });
    const title = "A Very Long Movie Title for Tonight";
    backend.state.bowl_movies.push(...[
      { id: "a", bowl_id: "solo-one", tmdb_id: 601 },
      { id: "b", bowl_id: "solo-two", tmdb_id: 601, is_pinned: scenario.pinned },
      { id: "c", bowl_id: "solo-one", tmdb_id: 602 },
      { id: "d", bowl_id: "solo-two", tmdb_id: -3 },
    ].map((row) => ({ title, added_by: "user-smoke", added_at: "2026-09-01T12:00:00.000Z", drawn_at: null, ...row })));
    backend.state.bowl_movies.push({
      id: "j", bowl_id: "solo-one", tmdb_id: -9, title: "Jordan's Pick", added_by: "jordan",
      added_at: "2026-09-01T12:00:00.000Z", drawn_at: null,
    });
    await page.goto(scenario.tv ? "/tv/bowl/solo-one" : "/bowl/solo-one");
    const draw = page.getByRole("button", { name: scenario.tv ? /Draw a movie/ : "Draw movie from bowl. Choose who's here first." });
    await expect(draw).toBeEnabled();
    await draw.press("Enter");
    const room = page.getByRole("dialog", { name: scenario.tv ? "Who's here?" : undefined });
    await room.getByRole("button", { name: "Jordan is here" }).click();
    await room.getByRole("radio", { name: /^All my bowls/ }).click();

    // Observe the readable window every frame, including the final fold and
    // ink animation. Assertion polling can miss a short, completed reveal.
    await page.evaluate(() => {
      window.soloRevealFrames = [];
      window.soloRevealClosedAt = null;
      let sawHero = false;
      // Every change to the page is a sample too: headless WebKit on a busy
      // runner can paint so few frames that a reveal opens and closes between
      // two of them.
      const observer = new MutationObserver(() => {
        record();
        if (sawHero && !document.querySelector(".draw-reveal-stage:not(.is-landing) .draw-reveal-hero")) {
          window.soloRevealClosedAt = performance.now();
          observer.disconnect();
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
      function record() {
        const hero = document.querySelector(".draw-reveal-stage:not(.is-landing) .draw-reveal-hero");
        if (hero) {
          sawHero = true;
          const rect = hero.getBoundingClientRect();
          const animations = hero.getAnimations({ subtree: true });
          window.soloRevealFrames.push({
            at: performance.now(), opacity: Number(getComputedStyle(hero.querySelector(".draw-reveal-hero-title")).opacity),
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
    const scrollBefore = await page.evaluate(() => {
      // Finish any smooth scroll started by focusing the off-screen draw
      // button on short screens; measure only the reveal's focus change.
      window.scrollTo({ left: window.scrollX, top: window.scrollY, behavior: "instant" });
      return window.scrollY;
    });
    await room.getByRole("button", { name: "Draw for myself" }).click();
    const stage = page.locator(".draw-reveal-stage");
    await expect(stage).toHaveAttribute("data-method", "solo");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(stage).toHaveAttribute("data-phase", "arrange");
    expect(await page.evaluate(() => window.scrollY), "focusing the reveal must preserve the source page").toBe(scrollBefore);
    await expect(stage.locator(".draw-reveal-slip")).toHaveCount(scenario.pinned ? 1 : 3);
    await expect(stage.locator(".draw-reveal-card")).toHaveCount(0);
    await expect(stage.locator(".draw-reveal-pin")).toHaveCount(scenario.pinned ? 1 : 0);
    await expect(stage.locator(".draw-reveal-header")).toBeEmpty();
    if (scenario.tv) await expect(stage).toHaveClass(/tv-draw-reveal-stage/);

    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible({ timeout: 15_000 });
    const { frames, closedAt } = await page.evaluate(() => ({ frames: window.soloRevealFrames, closedAt: window.soloRevealClosedAt }));
    const readable = frames.filter((frame) => frame.opacity === 1 && frame.finished);
    // Headless WebKit on a CI runner paints a handful of frames a second, so
    // there a frame count measures the runner, not the reveal. The hold comes
    // from the animations' own timing and is checked on every engine.
    if (browserName === "chromium") expect(readable.length).toBeGreaterThan(1);
    // Native animation end times and DOM removal measure the actual hold,
    // even when a busy main thread skips our sampling frames.
    expect(closedAt - frames.at(-1).finishedAt).toBeGreaterThan(600);
    // Where no sample caught the title settled, the last one still has to fit.
    for (const frame of readable.length ? readable : frames.slice(-1)) {
      expect(frame.top).toBeGreaterThanOrEqual(frame.headerBottom);
      expect(frame.bottom).toBeLessThan(frame.height);
      expect(frame.left).toBeGreaterThanOrEqual(0);
      expect(frame.right).toBeLessThanOrEqual(frame.width);
    }
    await expect(stage).toHaveCount(0);
    expect(backend.state.user_watch_events).toHaveLength(1);
    expect(backend.state.user_watch_events[0].source_kind).toBe("solo_draw");
    expect(backend.state.bowl_draw_events).toHaveLength(0);
    if (scenario.tv) {
      await page.keyboard.press("Escape");
      await expect(draw).toBeFocused();
    } else {
      await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
  });
}
