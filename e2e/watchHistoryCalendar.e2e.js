import { expect, test } from "./support/fakeBackend";
import { showWatchedMonth, watchedList } from "./support/watchHistory";

// Watch History is a wall calendar, one month at a time. What only a browser
// shows: seven days fit across a phone, the month picker is on screen, and an
// empty day is the way to log a movie on it.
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

test("pages Watch History by month and logs a movie on the day tapped", async ({ page, backend }) => {
  seed(backend);
  await backend.authenticate(page);
  await page.goto("/watch-list");
  await showWatchedMonth(page, "2026-11-14");

  const grid = page.getByRole("grid", { name: "November 2026" });
  const doubleFeature = grid.getByRole("button", { name: "Saturday, November 14: Klaus, Die Hard" });
  await expect(doubleFeature).toBeInViewport();
  // The whole week fits across the screen, phone included.
  const box = await grid.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width);
  await expect(watchedList(page).getByRole("listitem")).toHaveCount(3);

  await page.getByRole("button", { name: "November 2026, pick a month" }).click();
  const picker = page.getByRole("dialog", { name: "Pick a month" });
  await expect(picker.getByRole("button", { name: "June 2025, 1 watched" })).toBeInViewport();
  await picker.getByRole("button", { name: "June 2025, 1 watched" }).click();
  await expect(page.getByRole("grid", { name: "June 2025" })).toBeVisible();
  await expect(watchedList(page).getByRole("button", { name: "Heat" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Previous month" })).toBeDisabled();

  await page.getByRole("button", { name: "Next month" }).click();
  await page.getByRole("button", { name: "Log a movie on Tuesday, July 8" }).click();
  const editor = page.getByRole("dialog", { name: "Log a watched movie" });
  await expect(editor.getByTestId("log-day")).toHaveText("Tuesday, July 8, 2025");
});
