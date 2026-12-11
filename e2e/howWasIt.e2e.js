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
