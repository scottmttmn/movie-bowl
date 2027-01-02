import { expect, test } from "./support/fakeBackend";

// Adding several from one search: the results stay, each added row is marked
// and can be taken back out, and the bowl beside the close button counts them.
test("a search stays open while several movies go into the bowl", async ({ page, backend }, testInfo) => {
  backend.state.bowls.push({ id: "b1", name: "Friday Night", owner_id: "user-smoke", draw_access_mode: "all_members", draw_method: "person_first" });
  backend.state.defaults = { "user-smoke": "b1" };
  backend.state.tmdbSearchResults = [
    { id: 201, title: "Aliens", release_date: "1986-07-18" },
    { id: 202, title: "Alien³", release_date: "1992-05-22" },
    { id: 203, title: "Alien: Romulus", release_date: "2024-08-16" },
  ];
  await backend.authenticate(page);
  await page.goto("/bowl/b1");
  await page.getByRole("button", { name: /^Add (a|your first) movie to this bowl$/ }).click();
  const field = page.getByPlaceholder("Movie, actor or director");
  await field.fill("alien");

  await page.getByRole("button", { name: "Add Aliens", exact: true }).click();
  await page.getByRole("button", { name: "Add Alien: Romulus", exact: true }).click();
  await expect(page.getByRole("button", { name: "Undo adding Alien: Romulus" })).toBeVisible();
  await expect(field).toHaveValue("alien");
  await expect(page.getByRole("button", { name: "Add Alien³", exact: true })).toBeVisible();
  const tally = page.getByRole("button", { name: "Added this session 2" });
  await expect(tally).toBeInViewport({ ratio: 1 });
  await expect.poll(() => backend.state.bowl_movies.map((movie) => movie.title).sort()).toEqual(["Alien: Romulus", "Aliens"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("add-several.png") });

  await page.getByRole("button", { name: "Undo adding Aliens" }).click();
  await expect(page.getByRole("button", { name: "Add Aliens", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Added this session 1" })).toBeVisible();
  await expect.poll(() => backend.state.bowl_movies.map((movie) => movie.title)).toEqual(["Alien: Romulus"]);

  await page.getByRole("button", { name: "Added this session 1" }).click();
  await expect(page.getByRole("list", { name: "Movies added this session" })).toContainText("Alien: Romulus");
});

// Once the sheet closes, what went in drops into the bowl as a slip.
test("a movie just added drops into the bowl when the sheet closes", async ({ page, backend }) => {
  backend.state.bowls.push({ id: "b1", name: "Friday Night", owner_id: "user-smoke", draw_access_mode: "all_members", draw_method: "person_first" });
  backend.state.defaults = { "user-smoke": "b1" };
  backend.state.tmdbSearchResults = [{ id: 201, title: "Aliens", release_date: "1986-07-18" }];
  await backend.authenticate(page);
  await page.goto("/bowl/b1");
  await page.getByRole("button", { name: /^Add (a|your first) movie to this bowl$/ }).click();
  await page.getByPlaceholder("Movie, actor or director").fill("alien");
  await page.getByRole("button", { name: "Add Aliens", exact: true }).click();
  await expect(page.getByRole("button", { name: "Undo adding Aliens" })).toBeVisible();
  await expect(page.getByTestId("bowl-slip-drop")).toHaveCount(0);

  await page.getByRole("button", { name: "Close add movie" }).click();
  await expect(page.getByTestId("bowl-slip-drop")).toHaveText("Aliens");
  await expect(page.getByTestId("bowl-slip-drop")).toHaveCount(0);
});
