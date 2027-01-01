import { expect, test } from "./support/fakeBackend";

// Joining on the couch has two phones in it: the owner's, showing the code,
// and the one that scanned it.
function seedBowl(s) {
  s.bowls.push({ id: "room", name: "Friday Night", owner_id: "user-smoke", draw_access_mode: "all_members", draw_method: "person_first" });
  s.bowl_members.push({ id: "room-me", bowl_id: "room", user_id: "user-smoke", role: "Owner" });
  s.profiles.push({ id: "sam", email: "sam@example.com", display_name: "Sam", streaming_services: [] });
}

test("the owner shows a code, and whoever joins appears in the list", async ({ page, backend }) => {
  const s = backend.state;
  seedBowl(s);
  await backend.authenticate(page);
  await page.goto("/bowl/room");
  await page.getByRole("button", { name: "1 person in this bowl. See who." }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Show a code to join this bowl" }).click();
  await expect(sheet.getByRole("img", { name: "Code to join this bowl" })).toBeInViewport({ ratio: 1 });
  await expect(sheet.getByRole("timer")).toHaveText(/^(10:00|9:\d\d)$/);
  await expect(sheet.getByRole("button", { name: "Share link" })).toBeInViewport({ ratio: 1 });

  // Sam's phone, as the database sees it.
  const [code] = Object.values(s.joinCodes);
  code.used = true;
  s.bowl_members.push({ id: "room-sam", bowl_id: "room", user_id: "sam", role: "Member" });

  await expect(sheet.getByText("Sam", { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(sheet.getByRole("img", { name: "Code to join this bowl" })).toHaveCount(0);
  await expect(sheet).toContainText("2 people in this bowl");
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("button", { name: "2 people in this bowl. See who." })).toBeVisible();
});

test("scanning the code lands in the bowl, and a used one says so", async ({ page, backend }) => {
  const s = backend.state;
  seedBowl(s);
  s.joinCodes = { fresh: { bowlId: "room", used: false }, spent: { bowlId: "room", used: true } };
  await backend.authenticate(page, { id: "sam", email: "sam@example.com", display_name: "Sam" });

  await page.goto("/join/spent");
  await expect(page.getByRole("alert")).toHaveText("This code has expired or was already used. Ask for a new one.");
  await expect(page.getByRole("link", { name: "Open Movie Bowl" })).toBeVisible();
  // The refusal is a 400, asked twice by React's development double effect.
  expect(new Set(backend.consoleErrors)).toEqual(new Set(["Failed to load resource: the server responded with a status of 400 (Bad Request)"]));
  backend.consoleErrors.length = 0;

  await page.goto("/join/fresh");
  await expect(page).toHaveURL(/\/bowl\/room$/);
  await expect(page.getByRole("heading", { name: "Friday Night", level: 1 })).toBeVisible();
  expect(s.joinCodes.fresh.used).toBe(true);
});
