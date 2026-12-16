import { expect, test } from "./support/fakeBackend";
import { watchedList } from "./support/watchHistory";

function seedTwoBowls(backend) {
  backend.state.bowls.push(
    {
      id: "solo-bowl-1", name: "Solo One", owner_id: "user-smoke",
      draw_access_mode: "all_members", draw_method: "person_first",
    },
    {
      id: "solo-bowl-2", name: "Solo Two", owner_id: "user-smoke",
      draw_access_mode: "all_members", draw_method: "person_first",
    }
  );
  backend.state.bowl_members.push(
    { id: "solo-member-1", bowl_id: "solo-bowl-1", user_id: "user-smoke", role: "Owner" },
    { id: "solo-member-2", bowl_id: "solo-bowl-2", user_id: "user-smoke", role: "Owner" },
    // Someone to leave out, so the bowl asks who's here.
    { id: "solo-member-3", bowl_id: "solo-bowl-1", user_id: "jordan", role: "Member" }
  );
  backend.state.profiles.push({ id: "jordan", email: "jordan@example.com", display_name: "Jordan", streaming_services: [] });
  backend.state.bowl_movies.push(
    {
      id: "solo-movie-1", bowl_id: "solo-bowl-1", title: "Solo One Pick", tmdb_id: -11,
      added_by: "user-smoke", added_at: "2026-09-01T12:00:00.000Z", drawn_at: null,
      is_pinned: false,
    },
    {
      id: "solo-movie-2", bowl_id: "solo-bowl-2", title: "Solo Two Pick", tmdb_id: -12,
      added_by: "user-smoke", added_at: "2026-09-01T12:00:00.000Z", drawn_at: null,
      is_pinned: false,
    },
    {
      id: "jordan-movie", bowl_id: "solo-bowl-1", title: "Jordan's Pick", tmdb_id: -13,
      added_by: "jordan", added_at: "2026-09-01T12:00:00.000Z", drawn_at: null,
      is_pinned: false,
    }
  );
}

