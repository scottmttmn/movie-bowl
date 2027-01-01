import { expect, test } from "./support/fakeBackend";
import { showCalendar, showWatchedMonth, watchedList } from "./support/watchHistory";

// Watch History is a diary of the year or a wall calendar a month at a time,
// whichever was chosen last. What only a browser shows: the switch fits the
// count line, seven days fit across a phone, the month picker is on screen,
// and an empty day is the way to log a movie on it.
function seed(backend) {
  const entry = (id, title, day, posterPath = null) => ({
    id, user_id: "user-smoke", source_kind: "manual", bowl_name: null, tmdb_id: posterPath ? 900 + id.length : -id.length,
    title, poster_path: posterPath, release_date: "1990-01-01", runtime: 110, genres: [], note: null,
    personal_note: null, watched_on: day, created_at: `${day}T22:00:00.000Z`,
  });
  backend.state.user_watch_events.push(
    entry("w-a", "Klaus", "2026-11-14"),
    entry("w-bb", "Die Hard", "2026-11-14"),
    entry("w-ccc", "Arrival", "2026-11-03"),
    entry("w-dddd", "Heat", "2025-06-21"),
  );
}

test("pages Watch History by month and logs a movie on the day tapped", async ({ page, backend }, testInfo) => {
  seed(backend);
  await backend.authenticate(page);
  await page.goto("/watch-list");
  // The list first: this year's movies, newest first.
  await expect(watchedList(page).getByRole("listitem")).toHaveCount(3);
  await showCalendar(page);
  await showWatchedMonth(page, "2026-11-14");

  const grid = page.getByRole("grid", { name: "November 2026" });
  const doubleFeature = grid.getByRole("button", { name: "Saturday, November 14: Die Hard, Klaus" });
  await expect(doubleFeature).toBeInViewport();
  // The whole week fits across the screen, phone included.
  const box = await grid.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width);
  await expect(page.getByTestId("watch-diary")).toHaveCount(0);

  // A day opens on its left poster, steps through the day, and carries on past
  // it: three steps back from the 14th is last June.
  await doubleFeature.click();
  await expect(page.getByRole("dialog", { name: "Die Hard" })).toBeVisible();
  await expect(page.getByText(/^Sat, Nov 14/)).toBeInViewport();
  await expect(page.getByRole("img", { name: "1 of 2 that day" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("dialog", { name: "Klaus" })).toBeVisible();
  for (const title of ["Die Hard", "Arrival", "Heat"]) {
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByRole("dialog", { name: title })).toBeVisible();
  }
  const oldest = page.getByRole("dialog", { name: "Heat" });
  await expect(oldest.getByText("Sat, Jun 21, 2025")).toBeInViewport();
  await oldest.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("grid", { name: "June 2025" })).toBeVisible();
  await showWatchedMonth(page, "2026-11-14");

  await page.getByRole("button", { name: "November 2026, pick a month" }).click();
  const picker = page.getByRole("dialog", { name: "Pick a month" });
  await expect(picker.getByRole("button", { name: "June 2025, 1 watched" })).toBeInViewport();
  await picker.getByRole("button", { name: "June 2025, 1 watched" }).click();
  await expect(page.getByRole("grid", { name: "June 2025" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Saturday, June 21: Heat" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Previous month" })).toBeDisabled();

  await page.getByRole("button", { name: "Next month" }).click();
  const emptyDay = page.getByRole("button", { name: "Log a movie on Tuesday, July 8" });
  // A pointer that hovers sees a + on an empty day; a tap shows nothing first.
  if (testInfo.project.name === "desktop-chromium") {
    const plus = emptyDay.locator("span").last();
    await expect(plus).toHaveCSS("opacity", "0");
    await emptyDay.hover();
    await expect(plus).toHaveCSS("opacity", "1");
  }
  await emptyDay.click();
  const editor = page.getByRole("dialog", { name: "Log a watched movie" });
  await expect(editor.getByTestId("log-day")).toHaveText("Tuesday, July 8, 2025");
  await editor.getByRole("button", { name: "Close" }).first().click();

  // The calendar is still the view after a reload, open on this month again.
  await page.reload();
  await expect(page.getByRole("grid")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Year watched" })).toHaveValue(await page.evaluate(() => String(new Date().getFullYear())));
});
