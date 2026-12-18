import { expect, test } from "./support/fakeBackend";

// The bowl asks "How was it?" about its newest draw, once the two hours a pick
// can be put back have passed, for up to three days -- and only of someone the
// draw is in the history of, who has not rated it yet.

const HOUR = 60 * 60 * 1000;

function seedDraw(backend, { drawnAgoMs = 20 * HOUR, scottInDraw = true, scottRating = null } = {}) {
  const drawnAt = new Date(Date.now() - drawnAgoMs).toISOString();
  const { state } = backend;
  state.profiles[0].display_name = "Scott";
  state.profiles.push({ id: "user-robin", email: "robin@example.com", display_name: "Robin", streaming_services: [] });
  state.bowls.push({
    id: "bowl-how",
    name: "Friday Night",
    owner_id: "user-smoke",
    draw_access_mode: "all_members",
    draw_method: "person_first",
    created_at: "2026-09-01T12:00:00.000Z",
  });
  state.bowl_members.push(
    { id: "member-scott", bowl_id: "bowl-how", user_id: "user-smoke", role: "Owner" },
    { id: "member-robin", bowl_id: "bowl-how", user_id: "user-robin", role: "Member" },
  );
  state.bowl_movies.push({
    id: "movie-paris",
    bowl_id: "bowl-how",
    tmdb_id: 655,
    title: "Paris, Texas",
    added_by: "user-robin",
    added_at: drawnAt,
    drawn_at: drawnAt,
    drawn_by: "user-smoke",
  });
  state.bowl_draw_events.push({
    id: "draw-paris",
    bowl_id: "bowl-how",
    source_bowl_movie_id: "movie-paris",
    tmdb_id: 655,
    title: "Paris, Texas",
    added_by: "user-robin",
    drawn_at: drawnAt,
    returned_at: null,
  });
  (scottInDraw ? ["user-smoke", "user-robin"] : ["user-robin"]).forEach((userId) => {
    state.user_watch_events.push({
      id: `watch-paris-${userId}`,
      user_id: userId,
      source_draw_event_id: "draw-paris",
      source_kind: "bowl_draw",
      bowl_name: "Friday Night",
      tmdb_id: 655,
      title: "Paris, Texas",
      release_date: "1984-05-19",
      personal_note: null,
      watched_on: drawnAt.slice(0, 10),
      created_at: drawnAt,
    });
  });
  state.user_movie_ratings.push({ user_id: "user-robin", tmdb_id: 655, watch_event_id: null, rating: 2 });
  if (scottRating != null) {
    state.user_movie_ratings.push({ user_id: "user-smoke", tmdb_id: 655, watch_event_id: null, rating: scottRating });
  }
}

const card = (page) => page.getByRole("region", { name: "How was Paris, Texas?" });

test("the morning after, the bowl asks how it was and turns Robin's thumb over", async ({ page, backend }) => {
  seedDraw(backend);
  await backend.authenticate(page);
  await page.goto("/bowl/bowl-how");

  await expect(card(page)).toBeVisible();
  await expect(card(page).getByRole("img", { name: "1 in this bowl rated it. Rate to see." })).toBeVisible();

  await card(page).getByRole("button", { name: "Love", exact: true }).click();
  await expect(card(page).getByRole("button", { name: "Love", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(card(page).getByTitle("Robin")).toBeVisible();
  expect(backend.state.user_movie_ratings).toContainEqual(
    expect.objectContaining({ user_id: "user-smoke", tmdb_id: 655, rating: 2 }),
  );

  // Rated: the next visit does not ask again.
  await page.reload();
  await expect(page.getByRole("button", { name: /^Draw/ }).first()).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});

test("Not now closes it for good on this device", async ({ page, backend }) => {
  seedDraw(backend);
  await backend.authenticate(page);
  await page.goto("/bowl/bowl-how");

  await card(page).getByRole("button", { name: "Not now" }).click();
  await expect(card(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: /^Draw/ }).first()).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  expect(backend.state.user_movie_ratings.filter((row) => row.user_id === "user-smoke")).toHaveLength(0);
});

for (const [name, options] of [
  ["while the pick can still be put back", { drawnAgoMs: HOUR }],
  ["three days on", { drawnAgoMs: 80 * HOUR }],
  ["of someone who was away for the draw", { scottInDraw: false }],
  ["once it is rated", { scottRating: 1 }],
]) {
  test(`it does not ask ${name}`, async ({ page, backend }) => {
    seedDraw(backend, options);
    await backend.authenticate(page);
    await page.goto("/bowl/bowl-how");
    await expect(page.getByRole("button", { name: /^Watched \d+ watched/ })).toBeVisible();
    // Give the entry and ratings reads time to land before asserting absence.
    await page.waitForTimeout(800);
    await expect(card(page)).toHaveCount(0);
  });
}

test("a thumb tapped before leaving for another bowl is not asked again on the way back", async ({ page, backend }) => {
  seedDraw(backend);
  backend.state.bowls.push({
    id: "bowl-other",
    name: "Sunday Matinee",
    owner_id: "user-smoke",
    draw_access_mode: "all_members",
    draw_method: "person_first",
    created_at: "2026-09-02T12:00:00.000Z",
  });
  backend.state.bowl_members.push({ id: "member-scott-2", bowl_id: "bowl-other", user_id: "user-smoke", role: "Owner" });
  await backend.authenticate(page);
  await page.goto("/bowl/bowl-how");

  await card(page).getByRole("button", { name: "Like", exact: true }).click();
  await expect(card(page).getByTitle("Robin")).toBeVisible();

  // In-app navigation keeps the bowl screen mounted, which is the case to cover.
  const navigate = (path) => page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
  await navigate("/bowl/bowl-other");
  await expect(page.getByRole("heading", { name: /Sunday Matinee/ }).first()).toBeVisible();
  await navigate("/bowl/bowl-how");
  await expect(page.getByRole("heading", { name: /Friday Night/ }).first()).toBeVisible();
  await page.waitForTimeout(800);
  await expect(card(page)).toHaveCount(0);
});

test("all four thumbs fit on the narrowest phone", async ({ page, backend }) => {
  seedDraw(backend);
  await page.setViewportSize({ width: 320, height: 640 });
  await backend.authenticate(page);
  await page.goto("/bowl/bowl-how");

  const love = card(page).getByRole("button", { name: "Love", exact: true });
  await love.scrollIntoViewIfNeeded();
  const box = await love.boundingBox();
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  const panel = await card(page).boundingBox();
  expect(box.x + box.width).toBeLessThanOrEqual(panel.x + panel.width);
});

// Once you and the others have rated, your corner thumb on the Watched poster
// says what the room made of it, and the poster carries no other mark.
for (const [scottRating, name] of [
  [1, "You rated it: Like. Everyone liked it"],
  [-1, "You rated it: Dislike. The bowl was split"],
]) {
  test(`the Watched poster's thumb reads "${name}"`, async ({ page, backend }) => {
    seedDraw(backend, { drawnAgoMs: 120 * HOUR, scottRating });
    await backend.authenticate(page);
    await page.goto("/bowl/bowl-how");

    const watched = page.locator("#watched");
    const toggle = watched.locator("button[aria-expanded]").first();
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();

    const poster = watched.locator(".watched-movie-card").filter({ hasText: "Paris, Texas" });
    await expect(poster.getByRole("img", { name })).toBeVisible();
    await expect(poster.getByRole("img", { name: /Added by/ })).toHaveCount(0);
  });
}
