import { expect, test } from "./support/fakeBackend";

// A phone's keyboard takes the lower part of the screen the moment a field is
// focused. Shortening the viewport is what Android does with it here
// (index.html's interactive-widget), so that is how these open one.

const ME = "user-smoke";
const KEYBOARD_PX = 300;
const TITLES = ["Heat", "Alien", "Jaws", "Fargo", "Clue", "Speed"].flatMap((title) => [title, `${title} II`, `${title} III`, `${title} IV`, `${title} V`]);

function seed({ state }) {
  state.bowls.push({
    id: "full", name: "Friday Night", owner_id: ME, draw_access_mode: "all_members", draw_method: "person_first", created_at: "2026-09-01T12:00:00.000Z",
  });
  state.bowl_members.push({ id: "m1", bowl_id: "full", user_id: ME, role: "Owner" });
  TITLES.forEach((title, index) => {
    const at = new Date(Date.now() - (index + 3) * 24 * 60 * 60 * 1000).toISOString();
    state.bowl_movies.push({ id: `movie-${index}`, bowl_id: "full", tmdb_id: 900 + index, title, added_by: ME, added_at: at, drawn_at: null });
    state.bowl_draw_events.push({
      id: `draw-${index}`, bowl_id: "full", source_bowl_movie_id: `gone-${index}`, tmdb_id: 800 + index, title: `Drawn ${title}`,
      added_by: ME, drawn_by: ME, drawn_at: at, returned_at: null,
    });
    state.user_watch_events.push({
      id: `watch-${index}`, user_id: ME, source_draw_event_id: `draw-${index}`, source_kind: "bowl_draw", bowl_name: "Friday Night",
      tmdb_id: 800 + index, title: `Drawn ${title}`, watched_on: at.slice(0, 10), created_at: at,
    });
  });
  state.tmdbSearchResults = [1, 2, 3, 4, 5, 6].map((n) => ({ id: 940 + n, title: `Heat ${n}`, release_date: "1995-12-15" }));
}

async function openKeyboard(page) {
  const { width, height } = page.viewportSize();
  await page.setViewportSize({ width, height: height - KEYBOARD_PX });
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue("--visible-height"))).toBe(`${height - KEYBOARD_PX}px`);
}

const button = (page, name) => page.getByRole("button", { name }).first();
const topOf = async (locator) => Math.round((await locator.boundingBox()).y);

const FIELDS = [
  {
    name: "logging a watched movie", url: "/watch-list", type: "heat",
    open: async (page) => { await button(page, /^Log/).click(); return page.getByPlaceholder(/actor/); },
    after: (page) => button(page, /Heat 1/),
  },
  {
    name: "adding to a bowl", url: "/bowl/full", type: "heat",
    open: async (page) => { await button(page, "Add a movie").click(); return page.getByPlaceholder(/actor/); },
    after: (page) => button(page, /Heat 1/),
  },
  {
    name: "naming a new bowl", url: "/bowls", type: "Late Shift",
    open: async (page) => { await button(page, /create|new bowl/i).click(); return page.locator("#new-bowl-name"); },
  },
  {
    name: "searching My Movies", url: "/bowl/full", type: "alien",
    open: async (page) => { await button(page, /^My Movies/).click(); await button(page, "Search my movies").click(); return page.getByRole("searchbox"); },
  },
  {
    name: "searching Watched", url: "/bowl/full", type: "alien",
    open: async (page) => { await button(page, /^Watched/).click(); await button(page, "Search watched movies").click(); return page.getByRole("searchbox"); },
  },
];

test.beforeEach(async ({ page, backend, isMobile }) => {
  test.skip(!isMobile, "only a phone has an on-screen keyboard");
  seed(backend);
  await backend.authenticate(page);
});

for (const { name, url, type, open, after } of FIELDS) {
  test(`the field stays put under the keyboard while ${name}`, async ({ page }) => {
    await page.goto(url);
    const field = await open(page);
    await expect(field).toBeFocused();
    const before = await topOf(field);
    // In the top half of what the keyboard leaves, with room for results below.
    expect(before).toBeLessThan((page.viewportSize().height - KEYBOARD_PX) / 2);

    await openKeyboard(page);
    expect(await topOf(field)).toBe(before);
    await field.fill(type);
    if (after) await expect(after(page)).toBeVisible();
    expect(await topOf(field)).toBe(before);
  });
}

test("a comment being written stays in sight above the keyboard", async ({ page }) => {
  await page.goto("/watch-list");
  await button(page, /Drawn Heat/).click();
  await button(page, /comment/i).click();
  const field = page.locator("textarea");
  await expect(field).toBeFocused();
  await openKeyboard(page);
  await expect(field).toBeInViewport({ ratio: 0.95 });
});

test("only Android is told to shorten the page for its keyboard", async ({ page }) => {
  await page.goto("/bowls");
  const isAndroid = /Android/.test(await page.evaluate(() => navigator.userAgent));
  const viewport = page.locator('meta[name="viewport"]');
  if (isAndroid) await expect(viewport).toHaveAttribute("content", /interactive-widget=resizes-content/);
  // Safari does not know the key, and logs an error on every page that has it.
  else await expect(viewport).not.toHaveAttribute("content", /interactive-widget/);
});

const SEARCHES = [
  { name: "adding to a bowl", url: "/bowl/full", open: (page) => button(page, "Add a movie").click(), close: "Close add movie" },
  { name: "logging a watched movie", url: "/watch-list", open: (page) => button(page, /^Log/).click(), close: "Close" },
  { name: "searching My Movies", url: "/bowl/full", section: /^My Movies/, open: (page) => button(page, "Search my movies").click(), close: "Close search" },
  { name: "searching Watched", url: "/bowl/full", section: /^Watched/, open: (page) => button(page, "Search watched movies").click(), close: "Close search" },
  { name: "searching Watch History", url: "/watch-list", open: (page) => button(page, "Search watch history").click(), close: "Close search" },
];

for (const { name, url, section, open, close } of SEARCHES) {
  test(`the page stays put on leaving ${name}`, async ({ page }) => {
    await page.goto(url);
    if (section) await button(page, section).click();
    await open(page);
    await page.waitForTimeout(300);
    const full = page.viewportSize();
    // Tall enough to cover the button that opened the sheet.
    await page.setViewportSize({ width: full.width, height: full.height - 380 });
    await page.waitForTimeout(200);
    // An open sheet pins the page, holding where it was in the body's offset.
    const pageTop = () => page.evaluate(() => Math.round(document.body.style.position === "fixed" ? Math.abs(parseFloat(document.body.style.top)) : window.scrollY));
    const before = await pageTop();
    await page.getByRole("button", { name: close, exact: true }).click();
    await page.waitForTimeout(200);
    expect(await pageTop()).toBe(before);
    // The keyboard goes away a moment after the search does.
    await page.setViewportSize(full);
    await page.waitForTimeout(200);
    expect(await pageTop()).toBe(before);
    // Room made at the foot of the page for a search is gone once scrolled off.
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.locator("html")).not.toHaveAttribute("data-search-room");
  });
}
