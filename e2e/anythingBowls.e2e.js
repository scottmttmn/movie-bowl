import { expect, test } from "./support/fakeBackend";

// An anything bowl end to end, on the real create, add and draw paths: made by
// an account that never turned restaurant bowls on, a slip with a tag and a
// link, the tag filter, and the drawn slip's link as its one button.
test("anyone makes an anything bowl, adds a tagged slip with a link and draws it", async ({ page, backend }) => {
  // A first bowl already exists: the first-run screen makes a movie bowl.
  backend.state.bowls.push({
    id: "bowl-films", name: "Friday Films", owner_id: "user-smoke", draw_access_mode: "all_members",
    draw_method: "person_first", created_at: "2026-06-01T12:00:00.000Z",
  });
  backend.state.bowl_members.push({ id: "member-films", bowl_id: "bowl-films", user_id: "user-smoke", role: "Owner" });
  await backend.authenticate(page);
  await page.goto("/bowls");
  await page.getByRole("button", { name: "+ New Bowl" }).click();
  const create = page.getByRole("dialog", { name: "Create New Bowl" });
  await expect(create.getByRole("radio", { name: "Restaurants" })).toHaveCount(0);
  await create.getByPlaceholder("Bowl Name").fill("Date Ideas");
  await create.getByRole("radio", { name: "Anything" }).click();
  await create.getByRole("radio", { name: "\u{1F4A1}" }).click();
  await create.getByRole("button", { name: "Create" }).click();
  await expect(create).toHaveCount(0);
  const bowl = backend.state.bowls.find((row) => row.name === "Date Ideas");
  expect(bowl).toMatchObject({ kind: "anything", emoji: "\u{1F4A1}" });

  await page.goto(`/bowl/${bowl.id}`);
  await expect(page.locator("[data-bowl-kind]")).toHaveCount(0);
  await page.getByRole("button", { name: "Add a slip to this bowl" }).click();
  const add = page.getByRole("dialog", { name: "Add a slip" });
  await add.getByLabel("What's on the slip").fill("Pottery class");
  await add.getByRole("button", { name: "New tag" }).click();
  await add.getByRole("textbox", { name: "New tag" }).fill("Out");
  await add.getByLabel("Link (optional)").fill("claywork.example/night");
  await add.getByRole("button", { name: "Add to Date Ideas" }).click();
  await expect(add.getByRole("status").filter({ hasText: "Pottery class" })).toBeVisible();
  expect(backend.state.bowl_movies.find((row) => row.title === "Pottery class")).toMatchObject({
    bowl_id: bowl.id, cuisine: "Out", link: "https://claywork.example/night",
  });
  // The tag made on the last slip is a chip on the next one.
  await add.getByLabel("What's on the slip").fill("Fondue night");
  await add.getByRole("button", { name: "New tag" }).click();
  await add.getByRole("textbox", { name: "New tag" }).fill("At home");
  await add.getByRole("button", { name: "Add to Date Ideas" }).click();
  await expect(add.getByRole("radio", { name: "Out" })).toBeVisible();
  await add.getByRole("button", { name: "Close add slip" }).click();

  // Only Out leaves Fondue night out of the draw.
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  const filters = page.getByRole("dialog", { name: "Narrow the draw" });
  await expect(filters.getByText("Tags", { exact: true })).toBeVisible();
  await filters.getByRole("button", { name: "Only Out" }).click();
  await expect(filters.getByText("1 of 2 slips in the draw")).toBeVisible();
  await filters.getByRole("button", { name: "Done" }).click();

  const drawButton = page.getByRole("button", { name: /Draw slip from bowl\. Press and hold to draw\./i });
  await expect(drawButton).toBeEnabled();
  await drawButton.press("Enter");
  await expect(page.getByRole("dialog", { name: "Reveal a slip?" })).toBeVisible();
  await page.getByRole("button", { name: "Reveal", exact: true }).click();

  const sheet = page.getByRole("dialog", { name: "Pottery class" });
  await expect(sheet).toBeVisible({ timeout: 10_000 });
  await expect(sheet.getByRole("link", { name: "claywork.example" })).toHaveAttribute("href", "https://claywork.example/night");
  await expect(sheet.getByRole("link", { name: "Directions" })).toHaveCount(0);
  expect(backend.state.placeDetailsRequests).toEqual([]);
  expect(backend.state.user_watch_events).toHaveLength(0);
});
