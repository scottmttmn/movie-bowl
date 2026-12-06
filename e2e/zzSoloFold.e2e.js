import { test } from "./support/fakeBackend";

const PALETTE = [["#7c5cf0","#2b1d63"],["#c2410c","#4a1604"],["#0e7490","#062f3a"],["#be123c","#4c0519"],["#4d7c0f","#1a2e05"],["#a16207","#3f2604"],["#1d4ed8","#0b1d55"],["#9d174d","#3b0920"],["#0f766e","#042f2b"],["#6d28d9","#2e1065"],["#b45309","#451a03"],["#334155","#0f172a"]];
const MINE = ["Gran Torino", "Paddington 2", "Arrival", "Heat", "Unforgiven"];
const JORDAN = ["Moonstruck", "Local Hero", "Big Night", "Amélie"];
const CASEY = ["Alien", "The Thing", "Hereditary", "It Follows", "Halloween", "Midsommar"];
const DATE_NIGHT = ["Before Sunrise", "Roman Holiday", "Arrival"];
const HORROR = ["The Shining", "Get Out"];
const WATCHED = ["Knives Out", "Paris, Texas"];
const ALL = [];
const SEEDED = "2026-09-01T12:00:00.000Z";
const OUT = "/tmp/solo-fold";

function seed(backend) {
  const s = backend.state;
  const me = s.currentUser?.id || "user-smoke";
  s.profiles.forEach((p) => { if (p.id === me) p.display_name = "Scott"; });
  s.bowls.push(
    { id: "b1", name: "Friday Night", owner_id: me, draw_access_mode: "all_members", draw_method: "person_first", created_at: SEEDED },
    { id: "b2", name: "Date Night", owner_id: me, draw_access_mode: "all_members", draw_method: "person_first", created_at: SEEDED },
    { id: "b3", name: "Horror Club", owner_id: "casey", draw_access_mode: "all_members", draw_method: "person_first", created_at: SEEDED },
  );
  s.bowl_members.push(
    { id: "m1", bowl_id: "b1", user_id: me, role: "Owner" }, { id: "m2", bowl_id: "b1", user_id: "jordan", role: "Member" }, { id: "m3", bowl_id: "b1", user_id: "casey", role: "Member" },
    { id: "m4", bowl_id: "b2", user_id: me, role: "Owner" }, { id: "m5", bowl_id: "b2", user_id: "jordan", role: "Member" },
    { id: "m6", bowl_id: "b3", user_id: "casey", role: "Owner" }, { id: "m7", bowl_id: "b3", user_id: me, role: "Member" },
  );
  s.profiles.push({ id: "jordan", email: "jordan@example.com", display_name: "Jordan", streaming_services: [] }, { id: "casey", email: "casey@example.com", display_name: "Casey", streaming_services: [] });
  s.defaults = { [me]: "b1" };
  const name = (by) => (by === me ? "Scott" : by === "jordan" ? "Jordan" : "Casey");
  const tmdbFor = new Map();
  const row = (bowl, title, by) => {
    if (!tmdbFor.has(title)) { tmdbFor.set(title, ALL.length); ALL.push(title); }
    const k = tmdbFor.get(title);
    return { id: `mv${s.bowl_movies.length}-${k}`, bowl_id: bowl, title, tmdb_id: 5000 + k, poster_path: `/p${k}.jpg`, release_date: "2010-01-01", runtime: 110, genres: ["Drama"], added_by: by, added_at: SEEDED, drawn_at: null, profiles: { display_name: name(by) } };
  };
  const push = (...rows) => rows.forEach((r) => s.bowl_movies.push(r));
  MINE.forEach((t) => push(row("b1", t, me)));
  JORDAN.forEach((t) => push(row("b1", t, "jordan")));
  CASEY.forEach((t) => push(row("b1", t, "casey")));
  DATE_NIGHT.forEach((t) => push(row("b2", t, me)));
  HORROR.forEach((t) => push(row("b3", t, me)));
  WATCHED.forEach((t, k) => {
    const r = { ...row("b1", t, k ? "jordan" : me), drawn_at: `2026-11-0${8 - k * 3}T02:00:00.000Z`, drawn_by: me };
    s.bowl_movies.push(r);
    s.bowl_draw_events.push({ ...r, id: `draw${k}`, source_bowl_movie_id: r.id, returned_at: null, removed_at: null });
  });
}

async function posters(page) {
  await page.route("https://image.tmdb.org/**", async (route) => {
    const m = route.request().url().match(/\/p(\d+)\.jpg$/);
    const n = m ? Number(m[1]) : 0;
    const [a, b] = PALETTE[n % PALETTE.length];
    const words = (ALL[n] || "").split(" ").map((w, k) => `<text x="171" y="${220 + k * 46}" text-anchor="middle" font-family="Georgia, serif" font-size="40" fill="#fff">${w}</text>`).join("");
    await route.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 342 513"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="342" height="513" fill="url(#g)"/>${words}</svg>` });
  });
}

test("solo folded into who's here", async ({ page, backend }, testInfo) => {
  test.setTimeout(120_000);
  seed(backend);
  await backend.authenticate(page);
  await posters(page);
  const tag = testInfo.project.name.startsWith("mobile") ? "phone" : "desktop";
  const shot = (name) => page.screenshot({ path: `${OUT}/${tag}-${name}.png` });
  await page.addInitScript(() => { let a = 12; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; });
  await page.goto("/bowl/b1");
  await page.waitForTimeout(2500);
  await shot("1-bowl");
  await page.getByRole("button", { name: /Draw movie from bowl/ }).click();
  await page.waitForTimeout(600);
  await shot("2-whos-here");
  await page.locator('li[aria-label^="Casey"] button').click();
  await page.locator('li[aria-label^="Jordan"] button').click();
  await page.waitForTimeout(600);
  await shot("3-just-me-this-bowl");
  await page.getByRole("radio", { name: /All my bowls/ }).click();
  await page.waitForTimeout(400);
  await shot("4-just-me-all-bowls");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.getByRole("dialog").getByRole("button", { name: /Draw for myself/ }).click();
  await page.waitForTimeout(1200);
  await shot("5-reveal-crowd");
  await page.waitForTimeout(6000);
  await shot("6-picked");
  if (tag === "phone") return;
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Navigation menu" }).click().catch(() => {});
  await page.waitForTimeout(500);
  await shot("7-menu");
});

test("tv solo folded", async ({ page, backend }, testInfo) => {
  test.skip(testInfo.project.name.startsWith("mobile"));
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1920, height: 1080 });
  seed(backend);
  await backend.authenticate(page);
  await posters(page);
  await page.goto("/tv");
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/tv-1-picker.png` });
  await page.goto("/tv/bowl/b1");
  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: /Draw a movie/i }).press("Enter");
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/tv-2-whos-here.png` });
  const panel = page.getByRole("dialog", { name: "Who's here?" });
  await panel.getByRole("button", { name: "Casey is here" }).click();
  await panel.getByRole("button", { name: "Jordan is here" }).click();
  await page.waitForTimeout(500);
  await panel.getByRole("button", { name: /Draw for myself/ }).focus();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/tv-3-just-me.png` });
  await panel.getByRole("radio", { name: /All my bowls/ }).click();
  await panel.getByRole("radio", { name: /All my bowls/ }).focus();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/tv-4-all-bowls.png` });
});
