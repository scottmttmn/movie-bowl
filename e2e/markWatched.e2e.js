import { expect, test } from "./support/fakeBackend";

// "I watched it": one of your own movies leaves the bowl without a draw. Just
// you, and it is yours alone; with someone else, the bowl watched it.

function seed(backend) {
  const { state } = backend;
  state.profiles[0].display_name = "Scott";
  state.profiles.push({ id: "user-robin", email: "robin@example.com", display_name: "Robin", streaming_services: [] });
  state.bowls.push({
    id: "bowl-mark", name: "Friday Night", owner_id: "user-smoke", draw_access_mode: "all_members",
    draw_method: "person_first", created_at: "2026-09-01T12:00:00.000Z",
  });
  state.bowl_members.push(
    { id: "member-scott", bowl_id: "bowl-mark", user_id: "user-smoke", role: "Owner" },
    { id: "member-robin", bowl_id: "bowl-mark", user_id: "user-robin", role: "Member" },
  );
  [["Paris, Texas", 655], ["Local Hero", 11235]].forEach(([title, tmdbId], index) => state.bowl_movies.push({
    id: `movie-${index}`, bowl_id: "bowl-mark", tmdb_id: tmdbId, title, added_by: "user-smoke",
    added_at: "2026-09-02T12:00:00.000Z", drawn_at: null,
  }));
}

async function openSheet(page) {
  await page.goto("/bowl/bowl-mark");
  const mine = page.locator("#my-movies");
  const toggle = mine.getByRole("button", { name: /^My Movies/ });
  if (await toggle.getAttribute("aria-expanded") === "false") await toggle.click();
  await mine.getByRole("button", { name: /Paris, Texas/ }).first().click();
  await page.getByRole("button", { name: "I watched it" }).click();
  return page.getByRole("dialog", { name: "Paris, Texas" });
}

test("just you: it leaves the bowl for your history, and undo brings it back", async ({ page, backend }) => {
  seed(backend);
  await backend.authenticate(page);
  const sheet = await openSheet(page);
  await expect(sheet.getByText("Moves to your Watch History")).toBeVisible();
  await sheet.getByRole("button", { name: "Watched it", exact: true }).click();

  await expect(page.getByRole("dialog")).toHaveCount(0);
  const card = page.locator("#my-movies").getByRole("button", { name: /Paris, Texas/ });
  await expect(card).toHaveCount(0);
  await expect(page.locator("#watched")).not.toContainText("1 watched");
  expect(backend.state.user_watch_events.map((row) => row.user_id)).toEqual(["user-smoke"]);

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(card.first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Undo" })).toHaveCount(0);
  expect(backend.state.user_watch_events).toHaveLength(0);

  // Watch History can take it back too, for two hours.
  await (await openSheet(page)).getByRole("button", { name: "Watched it", exact: true }).click();
  await expect(card).toHaveCount(0);
  await page.goto("/watch-list");
  await expect(page.getByText("Just me")).toBeVisible();
});

test("together: it lands in the bowl's Watched, with your thumb, and in both histories", async ({ page, backend }) => {
  seed(backend);
  await backend.authenticate(page);
  const sheet = await openSheet(page);
  await sheet.getByRole("button", { name: "Robin watched it" }).click();
  await expect(sheet.getByText("Moves to Friday Night's Watched")).toBeVisible();
  await sheet.getByRole("button", { name: "Like", exact: true }).click();
  await sheet.getByRole("button", { name: "Watched it", exact: true }).click();

  await expect(page.getByRole("dialog")).toHaveCount(0);
  const toggle = page.getByRole("button", { name: /^Watched 1 watched/ });
  await expect(toggle).toBeVisible();
  if (await toggle.getAttribute("aria-expanded") === "false") await toggle.click();
  await expect(page.locator("#watched").getByRole("img", { name: "You rated it: Like" })).toBeVisible();
  expect(backend.state.user_watch_events.map((row) => row.user_id).sort()).toEqual(["user-robin", "user-smoke"]);

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("#my-movies").getByRole("button", { name: /Paris, Texas/ }).first()).toBeVisible();
  await expect(toggle).toHaveCount(0);
  expect(backend.state.user_watch_events).toHaveLength(0);
});
