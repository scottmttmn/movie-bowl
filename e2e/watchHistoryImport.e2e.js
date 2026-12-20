import { expect, test } from "./support/fakeBackend";
import { showCalendar, showWatchedMonth, watchedList } from "./support/watchHistory";

const DIARY = `Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date
2026-11-21,Past Lives,2023,https://boxd.it/a1,5,,,2026-11-20
2026-11-22,Aftersun,2022,https://boxd.it/a2,3,,,2026-11-21
`;

// Someone new brings their Letterboxd diary: the empty history offers it,
// the sheet shows what it found, it lands on the calendar, and one Undo
// takes all of it back out.
test("imports a Letterboxd diary into an empty Watch History and undoes it", async ({ page, backend }) => {
  backend.state.tmdbSearchResults = [
    { id: 666277, title: "Past Lives", release_date: "2023-06-02", poster_path: "/past-lives.jpg" },
    { id: 965150, title: "Aftersun", release_date: "2022-10-21", poster_path: "/aftersun.jpg" },
  ];
  await backend.authenticate(page);

  await page.goto("/watch-list");
  await page.getByRole("button", { name: "Bring your history from Letterboxd or IMDb" }).click();

  const sheet = page.getByRole("dialog", { name: "Import watch history" });
  await expect(sheet.getByRole("button", { name: "Choose a file" })).toBeInViewport();
  await sheet.getByLabel("Watch history file").setInputFiles({
    name: "diary.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(DIARY),
  });

  const add = sheet.getByRole("button", { name: "Add 2 to Watch History" });
  await expect(add).toBeInViewport();
  await expect(sheet.getByText("Letterboxd")).toBeVisible();
  await add.click();

  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "2 from Letterboxd" })).toBeVisible();
  // The diary opens on the year the import brought.
  await expect(watchedList(page).getByRole("heading", { name: "Past Lives" })).toBeVisible();
  await expect(watchedList(page).getByRole("heading", { name: "Aftersun" })).toBeVisible();
  await showCalendar(page);
  await showWatchedMonth(page, "2026-11-20");
  await expect(page.getByRole("button", { name: /November 20: Past Lives/ })).toBeVisible();

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("No watched movies yet")).toBeVisible();
  expect(backend.state.user_watch_events).toHaveLength(0);
});

// Share, Import and Export sit behind one ⋯ with words, not four lookalike icons.
test("opens import from the ⋯ menu beside +", async ({ page, backend }) => {
  backend.state.user_watch_events.push({
    id: "watch-heat",
    user_id: "user-smoke",
    source_kind: "manual",
    bowl_name: null,
    tmdb_id: 949,
    title: "Heat",
    release_date: "1995-12-15",
    note: null,
    personal_note: null,
    watched_on: "2026-11-08",
    created_at: "2026-11-08T22:00:00.000Z",
  });
  await backend.authenticate(page);

  await page.goto("/watch-list");
  await page.getByRole("button", { name: "More: share, import, export", exact: true }).click();
  const menu = page.getByRole("menu", { name: "Watch history" });
  await expect(menu.getByRole("menuitem")).toHaveText([/Share/, /Import/, /Export/]);
  await expect(menu).toBeInViewport();

  await menu.getByRole("menuitem", { name: "Import watch history" }).click();
  await expect(page.getByRole("dialog", { name: "Import watch history" })).toBeVisible();
});
