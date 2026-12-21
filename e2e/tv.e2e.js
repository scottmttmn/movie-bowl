import { expect, test } from "./support/fakeBackend";

test("the signed-out TV route shows pairing instead of the standard login", async ({
  page,
  backend,
}, testInfo) => {
  test.skip(Boolean(testInfo.project.use.isMobile), "TV smoke coverage uses the desktop viewport.");

  await page.goto("/tv");

  await expect(page.getByRole("heading", { name: "Connect Movie Bowl" })).toBeVisible();
  await expect(page.getByText("ABCD-2345")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Stop searching. Start watching." })).toHaveCount(0);
  await expect(page.getByRole("navigation")).toHaveCount(0);
  expect(backend.requests).toContainEqual(
    expect.objectContaining({ method: "POST", pathname: "/api/tv-pairing/start" })
  );
});

test("a paired TV can use remote selection to open a bowl", async ({ page, backend }, testInfo) => {
  test.skip(Boolean(testInfo.project.use.isMobile), "TV smoke coverage uses the desktop viewport.");

  await page.setViewportSize({ width: 1920, height: 1080 });
  await backend.authenticate(page);
  backend.state.bowls.push({
    id: "bowl-tv",
    name: "Smoke TV",
    owner_id: "user-smoke",
    draw_access_mode: "all_members",
    draw_method: "person_first",
    created_at: "2026-08-21T12:00:00.000Z",
  });
  backend.state.bowl_members.push({
    id: "member-tv",
    bowl_id: "bowl-tv",
    user_id: "user-smoke",
    role: "Owner",
  });
  backend.state.bowl_movies.push({
    id: "movie-tv",
    bowl_id: "bowl-tv",
    tmdb_id: -100,
    title: "TV Smoke Feature",
    added_by: "user-smoke",
    added_by_name: null,
    added_at: "2026-08-21T12:00:00.000Z",
    drawn_at: null,
    genres: ["Drama"],
    runtime: 100,
  });

  await page.goto("/tv/bowls");

  await expect(page.getByRole("heading", { name: "Choose a bowl" })).toBeVisible();
  const bowlButton = page.getByRole("button", { name: /Smoke TV/ });
  const signOut = page.getByRole("button", { name: "Sign out of this TV", exact: true });
  await expect(bowlButton).toBeFocused();
  await bowlButton.press("ArrowUp");
  await expect(signOut).toBeFocused();
  await signOut.press("ArrowDown");
  await expect(bowlButton).toBeFocused();
  await bowlButton.press("ArrowUp");
  await expect(signOut).toBeFocused();
  // Feedback sits beside sign-out and hands off to a phone.
  const feedback = page.getByRole("button", { name: "Feedback", exact: true });
  await signOut.press("ArrowRight");
  await expect(feedback).toBeFocused();
  await feedback.press("Enter");
  await expect(page.getByRole("dialog", { name: "Feedback" }).getByRole("img", { name: /QR code/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Feedback" })).toHaveCount(0);
  await expect(bowlButton).toBeFocused();
  await bowlButton.press("ArrowUp");
  await expect(signOut).toBeFocused();
  await signOut.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Sign out of this TV?" });
  const cancel = dialog.getByRole("button", { name: "Cancel" });
  const confirm = dialog.getByRole("button", { name: "Sign out", exact: true });
  await expect(cancel).toBeFocused();
  await cancel.press("ArrowRight");
  await expect(confirm).toBeFocused();
  await confirm.press("ArrowDown");
  await expect(confirm).toBeFocused();
  await confirm.press("ArrowLeft");
  await expect(cancel).toBeFocused();
  await cancel.press("Enter");
  await expect(signOut).toBeFocused();
  await signOut.press("Enter");
  await expect(cancel).toBeFocused();
  await cancel.press("Escape");
  await expect(signOut).toBeFocused();
  expect(backend.requests.filter((request) => request.pathname === "/auth/v1/logout")).toHaveLength(0);
  await signOut.press("ArrowDown");
  await expect(bowlButton).toBeFocused();
  await bowlButton.press("Enter");

  await expect(page).toHaveURL(/\/tv\/bowl\/bowl-tv$/);
  await expect(page.getByRole("heading", { level: 1, name: "Smoke TV" })).toBeVisible();
  await expect(page.getByText("OK to select", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: /Draw a movie/ }).press("Enter");
  await expect(page.getByRole("dialog", { name: "Draw a movie?" })).toBeVisible();
  await page.getByRole("button", { name: "Draw", exact: true }).press("Enter");
  await expect(page.getByRole("heading", { name: "TV Smoke Feature" })).toBeVisible({
    timeout: 15_000,
  });
});

test("TV sign-out can retry a failure, revokes only this session, and returns to pairing", async ({ page, backend }, testInfo) => {
  test.skip(Boolean(testInfo.project.use.isMobile), "TV smoke coverage uses the desktop viewport.");
  await page.setViewportSize({ width: 1280, height: 720 });
  await backend.authenticate(page);
  await page.goto("/tv/bowls");
  await expect(page.getByRole("heading", { name: "No bowls found" })).toBeVisible();
  await page.evaluate(() => {
    localStorage.setItem("movie-bowl:tv:last-bowl:user-smoke", "remembered-bowl");
    localStorage.setItem("movie-bowl:tv:draw-settings:user-smoke", JSON.stringify({ theaterModeEnabled: true }));
    localStorage.setItem("movie-bowl:tv:recent-trailers", "[101]");
  });

  // Signing out is the only thing the picker offers an empty account. Nothing
  // here navigates into the phone app: on a television that is a screen no
  // remote can drive, and the Google TV shell closes itself rather than show it.
  await expect(page.getByRole("button", { name: "Exit TV mode", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open the full app" })).toHaveCount(0);
  await expect(page.getByRole("button")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Sign out of this TV", exact: true })).toBeFocused();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: testInfo.outputPath("tv-account-actions.png") });
  await page.getByRole("button", { name: "Sign out of this TV", exact: true }).press("Enter");
  const dialog = page.getByRole("dialog", { name: "Sign out of this TV?" });
  const cancel = dialog.getByRole("button", { name: "Cancel" });
  const confirm = dialog.getByRole("button", { name: "Sign out", exact: true });
  await expect(cancel).toBeFocused();
  await cancel.press("Shift+Tab");
  await expect(confirm).toBeFocused();
  await confirm.press("Tab");
  await expect(cancel).toBeFocused();
  await page.screenshot({ path: testInfo.outputPath("tv-sign-out-confirmation.png") });

  let attempts = 0;
  let finishSignOut;
  const pendingResponse = new Promise((resolve) => { finishSignOut = resolve; });
  await page.route("**/auth/v1/logout?*", async (route) => {
    expect(new URL(route.request().url()).searchParams.get("scope")).toBe("local");
    attempts += 1;
    if (attempts === 1) {
      await route.fulfill({ status: 400, json: { message: "Sign-out unavailable" } });
      return;
    }
    await pendingResponse;
    await route.fulfill({ status: 200, json: {} });
  });
  await confirm.press("Enter");
  await expect(dialog.getByRole("alert")).toContainText("Couldn’t sign out");
  expect(backend.consoleErrors).toEqual(["Failed to load resource: the server responded with a status of 400 (Bad Request)"]);
  backend.consoleErrors.length = 0;
  expect(await page.evaluate(() => Boolean(localStorage.getItem("sb-127-auth-token")))).toBe(true);
  await confirm.press("Enter");
  const pending = dialog.getByRole("button", { name: "Signing out…" });
  await expect(pending).toBeVisible();
  await pending.press("Enter");
  await pending.press("Escape");
  await expect(dialog).toBeVisible();
  // Polled, not read once: `attempts` is incremented inside the route handler,
  // so it counts requests that have reached the network. The button flips to
  // "Signing out…" the moment the click handler runs, which is earlier -- and
  // nothing between that and here waits for the fetch to be issued. Reading it
  // once raced the request and failed about a third of the time.
  await expect.poll(() => attempts).toBe(2);
  finishSignOut();
  await expect(page.getByRole("heading", { name: "Connect Movie Bowl" })).toBeVisible();
  await expect(page.getByText("smoke@example.com")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("sb-127-auth-token"))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem("movie-bowl:tv:last-bowl:user-smoke"))).toBe("remembered-bowl");
  expect(await page.evaluate(() => localStorage.getItem("movie-bowl:tv:recent-trailers"))).toBe("[101]");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("movie-bowl:tv:draw-settings:user-smoke"))))
    .toEqual({ theaterModeEnabled: true });
});

// The count is the dots beside the curtain switch and is walked, not typed,
// because a remote has one gesture. Only a real browser can say the dots are
// reachable from the switch beside them.
test("the remote can walk the preview count beside the theater switch", async ({ page, backend }, testInfo) => {
  test.skip(Boolean(testInfo.project.use.isMobile), "TV smoke coverage uses the desktop viewport.");

  await page.setViewportSize({ width: 1920, height: 1080 });
  await backend.authenticate(page);
  backend.state.bowls.push({
    id: "bowl-tv-count", name: "Count TV", owner_id: "user-smoke",
    draw_access_mode: "all_members", draw_method: "person_first",
    created_at: "2026-08-21T12:00:00.000Z",
  });
  backend.state.bowl_members.push({
    id: "member-tv-count", bowl_id: "bowl-tv-count", user_id: "user-smoke", role: "Owner",
  });
  backend.state.bowl_movies.push({
    id: "movie-count", bowl_id: "bowl-tv-count", tmdb_id: -401, title: "Count Feature",
    added_by: "user-smoke", added_by_name: null, added_at: "2026-08-21T12:00:00.000Z",
    drawn_at: null, genres: ["Drama"], runtime: 100,
  });

  await page.goto("/tv/bowl/bowl-tv-count");

  const toggle = page.getByRole("switch", { name: /theater mode/i });
  await toggle.focus();
  await toggle.press("Enter");

  const count = page.getByRole("button", { name: "Up to 3 previews, change" });
  await expect(count).toBeVisible();
  await count.focus();
  await count.press("Enter");
  await expect(page.getByRole("button", { name: "Up to 4 previews, change" })).toBeFocused();

  // The dots are left the way they were reached: the switch is their
  // neighbour, so the pair never becomes somewhere you can arrow into and not
  // back out of.
  await page.keyboard.press("ArrowLeft");
  // Armed here rather than inherited, so the switch's own name carries the
  // divergence the mark beside it shows.
  await expect(page.getByRole("switch", { name: "Theater mode on, set on this TV" })).toBeFocused();

  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("movie-bowl:tv:draw-settings:user-smoke"))))
    .toEqual({ theaterModeEnabled: true, theaterTrailerCount: 4 });
});

