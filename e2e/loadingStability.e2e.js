import { expect, test } from "./support/fakeBackend";

// Nothing a page has already shown may move because something else arrived.
// Every read is slowed by a different amount, so each one lands on its own, and
// where a section starts is sampled on every frame from its first paint.

const HOUR = 60 * 60 * 1000;
const ME = "user-smoke";

function seed({ state }) {
  const drawnAt = new Date(Date.now() - 20 * HOUR).toISOString();
  state.profiles[0].display_name = "Scott";
  state.profiles.push({ id: "user-robin", email: "robin@example.com", display_name: "Robin", streaming_services: [] });
  const bowl = (id, name, owner) => ({
    id, name, owner_id: owner, draw_access_mode: "all_members", draw_method: "person_first", created_at: "2026-09-01T12:00:00.000Z",
  });
  state.bowls.push(bowl("full", "Friday Night", ME), bowl("empty", "Late Shift", ME), bowl("invited", "Horror Club", "user-robin"));
  state.bowl_members.push(
    { id: "m1", bowl_id: "full", user_id: ME, role: "Owner" },
    { id: "m2", bowl_id: "full", user_id: "user-robin", role: "Member" },
    { id: "m3", bowl_id: "empty", user_id: ME, role: "Owner" },
    { id: "m4", bowl_id: "invited", user_id: "user-robin", role: "Owner" },
  );
  state.bowl_movies.push({ id: "undrawn", bowl_id: "full", tmdb_id: 949, title: "Heat", added_by: ME, added_at: drawnAt, drawn_at: null });
  state.bowl_draw_events.push({
    id: "draw", bowl_id: "full", source_bowl_movie_id: "gone", tmdb_id: 655, title: "Paris, Texas",
    added_by: "user-robin", drawn_by: ME, drawn_at: drawnAt, returned_at: null,
  });
  state.user_watch_events.push({
    id: "watch", user_id: ME, source_draw_event_id: "draw", source_kind: "bowl_draw", bowl_name: "Friday Night",
    tmdb_id: 655, title: "Paris, Texas", watched_on: drawnAt.slice(0, 10), created_at: drawnAt,
  });
  state.bowl_invites.push({
    id: "invite", bowl_id: "invited", invited_email: "smoke@example.com", invited_by: "user-robin", token: "tok", accepted_at: null, created_at: drawnAt,
  });
}

async function slowReads(page) {
  let read = 0;
  await page.route((url) => url.pathname.startsWith("/rest/v1/"), async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 100 + (read++ % 6) * 90));
    await route.fallback();
  });
}

function sampleTops(page, selector) {
  return page.addInitScript((target) => {
    window.__tops = [];
    const sample = () => {
      const element = document.querySelector(target);
      if (element) {
        const top = Math.round(element.getBoundingClientRect().top);
        if (window.__tops.at(-1) !== top) window.__tops.push(top);
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  }, selector);
}

const PAGES = [
  { name: "a bowl with a draw to rate", url: "/bowl/full", section: "#my-movies", settled: (page) => page.getByRole("region", { name: "How was Paris, Texas?" }) },
  { name: "an empty bowl", url: "/bowl/empty", section: "#my-movies", settled: (page) => page.getByRole("button", { name: "Nothing is eligible to draw. Open draw filters." }) },
  { name: "My Bowls with an invitation", url: "/bowls", section: ".bowl-card", settled: (page) => page.getByRole("link", { name: "1 invitation" }) },
  { name: "Invitations", url: "/invites", section: "#invite-people", settled: (page) => page.getByRole("heading", { name: "Horror Club" }) },
];

for (const { name, url, section, settled } of PAGES) {
  test(`nothing moves while ${name} loads`, async ({ page, backend }) => {
    seed(backend);
    await backend.authenticate(page);
    await page.goto(url);
    await expect(settled(page)).toBeVisible();

    await slowReads(page);
    await sampleTops(page, section);
    await page.reload();
    await expect(settled(page)).toBeVisible();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.__tops)).toHaveLength(1);
  });
}

test("the search box stays put while its results come in", async ({ page, backend }) => {
  seed(backend);
  await backend.authenticate(page);
  backend.state.tmdbSearchResults = [1, 2, 3, 4, 5, 6].map((n) => ({ id: 940 + n, title: `Heat ${n}`, release_date: "1995-12-15" }));
  await page.goto("/bowl/full");
  await page.getByRole("button", { name: "Add a movie" }).click();
  const box = page.getByPlaceholder(/actor/);
  await expect(box).toBeVisible();
  const before = (await box.boundingBox()).y;
  await box.fill("heat");
  await expect(page.getByRole("button", { name: /^Details for/ }).first()).toBeVisible();
  expect((await box.boundingBox()).y).toBe(before);
});
