import { expect, test } from "./support/fakeBackend";

// The one-night mix has two phones in it: the host's, whose who's-here sheet
// shows the code and then the friend, and the friend's, which scanned it.
// Only a browser can say the code fits on a phone's sheet and that the friend
// joins the draw like anyone else in the room.
function seedRoom(s, me) {
  s.bowls.push(
    { id: "room", name: "Friday Night", owner_id: me, draw_access_mode: "all_members", draw_method: "person_first" },
    { id: "sams", name: "Sam & Riley", owner_id: "sam", draw_access_mode: "all_members", draw_method: "person_first" },
  );
  s.bowl_members.push(
    { id: "room-me", bowl_id: "room", user_id: me, role: "Owner" },
    { id: "sams-sam", bowl_id: "sams", user_id: "sam", role: "Owner" },
    { id: "sams-riley", bowl_id: "sams", user_id: "riley", role: "Member" },
  );
  s.profiles.push(
    { id: "sam", email: "sam@example.com", display_name: "Sam", streaming_services: [] },
    { id: "riley", email: "riley@example.com", display_name: "Riley", streaming_services: [] },
  );
  const slip = (id, bowl, title, by) => ({
    id, bowl_id: bowl, title, tmdb_id: -Number(id.replace(/\D/g, "")), added_by: by,
    added_at: "2026-09-01T12:00:00.000Z", drawn_at: null,
  });
  s.bowl_movies.push(
    slip("m1", "room", "Gran Torino", me),
    slip("m2", "sams", "Arrival", "sam"),
    slip("m3", "sams", "Paddington 2", "sam"),
    slip("m4", "sams", "Riley's Secret Pick", "riley"),
  );
}