// Friday 8:05 PM in Chicago, fixed so the half hours on the button are known.
// In the past on purpose: the fake session's expiry is real time.
test.describe("finish by", () => {
  test.use({ timezoneId: "America/Chicago" });

  test("the remote steps tonight's finish time beside the theater switch", async ({ page, backend }, testInfo) => {
    test.skip(Boolean(testInfo.project.use.isMobile), "TV smoke coverage uses the desktop viewport.");

    await page.clock.setFixedTime(new Date("2026-01-17T02:05:00.000Z"));
    await page.setViewportSize({ width: 1920, height: 1080 });
    await backend.authenticate(page);
    backend.state.bowls.push({
      id: "bowl-tv-length", name: "Length TV", owner_id: "user-smoke",
      draw_access_mode: "all_members", draw_method: "person_first",
      created_at: "2026-01-01T12:00:00.000Z",
    });
    backend.state.bowl_members.push({
      id: "member-tv-length", bowl_id: "bowl-tv-length", user_id: "user-smoke", role: "Owner",
    });
    backend.state.bowl_movies.push(...[100, 140, 170, 200].map((runtime, index) => ({
      id: `movie-length-${index}`, bowl_id: "bowl-tv-length", tmdb_id: -(500 + index), title: `Length ${runtime}`,
      added_by: "user-smoke", added_by_name: null, added_at: "2026-01-01T12:00:00.000Z",
      drawn_at: null, genres: ["Drama"], runtime,
    })));

    await page.goto("/tv/bowl/bowl-tv-length");
    const readout = page.locator(".tv-draw-readout .tv-draw-readout-stat strong").first();
    await expect(readout).toHaveText("4");

    const finishBy = page.getByRole("button", { name: "Finish by any time, change" });
    await finishBy.focus();
    await finishBy.press("Enter");
    // 10:00 leaves 115 minutes.
    await expect(page.getByRole("button", { name: "Finish by 10:00, change" })).toBeFocused();
    await expect(readout).toHaveText("1");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    // 11:00 leaves 175.
    await expect(page.getByRole("button", { name: "Finish by 11:00, change" })).toBeFocused();
    await expect(readout).toHaveText("3");

    // Right of it is the curtain switch, so the pair reads as one row.
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("switch", { name: /theater mode/i })).toBeFocused();

    // Kept for this bowl on this TV, apart from the settings it overrides.
    expect(await page.evaluate(() => localStorage.getItem("movie-bowl:tv:draw-settings:user-smoke"))).toBeNull();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("movieBowl.finishBy.v1:user-smoke:tv:bowl-tv-length"))))
      .toEqual({ endsAt: Date.parse("2026-01-17T05:00:00.000Z") });
  });
});

