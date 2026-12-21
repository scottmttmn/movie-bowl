import { expect, test } from "./support/fakeBackend";

test("a signed-out protected route redirects to login and can request a magic link", async ({
  page,
  backend,
}) => {
  await page.goto("/watch-list");

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Stop searching. Start watching." })).toBeVisible();

  await page.getByPlaceholder("Email").fill("smoke@example.com");
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();

  await expect(page.getByText("Check your email. Tap the link, or enter the code.")).toBeVisible();
  await expect
    .poll(() =>
      backend.requests.some(
        (request) =>
          request.method === "POST" &&
          request.pathname === "/auth/v1/otp" &&
          request.body?.email === "smoke@example.com"
      )
    )
    .toBe(true);
});

test("the code from the sign-in email signs in where it was asked for", async ({ page, backend }) => {
  backend.state.bowls.push({ id: "b1", name: "Friday Night", owner_id: "user-smoke", draw_access_mode: "all_members", draw_method: "person_first" });
  backend.state.bowl_members.push({ id: "m1", bowl_id: "b1", user_id: "user-smoke", role: "Owner" });
  await page.goto("/bowls");
  await expect(page).toHaveURL(/\/login$/);

  await page.getByPlaceholder("Email").fill("smoke@example.com");
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await page.getByPlaceholder("Code").fill("123456");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page).toHaveURL(/\/bowls$/);
  await expect(page.getByRole("heading", { name: "My Bowls" })).toBeVisible();
  expect(
    backend.requests.some(
      (request) => request.pathname === "/auth/v1/verify" && request.body?.token === "123456" && request.body?.email === "smoke@example.com"
    )
  ).toBe(true);
});

test("a wrong address offers the way back to My Bowls", async ({ page, backend }) => {
  await backend.authenticate(page);
  await page.goto("/no-such-page");

  await expect(page.getByRole("heading", { name: "Nothing here" })).toBeVisible();
  await page.getByRole("link", { name: "My bowls" }).click();
  await expect(page).toHaveURL(/\/bowls$/);
});