// Tap Draw, leave Jordan out, and draw for yourself from the chosen scope.
async function drawForMyself(page, { allBowls = false } = {}) {
  await page.getByRole("button", { name: "Draw movie from bowl. Choose who's here first." }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Jordan is here" }).click();
  const tiles = sheet.getByRole("radiogroup", { name: "Draw from" });
  await expect(tiles.getByRole("radio", { name: "Solo One, 1 of your movies" })).toHaveAttribute("aria-checked", "true");
  if (allBowls) {
    await tiles.getByRole("radio", { name: /^All my bowls, 2 of your movies$/ }).click();
    await expect(tiles.getByRole("radio", { name: /^All my bowls/ })).toHaveAttribute("aria-checked", "true");
  }
  await sheet.getByRole("button", { name: "Draw for myself" }).click();
}

test("drawing for yourself commits to history and leaves the bowl untouched", async ({ page, backend }) => {
  await backend.authenticate(page);
  seedTwoBowls(backend);

  await page.goto("/bowl/solo-bowl-1");
  // The bowl itself is where it starts, so the pick can only be its title.
  await drawForMyself(page);

  const reveal = page.getByRole("dialog");
  await expect(reveal.getByText("Solo One Pick")).toBeVisible({ timeout: 15_000 });
  await expect(reveal.getByText("Saved to your watch history.")).toBeVisible();
  // No acceptance, redraw or removal on the reveal: it is already committed.
  await expect(reveal.getByRole("button", { name: /again|keep|remove/i })).toHaveCount(0);
  await reveal.getByRole("button", { name: "Close" }).click();
  await expect(page).toHaveURL(/\/bowl\/solo-bowl-1$/);

  // The bowl is exactly as it was, so the group's night is untouched.
  const soloMovie = backend.state.bowl_movies.find((movie) => movie.id === "solo-movie-1");
  expect(soloMovie.drawn_at).toBeNull();
  expect(backend.state.bowl_draw_events).toHaveLength(0);

  await page.goto("/watch-list");
  const entry = watchedList(page).getByRole("listitem", { name: "Solo One Pick" });
  await expect(entry).toBeVisible();
  await expect(entry.getByText("Solo", { exact: true })).toBeVisible();
});

test("watch history can remove the bowl copies of a draw for yourself", async ({ page, backend }) => {
  await backend.authenticate(page);
  seedTwoBowls(backend);

  await page.goto("/bowl/solo-bowl-1");
  await drawForMyself(page, { allBowls: true });

  const reveal = page.getByRole("dialog");
  await expect(reveal.getByText("Saved to your watch history.")).toBeVisible({ timeout: 15_000 });
  const drawnTitle = await reveal.getByRole("heading", { level: 2 }).innerText();
  expect(["Solo One Pick", "Solo Two Pick"]).toContain(drawnTitle);
  await reveal.getByRole("button", { name: "Close" }).click();

  await page.goto("/watch-list");
  await watchedList(page).getByRole("button", { name: drawnTitle }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Edit history" }).click();
  await page.getByRole("button", { name: "Remove from my bowls…" }).click();

  // Custom titles carry a negative synthetic tmdb_id, so this offer can only
  // find the copy through the row the draw recorded.
  const removeButton = page.getByRole("button", { name: /^Remove from Solo/ });
  await expect(removeButton).toBeVisible();
  await removeButton.click();

  await expect
    .poll(() => backend.state.bowl_movies.filter((movie) => movie.title === drawnTitle).length)
    .toBe(0);
});

// With automatic removal on, the draw empties the bowls and undo is the only
// way back -- the one flow where the two actions in watch history stop meaning
// the same thing.
test("automatic removal empties the bowls at reveal and undo puts them back", async ({ page, backend }) => {
  await backend.authenticate(page);
  seedTwoBowls(backend);
  backend.state.bowl_movies.push({
    id: "solo-movie-3", bowl_id: "solo-bowl-2", title: "Solo One Pick", tmdb_id: 3300,
    added_by: "user-smoke", added_at: "2026-09-01T12:00:00.000Z", drawn_at: null,
    is_pinned: false,
  });
  backend.state.bowl_movies.find((movie) => movie.id === "solo-movie-1").tmdb_id = 3300;

  // The Settings toggle that writes this is covered by its own tests; what only
  // a browser can show is what the draw then does to the bowls.
  backend.state.profiles[0].remove_from_bowls_on_solo_draw = true;

  await page.goto("/bowl/solo-bowl-1");
  await drawForMyself(page);

  // Both copies of the title go, including the one in a bowl outside the scope.
  const reveal = page.getByRole("dialog");
  await expect(reveal.getByText(/2 copies were removed from your bowls/)).toBeVisible({ timeout: 15_000 });
  await reveal.getByRole("button", { name: "Close" }).click();

  await expect
    .poll(() => backend.state.bowl_movies.filter((movie) => movie.tmdb_id === 3300).length)
    .toBe(0);

  // The pool behind the sheet must not still offer a copy the server has
  // already taken: this bowl has none of yours left, and your other bowl one.
  await page.getByRole("button", { name: "Draw movie from bowl. Choose who's here first." }).click();
  const tiles = page.getByRole("dialog").getByRole("radiogroup", { name: "Draw from" });
  await expect(tiles.getByRole("radio", { name: "Solo One, 0 of your movies" })).toBeDisabled();
  await expect(tiles.getByRole("radio", { name: "All my bowls, 1 of your movies" })).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");

  await page.goto("/watch-list");
  await watchedList(page).getByRole("button", { name: "Solo One Pick" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Edit history" }).click();
  await page.getByRole("button", { name: "Undo draw" }).click();
  await expect(
    page.getByText("Undo this draw? The 2 copies it removed go back to your bowls.")
  ).toBeVisible();
  await page.getByRole("button", { name: "Undo draw" }).click();

  await expect
    .poll(() => backend.state.bowl_movies.filter((movie) => movie.tmdb_id === 3300).length)
    .toBe(2);
  expect(backend.state.user_watch_events).toHaveLength(0);
});