// This app's focus ring is an outer box-shadow, and the old ticket's mask once
// clipped it away entirely. The curtain switch has no mask, and this keeps it
// that way.
test("the theater switch can show a focus ring", async ({ page, backend }, testInfo) => {
  test.skip(Boolean(testInfo.project.use.isMobile), "TV smoke coverage uses the desktop viewport.");

  await page.setViewportSize({ width: 1920, height: 1080 });
  await backend.authenticate(page);
  backend.state.bowls.push({
    id: "bowl-tv-focus", name: "Focus TV", owner_id: "user-smoke",
    draw_access_mode: "all_members", draw_method: "person_first",
    created_at: "2026-08-21T12:00:00.000Z",
  });
  backend.state.bowl_members.push({
    id: "member-tv-focus", bowl_id: "bowl-tv-focus", user_id: "user-smoke", role: "Owner",
  });
  backend.state.bowl_movies.push({
    id: "movie-focus", bowl_id: "bowl-tv-focus", tmdb_id: -400, title: "Focus Feature",
    added_by: "user-smoke", added_by_name: null, added_at: "2026-08-21T12:00:00.000Z",
    drawn_at: null, genres: ["Drama"], runtime: 100,
  });

  await page.goto("/tv/bowl/bowl-tv-focus");

  const toggle = page.getByRole("switch", { name: /theater mode/i });
  await toggle.focus();

  const painted = await toggle.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      masked: (cs.maskImage || cs.webkitMaskImage || "none") !== "none",
      ring: cs.boxShadow,
    };
  });

  expect(painted.masked).toBe(false);
  expect(painted.ring).not.toBe("none");
});

