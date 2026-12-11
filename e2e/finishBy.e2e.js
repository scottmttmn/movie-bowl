import { expect, test } from "./support/fakeBackend";

// Friday 8:05 PM in Chicago, fixed so the half hours on offer are known. In
// the past on purpose: the fake session's expiry runs on real time.
test.use({ timezoneId: "America/Chicago" });
const NOW = new Date("2026-01-17T02:05:00.000Z");

function seed(backend) {
  const s = backend.state;
  s.profiles.push({ id: "robin", email: "robin@example.com", display_name: "Robin", streaming_services: [] });
  s.bowls.push({ id: "late", name: "Friday Night", owner_id: "user-smoke", draw_access_mode: "all_members", draw_method: "person_first" });
  s.bowl_members.push(
    { id: "late-me", bowl_id: "late", user_id: "user-smoke", role: "Owner" },
    { id: "late-robin", bowl_id: "late", user_id: "robin", role: "Member" },
  );
  // [runtime, contributor]: two of each person's fit by 10:30 (145 minutes).
  const slips = [[102, "user-smoke"], [112, "user-smoke"], [170, "user-smoke"], [111, "robin"], [119, "robin"], [157, "robin"]];
  s.bowl_movies.push(...slips.map(([runtime, by], index) => ({
    id: `late-${index}`, bowl_id: "late", title: `Movie ${runtime}`, tmdb_id: -(700 + index),
    added_by: by, added_at: "2026-01-01T12:00:00.000Z", drawn_at: null, genres: ["Drama"], runtime,
  })));
}

test("a finish time at the draw keeps only movies that end in time, and is the Length filter read off the clock", async ({ page, backend }) => {
  await page.clock.setFixedTime(NOW);
  seed(backend);
  await backend.authenticate(page);
  await page.goto("/bowl/late");

  await page.getByRole("button", { name: "Draw movie from bowl. Choose who's here first." }).click();
  const sheet = page.getByRole("dialog");
  const finishBy = sheet.getByRole("group", { name: "Finish by" });
  await expect(finishBy.getByRole("button", { name: "Finish by any time" })).toHaveAttribute("aria-pressed", "true");
  await finishBy.getByRole("button", { name: "Finish by 10:30" }).click();
  await expect(finishBy.getByRole("button", { name: "Finish by 10:30" })).toHaveAttribute("aria-pressed", "true");
  // Each person's pile shrinks to what ends in time.
  await expect(sheet.getByRole("listitem").filter({ hasText: "Robin" })).toContainText("2");
  await page.keyboard.press("Escape");

  // The same limit, in the filter sheet: the longest length is 2 hr 25.
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  const filters = page.getByRole("dialog", { name: "Narrow the draw" });
  await expect(filters.getByText("4 of 6 titles eligible", { exact: true })).toBeVisible();
  await filters.getByRole("button", { name: /^Length\b/ }).click();
  await expect(filters.getByRole("button", { name: /^Length\b/ })).toContainText("Up to 2 hr 25 min");
  await expect(filters.getByRole("button", { name: "Finish by 10:30" })).toHaveAttribute("aria-pressed", "true");

  // Dragging the thumb sets a length, which the row names as the time it ends.
  await filters.getByRole("slider", { name: "Longest length" }).fill("105");
  await expect(filters.getByRole("button", { name: "Finish by 9:50" })).toHaveAttribute("aria-pressed", "true");
  await expect(filters.getByText("1 of 6 titles eligible", { exact: true })).toBeVisible();
  await expect.poll(() => backend.state.profiles[0].default_draw_settings?.runtimeMaxMinutes).toBe(105);
  expect(await page.evaluate(() => localStorage.getItem("movieBowl.finishBy.v1:user-smoke:late"))).toBeNull();

  // Any clears the limit both ways.
  await filters.getByRole("button", { name: "Finish by any time" }).click();
  await expect(filters.getByText("All 6 titles eligible", { exact: true })).toBeVisible();
  await filters.getByRole("button", { name: "Done", exact: true }).click();

  // A time chosen at the draw holds through the draw itself.
  await page.getByRole("button", { name: "Draw movie from bowl. Choose who's here first." }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Finish by 10:00" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Draw", exact: true }).click();
  await expect.poll(() => backend.state.bowl_movies.filter((movie) => movie.drawn_at).length, { timeout: 10_000 }).toBe(1);
  expect(backend.state.bowl_movies.find((movie) => movie.drawn_at).runtime).toBeLessThanOrEqual(115);
});
