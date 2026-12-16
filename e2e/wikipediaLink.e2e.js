import { expect, test } from "./support/fakeBackend";
import { showWatchedMonth, watchedList } from "./support/watchHistory";

// After watching, the movie's Wikipedia article is one tap from the sheet,
// wherever the watched movie is opened: Watch History or a bowl's Watched.

const ARTICLE = "https://en.wikipedia.org/wiki/Paris,_Texas_(film)";

function seedWatchedParis(backend) {
  const drawnAt = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
  const { state } = backend;
  state.bowls.push({
    id: "bowl-wiki",
    name: "Friday Night",
    owner_id: "user-smoke",
    draw_access_mode: "all_members",
    draw_method: "person_first",
    created_at: "2026-09-01T12:00:00.000Z",
  });
  state.bowl_members.push({ id: "member-scott", bowl_id: "bowl-wiki", user_id: "user-smoke", role: "Owner" });
  state.bowl_movies.push(
    {
      id: "movie-paris",
      bowl_id: "bowl-wiki",
      tmdb_id: 655,
      title: "Paris, Texas",
      added_by: "user-smoke",
      added_at: drawnAt,
      drawn_at: drawnAt,
      drawn_by: "user-smoke",
    },
  );
  state.bowl_draw_events.push({
    id: "draw-paris",
    bowl_id: "bowl-wiki",
    source_bowl_movie_id: "movie-paris",
    tmdb_id: 655,
    title: "Paris, Texas",
    added_by: "user-smoke",
    drawn_at: drawnAt,
    returned_at: null,
  });
  state.user_watch_events.push(
    {
      id: "watch-paris",
      user_id: "user-smoke",
      source_draw_event_id: "draw-paris",
      source_kind: "bowl_draw",
      bowl_name: "Friday Night",
      tmdb_id: 655,
      title: "Paris, Texas",
      release_date: "1984-05-19",
      personal_note: null,
      watched_on: drawnAt.slice(0, 10),
      created_at: drawnAt,
    },
    {
      id: "watch-wish",
      user_id: "user-smoke",
      source_draw_event_id: null,
      source_kind: "manual",
      bowl_name: null,
      tmdb_id: -7,
      title: "Something with Adam Sandler",
      personal_note: null,
      watched_on: drawnAt.slice(0, 10),
      created_at: drawnAt,
    },
  );
  state.tmdbWikidataIds["655"] = "Q160946";
  state.wikipediaArticles.Q160946 = ARTICLE;
}

test("a watched movie's sheet links its Wikipedia article on Watch History and in the bowl", async ({ page, backend }) => {
  seedWatchedParis(backend);
  await backend.authenticate(page);

  await page.goto("/watch-list");
  await showWatchedMonth(page, backend.state.user_watch_events[0].watched_on);
  await watchedList(page).getByRole("button", { name: "Paris, Texas" }).click();
  const historySheet = page.getByRole("dialog", { name: "Paris, Texas" });
  await expect(historySheet.getByRole("link", { name: /Wikipedia/ })).toHaveAttribute("href", ARTICLE);
  await historySheet.getByRole("button", { name: "Close" }).click();

  // A hand-added title is often a wish rather than a film: nothing to read.
  await watchedList(page).getByRole("button", { name: "Something with Adam Sandler" }).click();
  const wishSheet = page.getByRole("dialog", { name: "Something with Adam Sandler" });
  await expect(wishSheet).toBeVisible();
  await expect(wishSheet.getByRole("link", { name: /Wikipedia/ })).toHaveCount(0);
  await wishSheet.getByRole("button", { name: "Close" }).click();

  await page.goto("/bowl/bowl-wiki");
  await page.getByRole("button", { name: /^Watched \d+ watched/ }).click();
  await page.locator("#watched").getByRole("button", { name: /Paris, Texas/ }).click();
  const bowlSheet = page.getByRole("dialog", { name: "Paris, Texas" });
  await expect(bowlSheet.getByRole("link", { name: /Wikipedia/ })).toHaveAttribute("href", ARTICLE);
});