test("TV Watch History opens details and applies the bounded return cleanup", async ({
  page,
  backend,
}, testInfo) => {
  test.skip(Boolean(testInfo.project.use.isMobile), "TV smoke coverage uses the desktop viewport.");

  await page.setViewportSize({ width: 1920, height: 1080 });
  await backend.authenticate(page);
  const now = Date.now();
  const recentDrawnAt = new Date(now - 60 * 60 * 1000).toISOString();
  const olderDrawnAt = new Date(now - 3 * 60 * 60 * 1000).toISOString();
  backend.state.bowls.push({
    id: "bowl-tv-history",
    name: "TV History Bowl",
    owner_id: "user-smoke",
    draw_access_mode: "all_members",
    draw_method: "person_first",
    created_at: olderDrawnAt,
  });
  backend.state.bowl_members.push({
    id: "member-tv-history",
    bowl_id: "bowl-tv-history",
    user_id: "user-smoke",
    role: "Owner",
  });
  backend.state.bowl_movies.push(
    {
      id: "movie-tv-ready",
      bowl_id: "bowl-tv-history",
      tmdb_id: -200,
      title: "Ready Feature",
      added_by: "user-smoke",
      added_at: olderDrawnAt,
      drawn_at: null,
    },
    {
      id: "movie-tv-recent",
      bowl_id: "bowl-tv-history",
      tmdb_id: -201,
      title: "Recent History Feature",
      note: "The recent bowl note.",
      added_by: "user-smoke",
      added_by_name: "Sam",
      added_at: olderDrawnAt,
      drawn_at: recentDrawnAt,
      drawn_by: "user-smoke",
    },
    {
      id: "movie-tv-older",
      bowl_id: "bowl-tv-history",
      tmdb_id: -202,
      title: "Older History Feature",
      note: "The older bowl note.",
      added_by: "user-smoke",
      added_by_name: "Jo",
      added_at: olderDrawnAt,
      drawn_at: olderDrawnAt,
      drawn_by: "user-smoke",
    }
  );
  backend.state.bowl_draw_events.push(
    {
      id: "draw-tv-recent",
      bowl_id: "bowl-tv-history",
      source_bowl_movie_id: "movie-tv-recent",
      tmdb_id: -201,
      title: "Recent History Feature",
      note: "The recent bowl note.",
      added_by: "user-smoke",
      added_by_name: "Sam",
      drawn_at: recentDrawnAt,
      returned_at: null,
    },
    {
      id: "draw-tv-older",
      bowl_id: "bowl-tv-history",
      source_bowl_movie_id: "movie-tv-older",
      tmdb_id: -202,
      title: "Older History Feature",
      note: "The older bowl note.",
      added_by: "user-smoke",
      added_by_name: "Jo",
      drawn_at: olderDrawnAt,
      returned_at: null,
    }
  );
  backend.state.user_watch_events.push(
    {
      id: "watch-tv-recent",
      user_id: "user-smoke",
      source_draw_event_id: "draw-tv-recent",
      source_kind: "bowl_draw",
      title: "Recent History Feature",
      watched_on: recentDrawnAt.slice(0, 10),
    },
    {
      id: "watch-tv-older",
      user_id: "user-smoke",
      source_draw_event_id: "draw-tv-older",
      source_kind: "bowl_draw",
      title: "Older History Feature",
      watched_on: olderDrawnAt.slice(0, 10),
    }
  );

  await page.goto("/tv/bowl/bowl-tv-history");

  const drawButton = page.getByRole("button", { name: /Draw a movie/ });
  const recentCard = page.getByRole("button", {
    name: "View details for Recent History Feature in Watch History",
  });
  await expect(drawButton).toBeFocused();

  // The length button and theater switch sit between the draw control and the
  // strip, so down passes through that row. Where it lands in the strip is
  // geometry, not order: the row is centred under the stage, so the card
  // beneath it is not the first one.
  await drawButton.press("ArrowDown");
  await expect(page.locator(".tv-stage-toggles :focus")).toHaveCount(1);
  await page.keyboard.press("ArrowDown");
  await expect(
    page.locator(".tv-recent-movie:focus")
  ).toHaveCount(1);

  await recentCard.focus();
  await recentCard.press("Enter");

  await expect(page.getByRole("heading", { name: "Recent History Feature" })).toBeVisible();
  await expect(page.getByText("The recent bowl note.")).toBeVisible();
  await expect(page.locator(".tv-watched-on")).toBeVisible();
  // Signed in as the bowl's owner, and still no way to erase the bowl's history:
  // whoever holds the remote is not necessarily the owner.
  await expect(page.getByRole("button", { name: /remove/i })).toHaveCount(0);
  // A hand-added title has no trailer, so the one control is where focus lands.
  const moveToBowl = page.getByRole("button", { name: "Move to Bowl", exact: true });
  await expect(moveToBowl).toBeFocused();
  expect(backend.state.bowl_draw_events[0].returned_at).toBeNull();
  expect(backend.state.user_watch_events).toHaveLength(2);

  // Back closes it, as it does the drawn movie.
  await page.keyboard.press("Escape");
  await expect(recentCard).toBeFocused();
  await recentCard.press("Enter");
  // Wait for the page's own autofocus, as on the first visit. It lands from a
  // timer, and press() focuses then types in two steps, so on a slow runner
  // the timer can take focus in between.
  await expect(moveToBowl).toBeFocused();
  await moveToBowl.press("Enter");
  const confirm = page.getByRole("dialog", { name: "Put Recent History Feature back?" });
  await expect(confirm).toBeVisible();
  await expect(confirm.getByRole("button", { name: "Not yet", exact: true })).toBeFocused();
  await confirm.getByRole("button", { name: "Move to Bowl", exact: true }).press("Enter");

  await expect(page.getByText("Recent History Feature is back in the bowl.")).toBeVisible();
  expect(
    backend.state.user_watch_events.some(
      (event) => event.source_draw_event_id === "draw-tv-recent"
    )
  ).toBe(false);

  await expect(recentCard).toHaveCount(0);

  // Past the undo window the return is refused rather than offered, and the
  // pick stays in Watch History because the group did watch it.
  const olderCard = page.getByRole("button", {
    name: "View details for Older History Feature in Watch History",
  });
  await olderCard.press("Enter");
  await expect(page.getByRole("heading", { name: "Older History Feature" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Move to Bowl", exact: true })
  ).toHaveCount(0);
  await expect(page.getByText(/two hours/i)).toHaveCount(0);
  expect(
    backend.state.user_watch_events.some(
      (event) => event.source_draw_event_id === "draw-tv-older"
    )
  ).toBe(true);
});
