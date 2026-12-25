import { expect, test } from "./support/fakeBackend";

test("a signed-out visitor plays the sample draw and stays on the page", async ({ page }) => {
  await page.goto("/about");
  await page.getByRole("button", { name: "Draw tonight's movie" }).click();

  const stage = page.locator(".draw-reveal-stage");
  await expect(stage).toBeVisible();
  await expect(stage).toHaveCount(0, { timeout: 15_000 });

  // The slip is left in the bowl's card, with the next draw under the finger.
  await expect(page.getByText(/^From (your|Maya's) picks$/)).toBeInViewport();
  await expect(page.getByRole("button", { name: "Draw again" })).toBeInViewport();
  await expect(page).toHaveURL(/\/about$/);
});
