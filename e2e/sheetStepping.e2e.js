import { expect, test } from "./support/fakeBackend";

// A movie's sheet steps through the strip it was opened from: ← → on a
// keyboard, chevrons beside it on a wide screen, a swipe on a phone.
const MINE = ["Gran Torino", "Arrival", "Heat", "Sicario"];
const SEEDED = "2026-09-01T12:00:00.000Z";

function seed(backend) {
  const me = backend.state.currentUser?.id || "user-smoke";
  const s = backend.state;
  s.bowls.push({ id: "b1", name: "Friday Night", owner_id: me, draw_access_mode: "all_members", draw_method: "person_first", created_at: SEEDED });
  s.bowl_members.push({ id: "m1", bowl_id: "b1", user_id: me, role: "Owner" });
  s.defaults = { [me]: "b1" };
  s.bowl_movies.push(...MINE.map((title, i) => ({
    id: `mv${i}`, bowl_id: "b1", title, tmdb_id: 5000 + i, poster_path: null, release_date: "2010-01-01",
    runtime: 110, genres: ["Drama"], added_by: me, added_at: SEEDED, drawn_at: null, is_pinned: false,
  })));
}

async function openMovie(page, backend, title) {
  seed(backend);
  await backend.authenticate(page);
  await page.goto("/bowl/b1");
  const section = page.locator("#my-movies");
  await section.getByRole("button", { name: /My Movies/ }).click();
  await section.getByRole("button", { name: `Details for ${title}` }).click();
  await expect(page.getByRole("dialog", { name: title })).toBeVisible();
}

test("steps through My Movies from a movie's sheet with the arrow keys", async ({ page, backend }) => {
  await openMovie(page, backend, "Arrival");
  await expect(page.getByRole("img", { name: "2 of 4" })).toBeVisible();

  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("dialog", { name: "Heat" })).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("dialog", { name: "Gran Torino" })).toBeVisible();
  await expect(page.getByRole("img", { name: "1 of 4" })).toBeVisible();

  // Typing a comment keeps its arrows.
  await page.getByRole("button", { name: /Add a comment/ }).click();
  await page.keyboard.type("Wait");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("dialog", { name: "Gran Torino" })).toBeVisible();
});

test("puts chevrons beside the sheet on a wide screen", async ({ page, backend }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("desktop"), "a phone swipes instead");
  await openMovie(page, backend, "Heat");
  const next = page.getByRole("button", { name: "Next movie" });
  await expect(next).toBeVisible();
  // Outside the sheet, so it covers nothing on it.
  const sheetBox = await page.getByRole("dialog", { name: "Heat" }).boundingBox();
  const nextBox = await next.boundingBox();
  expect(nextBox.x).toBeGreaterThanOrEqual(sheetBox.x + sheetBox.width);

  await next.click();
  await expect(page.getByRole("dialog", { name: "Sicario" })).toBeVisible();
  await expect(next).toBeDisabled();
  await page.getByRole("button", { name: "Previous movie" }).click();
  await expect(page.getByRole("dialog", { name: "Heat" })).toBeVisible();
});

test("swipes to the next movie on a phone", async ({ page, backend, browserName }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("mobile") || browserName !== "chromium", "drives touch through Chromium's protocol");
  await openMovie(page, backend, "Arrival");
  await expect(page.getByRole("button", { name: "Next movie" })).toBeHidden();

  const box = await page.getByRole("heading", { name: "Arrival", level: 2 }).boundingBox();
  const y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, x) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  await touch("touchStart", 330);
  for (let x = 310; x >= 130; x -= 20) await touch("touchMove", x);
  await touch("touchEnd");

  await expect(page.getByRole("dialog", { name: "Heat" })).toBeVisible();
  await expect(page.getByRole("img", { name: "3 of 4" })).toBeVisible();
});
