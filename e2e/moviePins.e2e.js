import { expect, test } from "./support/fakeBackend";

test("movie details can move and remove a saved pin while cards show only poster icons", async ({ page, backend }) => {
  await backend.authenticate(page);
  backend.state.bowls.push({
    id: "pin-bowl", name: "Pin Night", owner_id: "user-smoke",
    draw_access_mode: "all_members", draw_method: "person_first",
  });
  backend.state.bowl_members.push({ id: "pin-member", bowl_id: "pin-bowl", user_id: "user-smoke", role: "Owner" });
  backend.state.bowl_movies.push(...["First Movie", "Second Movie"].map((title, index) => ({
    id: `pin-movie-${index}`, bowl_id: "pin-bowl", title, tmdb_id: -(index + 1),
    added_by: "user-smoke", added_at: "2026-08-30T12:00:00.000Z", drawn_at: null,
    is_pinned: index === 0,
    note: index === 1 ? "A longer recommendation for movie night. ".repeat(12) : null,
  })));
  await page.goto("/bowl/pin-bowl");
  // My Movies starts closed on a new device.
  await page.getByRole("button", { name: /^My Movies/ }).click();

  const firstCard = page.getByRole("article").filter({ hasText: "First Movie" });
  const secondCard = page.getByRole("article").filter({ hasText: "Second Movie" });
  await expect(firstCard.getByRole("button", { name: 'Remove "First Movie" from favorites' })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Favorite", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Up first when you're picked", { exact: true })).toHaveCount(0);

  await secondCard.getByRole("button", { name: "Details" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/Your favorite here comes up first/)).toBeVisible();
  await dialog.getByRole("button", { name: "Make this your favorite", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Remove from favorites", exact: true })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "Edit Comment", exact: true }).click();
  await dialog.getByRole("textbox", { name: "Comment (optional)", exact: true }).fill("Remember this recommendation.");
  await dialog.getByRole("button", { name: "Save Comment", exact: true }).click();
  await expect(dialog.getByText("Remember this recommendation.", { exact: true })).toBeVisible();
  const closeButton = dialog.getByRole("button", { name: "Close", exact: true });
  await expect(closeButton).toBeInViewport();
  await closeButton.click();
  await expect(secondCard.getByRole("button", { name: 'Remove "Second Movie" from favorites' })).toBeVisible();
  await expect(firstCard.getByRole("button", { name: /Favorite "First Movie" so/ })).toHaveAttribute("aria-pressed", "false");

  await page.reload();
  await expect(secondCard.getByRole("button", { name: 'Remove "Second Movie" from favorites' })).toHaveAttribute("aria-pressed", "true");
  await secondCard.getByRole("button", { name: "Details" }).click();
  await expect(dialog.getByText("Remember this recommendation.", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Remove from favorites", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Make this your favorite", exact: true })).toHaveAttribute("aria-pressed", "false");
  await dialog.getByRole("button", { name: "Close", exact: true }).first().click();
  await page.reload();
  await expect(secondCard.getByRole("button", { name: /Favorite "Second Movie" so/ })).toHaveAttribute("aria-pressed", "false");
  expect(backend.state.bowl_movies.filter((movie) => movie.is_pinned)).toHaveLength(0);
});
