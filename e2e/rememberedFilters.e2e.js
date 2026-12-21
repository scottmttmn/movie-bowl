import { expect, test } from "./support/fakeBackend";
import { DEFAULT_DRAW_SETTINGS } from "../src/utils/drawSettings";

test("filters survive reload and settings edits, and reset leaves playback intact", async ({ page, backend }) => {
  await backend.authenticate(page);
  const profile = backend.state.profiles[0];
  profile.streaming_services = ["Netflix", "Hulu"];
  profile.default_draw_settings = {
    ...DEFAULT_DRAW_SETTINGS, enablePreferredWebLaunch: true,
    prerollCaptionsEnabled: true, theaterModeEnabled: true, theaterTrailerCount: 2,
  };
  backend.state.bowls.push({ id: "filter-bowl", name: "Filter Night", owner_id: "user-smoke", draw_method: "person_first", draw_access_mode: "all_members" });
  backend.state.bowl_members.push({ id: "filter-member", bowl_id: "filter-bowl", user_id: "user-smoke", role: "Owner" });
  backend.state.bowl_movies.push(...[95, 120, 180].map((runtime, index) => ({
    id: `filter-movie-${index}`, bowl_id: "filter-bowl", added_by: "user-smoke",
    title: `Movie ${index + 1}`, tmdb_id: -(index + 1), drawn_at: null,
    runtime, genres: index === 2 ? ["Action"] : ["Comedy"],
  })));
  await page.goto("/bowl/filter-bowl");
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  const filters = page.getByRole("dialog", { name: "Narrow the draw" });
  await expect(filters.getByRole("button", { name: "Reset" })).toBeEnabled();
  expect(backend.requests.filter((request) => request.method === "PATCH")).toHaveLength(0);
  await expect(filters.getByRole("button", { name: "Done" })).toBeInViewport();
  await filters.getByRole("button", { name: /^Length\b/ }).click();
  await filters.getByRole("slider", { name: "Longest length" }).fill("120");
  await expect(filters.getByText("2 of 3 titles eligible", { exact: true })).toBeVisible();
  await filters.getByRole("button", { name: /^Genre\b/ }).click();
  await filters.getByRole("radio", { name: /Only/ }).click();
  await filters.getByRole("button", { name: "Comedy", exact: true }).click();
  await filters.locator('label[for="prioritize-streaming-draw"]').click();
  await filters.locator('label[for="use-streaming-rank-draw"]').click();
  await expect(filters.getByRole("status").filter({ hasText: "All changes saved" })).toBeVisible();
  await expect(filters.getByRole("button", { name: "Reset" })).toBeInViewport();
  await expect(filters.getByRole("button", { name: "Done" })).toBeInViewport();
  expect(profile.default_draw_settings).toMatchObject({
    runtimeMaxMinutes: 120, selectedGenres: ["Comedy"], prioritizeStreaming: true,
    useStreamingRank: false, prerollCaptionsEnabled: true, theaterModeEnabled: true,
  });
  // The fixture is a profile written before the preview count moved onto the
  // ticket and the watch button lost its switch. Nothing reads either any more,
  // and the first save is what finally takes them off the row.
  expect(profile.default_draw_settings).not.toHaveProperty("theaterTrailerCount");
  expect(profile.default_draw_settings).not.toHaveProperty("enablePreferredWebLaunch");

  await page.reload();
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await filters.getByRole("button", { name: /^Length\b/ }).click();
  await expect(filters.getByRole("slider", { name: "Longest length" })).toHaveValue("120");
  await expect(filters.getByRole("checkbox", { name: "Top service first", exact: true })).not.toBeChecked();
  await filters.getByRole("button", { name: "Change your streaming services" }).click();
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Draw filter defaults" })).toHaveCount(0);
  // Named rather than counted: a bare count went stale the moment a section was
  // added, and the point of the assertion is which sections live here -- the
  // dashboard owns the draw filters, so none of these may be one.
  await expect(page.getByRole("navigation", { name: "Settings sections" }).getByRole("link"))
    .toHaveText([/^Profile/, /^Streaming/, /^Draw for myself/, /^Previews/, /^Account/]);
  await page.locator('label[for="preroll-captions-enabled"]').first().click();
  await expect(page.getByRole("status").filter({ hasText: "All changes saved" })).toBeVisible();
  expect(profile.default_draw_settings).toMatchObject({
    runtimeMaxMinutes: 120, selectedGenres: ["Comedy"], prioritizeStreaming: true,
    useStreamingRank: false, prerollCaptionsEnabled: false, theaterModeEnabled: true,
  });

  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await expect(filters.getByText("2 of 3 titles eligible", { exact: true })).toBeVisible();
  await filters.getByRole("button", { name: "Reset" }).click();
  await expect(filters.getByRole("status").filter({ hasText: "All changes saved" })).toBeVisible();
  expect(profile.default_draw_settings).toEqual({
    ...DEFAULT_DRAW_SETTINGS, theaterModeEnabled: true,
  });
  await page.keyboard.press("Escape");
  await expect(filters).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Filters", exact: true })).toBeFocused();
  await page.reload();
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await expect(filters.getByRole("checkbox", { name: "Favor my services", exact: true })).not.toBeChecked();
  await filters.getByRole("button", { name: /^Length\b/ }).click();
  await expect(filters.getByRole("slider", { name: "Longest length" })).toHaveValue("180");
});