test("the host's sheet shows a code, and a friend who joins is drawn with", async ({ page, backend }) => {
  const s = backend.state;
  const me = s.currentUser?.id || "user-smoke";
  seedRoom(s, me);
  await backend.authenticate(page);
  await page.goto("/bowl/room");

  // A one-person bowl skips the sheet, so the way in is the people count.
  await page.getByRole("button", { name: "1 person in this bowl. See who." }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Friends" }).click();
  await expect(sheet.getByRole("img", { name: "Code to bring your movies" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Share link" })).toBeInViewport();

  backend.joinMix("room", "sam", ["sams"]);
  await expect(sheet.getByTestId("friend-badge")).toBeVisible({ timeout: 10_000 });
  await expect(sheet.getByText("Sam", { exact: true })).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();

  // Riley's slip never travels: only Sam's own two come along.
  expect(s.bowl_movies.filter((row) => row.mix_guest_id === "sam").map((row) => row.title).sort())
    .toEqual(["Arrival", "Paddington 2"]);

  await page.getByRole("button", { name: "Draw movie from bowl. Choose who's here first." }).click();
  await sheet.getByRole("button", { name: "Draw", exact: true }).click();
  await expect.poll(() => s.bowl_movies.filter((row) => row.bowl_id === "room" && row.drawn_at).length, { timeout: 10_000 }).toBe(1);
  await expect.poll(() => (s.mixSettled || []).length, { timeout: 10_000 }).toBe(1);
  expect(s.mixSettled[0].away).toEqual([]);
});

test("a friend who scans picks their bowls, brings their movies and takes them back", async ({ page, backend }) => {
  const s = backend.state;
  const me = s.currentUser?.id || "user-smoke";
  seedRoom(s, me);
  s.mixLinks = { room: "mix-room" };
  await backend.authenticate(page, { id: "sam", email: "sam@example.com", display_name: "Sam" });
  await page.goto("/mix/mix-room");

  await expect(page.getByRole("heading", { name: "Friday Night" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sam & Riley, 2 of your movies" })).toBeVisible();
  await page.getByRole("button", { name: "Bring 2 movies" }).click();

  await expect(page.getByText("Your movies are in")).toBeAttached();
  await expect.poll(() => s.bowl_movies.filter((row) => row.mix_guest_id === "sam").length).toBe(2);
  await page.getByRole("button", { name: "Take them back" }).click();
  await expect.poll(() => s.bowl_movies.filter((row) => row.mix_guest_id === "sam").length).toBe(0);
  await expect(page.getByRole("button", { name: /Bring 2 movies/ })).toBeVisible();
});

// The television puts the code on the big screen from a "+ Friends" face at
// the end of the row, reachable with the remote, and a friend who joins
// becomes one more face.
test("the TV shows the code from the faces row and a friend joins the room", async ({ page, backend }, testInfo) => {
  test.skip(Boolean(testInfo.project.use.isMobile), "TV smoke coverage uses the desktop viewport.");
  await page.setViewportSize({ width: 1920, height: 1080 });
  const s = backend.state;
  const me = s.currentUser?.id || "user-smoke";
  seedRoom(s, me);
  s.bowl_members.push({ id: "room-robin", bowl_id: "room", user_id: "robin", role: "Member" });
  s.profiles.push({ id: "robin", email: "robin@example.com", display_name: "Robin", streaming_services: [] });
  await backend.authenticate(page);
  await page.goto("/tv/bowl/room");

  const draw = page.getByRole("button", { name: /Draw a movie/i });
  await expect(draw).toBeFocused();
  await draw.press("Enter");
  const panel = page.getByRole("dialog", { name: "Who's here?" });
  const friends = panel.getByRole("button", { name: "Friends" });
  await expect(friends).toBeVisible();

  // Up from Draw to the faces, then along the row to its end.
  await expect(panel.getByRole("button", { name: "Draw", exact: true })).toBeFocused();
  await page.keyboard.press("ArrowUp");
  const friendsFocused = () => friends.evaluate((node) => node === document.activeElement);
  for (let step = 0; step < 5 && !(await friendsFocused()); step += 1) {
    await page.keyboard.press("ArrowRight");
  }
  await expect(friends).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(panel.getByRole("img", { name: "Code to bring your movies" })).toBeInViewport();

  backend.joinMix("room", "sam", ["sams"]);
  await expect(panel.getByTestId("tv-friend-badge")).toBeVisible({ timeout: 10_000 });
  await expect(panel.getByRole("img", { name: "Code to bring your movies" })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Sam is here" })).toHaveAttribute("aria-pressed", "true");

  await panel.getByRole("button", { name: "Draw", exact: true }).click();
  await expect.poll(() => (s.mixSettled || []).length, { timeout: 15_000 }).toBe(1);
});

// What someone here watched in the past year sits out while a friend is
// visiting: on without asking, one switch to undo, and gone with the friend.
function seedSeen(s, me) {
  seedRoom(s, me);
  s.bowl_members.push({ id: "room-robin", bowl_id: "room", user_id: "robin", role: "Member" });
  s.profiles.push({ id: "robin", email: "robin@example.com", display_name: "Robin", streaming_services: [] });
  const watched = (user, movie) => {
    const { tmdb_id, title } = s.bowl_movies.find((row) => row.id === movie);
    s.user_watch_events.push({ id: `seen-${user}-${movie}`, user_id: user, source_kind: "manual", tmdb_id, title, watched_on: new Date().toISOString().slice(0, 10) });
  };
  // Sam has seen the host's one movie and their own Arrival; the host, Paddington 2.
  watched("sam", "m1");
  watched("sam", "m2");
  watched(me, "m3");
}

test("a friend's visit skips what someone here has seen, and one switch undoes it", async ({ page, backend }) => {
  const s = backend.state;
  seedSeen(s, s.currentUser?.id || "user-smoke");
  await backend.authenticate(page);
  await page.goto("/bowl/room");
  await page.getByRole("button", { name: "Draw movie from bowl. Choose who's here first." }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("button", { name: "Robin is here" })).toBeVisible();
  const toggle = sheet.getByRole("switch", { name: /Skip seen in the past year/ });
  await expect(toggle).toHaveCount(0);

  await sheet.getByRole("button", { name: "Friends" }).click();
  backend.joinMix("room", "sam", ["sams"]);
  await expect(toggle).toHaveAccessibleName("Skip seen in the past year, 2 skipped", { timeout: 10_000 });
  await expect(toggle).toBeChecked();
  await expect(sheet.getByRole("listitem", { name: /^Sam, visiting tonight: 1 movie in the draw/ })).toBeVisible();

  await toggle.click();
  await expect(sheet.getByRole("listitem", { name: /^Sam, visiting tonight: 2 movies in the draw/ })).toBeVisible();
  await sheet.getByRole("button", { name: "Sam is here" }).click();
  await expect(toggle).toHaveCount(0);
  await sheet.getByRole("button", { name: "Sam is here" }).click();
  await toggle.click();

  // Only Sam's own Arrival is left: their own viewing does not rule it out.
  await expect(sheet.getByRole("button", { name: "Draw", exact: true })).toBeInViewport();
  await sheet.getByRole("button", { name: "Draw", exact: true }).click();
  await expect.poll(() => s.bowl_draw_events.at(-1)?.title, { timeout: 10_000 }).toBe("Arrival");
});

test("the TV's panel carries the switch, within reach of the remote and on screen", async ({ page, backend }, testInfo) => {
  test.skip(Boolean(testInfo.project.use.isMobile), "TV smoke coverage uses the desktop viewport.");
  await page.setViewportSize({ width: 1280, height: 720 });
  const s = backend.state;
  seedSeen(s, s.currentUser?.id || "user-smoke");
  backend.joinMix("room", "sam", ["sams"]);
  await backend.authenticate(page);
  await page.goto("/tv/bowl/room");
  await page.getByRole("button", { name: /Draw a movie/i }).press("Enter");

  const panel = page.getByRole("dialog", { name: "Who's here?" });
  const toggle = panel.getByRole("switch", { name: "Skip seen in the past year, 2 skipped" });
  await expect(toggle).toBeInViewport({ ratio: 1 });
  await expect(panel.getByRole("button", { name: "Draw", exact: true })).toBeInViewport({ ratio: 1 });
  await expect(panel.getByRole("button", { name: "Draw", exact: true })).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(toggle).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(toggle).not.toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect.poll(() => s.bowl_draw_events.at(-1)?.title, { timeout: 15_000 }).toBe("Arrival");
});
