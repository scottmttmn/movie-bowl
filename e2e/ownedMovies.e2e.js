import { expect, test } from "./support/fakeBackend";
import { showWatchedYear, watchedList } from "./support/watchHistory";
import { DEFAULT_DRAW_SETTINGS } from "../src/utils/drawSettings";

// "I have it": a movie no service of yours carries -- a disc, a copy you
// bought -- marked once on its sheet, then counted as one of your services.

const BOWL = "bowl-owned";

function seed(backend) {
  const { state } = backend;
  const profile = state.profiles[0];
  profile.streaming_services = ["Netflix"];
  profile.default_draw_settings = { ...DEFAULT_DRAW_SETTINGS, prioritizeStreaming: true, useStreamingRank: false };
  state.bowls.push({ id: BOWL, name: "Friday Night", owner_id: "user-smoke", draw_access_mode: "all_members", draw_method: "person_first", created_at: "2026-09-01T12:00:00.000Z" });
  state.bowl_members.push({ id: "member-owned", bowl_id: BOWL, user_id: "user-smoke", role: "Owner" });
  const slip = (id, tmdbId, title) => ({ id, bowl_id: BOWL, tmdb_id: tmdbId, title, added_by: "user-smoke", added_at: "2026-11-01T12:00:00.000Z", drawn_at: null });
  state.bowl_movies.push(slip("slip-paris", 655, "Paris, Texas"), slip("slip-goodbye", 1793, "The Long Goodbye"));
  state.tmdbProviders[655] = { results: { US: { flatrate: [{ provider_id: 8, provider_name: "Netflix" }] } } };
  state.tmdbProviders[1793] = { results: { US: { rent: [{ provider_id: 2, provider_name: "Apple TV Store" }] } } };
  state.user_watch_events.push({
    id: "watch-goodbye", user_id: "user-smoke", source_draw_event_id: null, source_kind: "manual", bowl_name: null,
    tmdb_id: 1793, title: "The Long Goodbye", release_date: "1973-03-07", personal_note: null,
    watched_on: "2026-11-20", created_at: "2026-11-20T22:00:00.000Z",
  });
}

test("marking a movie you have keeps it in a draw that favors your services", async ({ page, backend }) => {
  seed(backend);
  await backend.authenticate(page);
  await page.goto(`/bowl/${BOWL}`);

  // Only the Netflix movie is in the draw to begin with.
  await expect(page.getByRole("button", { name: /Drawing from 1 title\b/ })).toBeVisible();

  await page.getByRole("button", { name: /^My Movies/ }).click();
  await page.getByRole("button", { name: "Details for The Long Goodbye" }).click();
  const sheet = page.getByRole("dialog", { name: "The Long Goodbye" });
  const toggle = sheet.getByRole("button", { name: /I have it/ });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(sheet.getByText("✓ Your services")).toBeVisible();

  expect(backend.state.user_owned_movies).toEqual([{ user_id: "user-smoke", tmdb_id: 1793, place: null }]);
  expect(backend.state.profiles[0].streaming_services).toEqual(["Netflix", "I have it"]);

  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("button", { name: /Drawing from 2 titles\b/ })).toBeVisible();

  // The same mark shows on the movie in Watch History, and comes off there.
  await page.goto("/watch-list");
  await showWatchedYear(page, "2026-11-20");
  await watchedList(page).getByRole("button", { name: "The Long Goodbye" }).click();
  const history = page.getByRole("dialog", { name: "The Long Goodbye" });
  const watchedToggle = history.getByRole("button", { name: /I have it/ });
  await expect(watchedToggle).toHaveAttribute("aria-pressed", "true");
  await watchedToggle.click();
  await expect(watchedToggle).toHaveAttribute("aria-pressed", "false");
  expect(backend.state.user_owned_movies).toEqual([]);
});

test("a drawn movie you bought opens where you bought it", async ({ page, backend }) => {
  seed(backend);
  const { state } = backend;
  state.bowl_movies = state.bowl_movies.filter((slip) => slip.tmdb_id === 1793);
  state.providerLinks[1793] = [
    { service: "Apple TV", type: "buy", webUrl: "https://tv.apple.com/us/movie/the-long-goodbye/1", iosUrl: null, androidUrl: null },
  ];
  await backend.authenticate(page);
  await page.goto(`/bowl/${BOWL}`);

  await page.getByRole("button", { name: /^My Movies/ }).click();
  await page.getByRole("button", { name: "Details for The Long Goodbye" }).click();
  const sheet = page.getByRole("dialog", { name: "The Long Goodbye" });
  await sheet.getByRole("button", { name: /I have it/ }).click();
  const appleTv = sheet.getByRole("group", { name: "Where your copy is" }).getByRole("button", { name: "Apple TV" });
  await appleTv.click();
  await expect(appleTv).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => state.user_owned_movies).toEqual([{ user_id: "user-smoke", tmdb_id: 1793, place: "apple_tv" }]);
  await sheet.getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: /Draw movie from bowl\. Press and hold to draw\./ }).press("Enter");
  await page.getByRole("button", { name: "Reveal Movie" }).click();
  await expect(page.getByRole("link", { name: /Watch on Apple TV/ })).toHaveAttribute(
    "href", "https://tv.apple.com/us/movie/the-long-goodbye/1"
  );
});

test("the television opens your own copy too", async ({ page, backend }, testInfo) => {
  test.skip(testInfo.project.name.startsWith("mobile"), "A television is never a phone.");
  seed(backend);
  const { state } = backend;
  state.profiles[0].streaming_services.push("I have it");
  state.bowl_movies = state.bowl_movies.filter((slip) => slip.tmdb_id === 1793);
  // No link came back for it, so the store's own search has to do.
  state.user_owned_movies.push({ user_id: "user-smoke", tmdb_id: 1793, place: "prime_video" });
  await page.setViewportSize({ width: 1280, height: 720 });
  await backend.authenticate(page);
  await page.goto(`/tv/bowl/${BOWL}`);
  await page.getByRole("button", { name: /draw a movie/i }).click();
  await page.getByRole("button", { name: "Draw", exact: true }).click();
  await expect(page.getByRole("link", { name: "Watch on Prime Video" })).toHaveAttribute(
    "href", "https://www.amazon.com/s?k=The%20Long%20Goodbye&i=instant-video", { timeout: 15_000 }
  );
});
