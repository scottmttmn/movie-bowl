import { expect, test } from "./support/fakeBackend";
import { showWatchedYear, watchedList } from "./support/watchHistory";

// Recommending a movie by link: made from a watched movie's sheet, opened by
// someone with no account, and added to the reader's own bowl as their slip.
const PARIS = { id: 655, title: "Paris, Texas", release_date: "1984-05-19", poster_path: "/evolution-2.jpg" };
const NOTE = "The phone booth scene.";

function seed(backend, { bowls = [] } = {}) {
  const { state } = backend;
  state.profiles[0].display_name = "Scott";
  state.tmdbSearchResults = [PARIS];
  state.user_watch_events.push({
    id: "watch-paris", user_id: "user-smoke", source_kind: "manual", bowl_name: null, tmdb_id: PARIS.id,
    title: PARIS.title, poster_path: PARIS.poster_path, release_date: PARIS.release_date, note: null,
    personal_note: "Only for me.", watched_on: "2026-11-08", created_at: "2026-11-08T22:00:00.000Z",
  });
  bowls.forEach((name, index) => {
    state.bowls.push({
      id: `bowl-${index}`, name, owner_id: "user-smoke", draw_access_mode: "all_members",
      draw_method: "person_first", created_at: `2026-09-0${index + 1}T12:00:00.000Z`,
    });
    state.bowl_members.push({ id: `member-${index}`, bowl_id: `bowl-${index}`, user_id: "user-smoke", role: "Owner" });
  });
}

test("a link made from a watched movie adds it to a bowl, with the words on it", async ({ page, backend }) => {
  seed(backend, { bowls: ["Friday Night", "Family"] });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { configurable: true, value: async ({ url }) => { window.sharedUrl = url; } });
  });
  await backend.authenticate(page);
  await page.goto("/watch-list");
  await showWatchedYear(page, "2026-11-08");
  await watchedList(page).getByRole("button", { name: "Paris, Texas" }).click();
  await page.getByRole("button", { name: 'Recommend "Paris, Texas" to someone' }).click();

  const sheet = page.getByRole("dialog", { name: "Recommend" });
  const slip = sheet.getByRole("textbox", { name: /Why they should watch it/ });
  await expect(slip).toHaveValue("");
  await slip.fill(NOTE);
  const share = sheet.getByRole("button", { name: "Share link" });
  await expect(share).toBeInViewport();
  await share.click();
  await expect(sheet).toBeHidden();
  // The movie's own sheet is still there to go back to.
  await expect(page.getByRole("dialog", { name: "Paris, Texas" })).toBeVisible();
  const url = await page.evaluate(() => window.sharedUrl);
  expect(new URL(url).pathname).toBe("/r/recommend1");

  await page.goto(url);
  await expect(page.getByRole("heading", { name: "Paris, Texas" })).toBeVisible();
  await expect(page.getByText(NOTE)).toBeVisible();
  await expect(page.getByText("Only for me.")).toHaveCount(0);
  await page.getByRole("combobox", { name: "Bowl" }).selectOption("Family");
  await page.getByRole("button", { name: "Add to Family" }).click();
  const added = page.getByRole("link", { name: "In Family" });
  await expect(added).toBeVisible();
  expect(backend.state.bowl_movies).toHaveLength(1);
  expect(backend.state.bowl_movies[0]).toMatchObject({
    bowl_id: "bowl-1", tmdb_id: PARIS.id, added_by: "user-smoke", note: `Scott: ${NOTE}`,
  });
  await added.click();
  await expect(page).toHaveURL(/\/bowl\/bowl-1$/);
  await expect(page.getByRole("button", { name: "Add a movie" })).toBeVisible();

  // Back without a reload, the earlier add does not stand in for a new one:
  // another bowl can still have it.
  await page.goBack();
  await page.getByRole("combobox", { name: "Bowl" }).selectOption("Friday Night");
  await page.getByRole("button", { name: "Add to Friday Night" }).click();
  await expect(page.getByRole("link", { name: "In Friday Night" })).toBeVisible();
  expect(backend.state.bowl_movies).toHaveLength(2);

  // Opened again, it is already there, and the page says so.
  await page.goto(url);
  await page.getByRole("combobox", { name: "Bowl" }).selectOption("Family");
  await page.getByRole("button", { name: "Add to Family" }).click();
  await expect(page.getByRole("alert")).toContainText("already in the bowl");
  expect(backend.state.bowl_movies).toHaveLength(2);
});

test("anyone can look; adding asks for an account, and someone new names a bowl first", async ({ page, backend }) => {
  seed(backend);
  backend.state.recommendations.push({ token: "recommend1", user_id: "user-smoke", tmdb_id: PARIS.id, note: NOTE });

  await page.goto("/r/recommend1");
  await expect(page.getByText(NOTE)).toBeVisible();
  const add = page.getByRole("button", { name: "Add to my bowl" });
  await expect(add).toBeInViewport();
  await add.click();
  await expect(page).toHaveURL(/\/login$/);

  await backend.authenticate(page);
  await page.goto("/r/recommend1");
  await page.getByRole("textbox", { name: "Bowl name" }).fill("Movie night");
  await page.getByRole("button", { name: "Create bowl" }).click();
  await page.getByRole("button", { name: "Add to Movie night" }).click();
  await expect(page.getByRole("link", { name: "In Movie night" })).toBeVisible();
  expect(backend.state.bowl_movies[0].note).toBe(`Scott: ${NOTE}`);

  await page.goto("/r/unknown");
  await expect(page.getByText("This link doesn’t go anywhere.").or(page.getByText("This link doesn't go anywhere."))).toBeVisible();
});
