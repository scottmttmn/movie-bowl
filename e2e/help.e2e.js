import { expect, test } from "./support/fakeBackend";

const BOWL = { id: "bowl-help", name: "Friday Night", draw_access_mode: "all_members", draw_method: "person_first" };

async function seedBowl(backend) {
  backend.state.bowls.push({ ...BOWL, owner_id: "user-smoke" });
  backend.state.bowl_members.push({ id: "member-help", bowl_id: BOWL.id, user_id: "user-smoke", role: "Owner" });
  backend.state.defaults = { "user-smoke": BOWL.id };
}

// The panel drops out of the header, which a backdrop blur makes the
// containing block for anything fixed inside it; only a real layout shows the
// answer's link on screen and clickable on a phone.
test("the ? answers a question and lands on the setting it named", async ({ page, backend }) => {
  await seedBowl(backend);
  backend.state.helpTopics["stop solo draws staying in my bowls"] = "solo_draw_removal";
  await backend.authenticate(page);
  await page.goto(`/bowl/${BOWL.id}`);
  await expect(page.getByRole("button", { name: "Bowl settings" })).toBeVisible();

  await page.getByRole("button", { name: "Help", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Help" });
  await panel.getByRole("button", { name: "How do I…" }).click();
  await panel.getByRole("textbox", { name: "Question" }).fill("stop solo draws staying in my bowls");
  await panel.getByRole("button", { name: "Ask" }).click();
  await expect(panel.getByText("Turn this on and what you draw", { exact: false })).toBeVisible();
  await panel.getByRole("button", { name: "Draw for myself setting" }).click();

  await expect(page).toHaveURL(/\/settings$/);
  const row = page.locator("[data-help-row].help-target");
  await expect(row).toContainText("Take it out of my bowls");
  await expect(row).toBeInViewport();
});

test("a question with no answer goes to Scott as feedback in one tap", async ({ page, backend }) => {
  await seedBowl(backend);
  await backend.authenticate(page);
  await page.goto(`/bowl/${BOWL.id}`);
  await expect(page.getByRole("button", { name: "Bowl settings" })).toBeVisible();

  await page.getByRole("button", { name: "Help", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Help" });
  await panel.getByRole("button", { name: "How do I…" }).click();
  await panel.getByRole("textbox", { name: "Question" }).fill("can it order the pizza for me");
  await panel.getByRole("button", { name: "Ask" }).click();
  await expect(panel.getByText("No answer for that.")).toBeVisible();
  await panel.getByRole("button", { name: "Send as feedback" }).click();

  await expect(panel.getByText("Sent")).toBeVisible();
  expect(backend.state.helpQuestions).toEqual(["can it order the pizza for me"]);
  expect(backend.state.feedbackReports).toEqual([
    expect.objectContaining({ message: "can it order the pizza for me", page: `/bowl/${BOWL.id}` }),
  ]);
});

// The sheet is taller than most; a phone needs its address and link on screen.
test("the ? leads to connecting an assistant, whose steps fit the screen", async ({ page, backend }) => {
  await seedBowl(backend);
  backend.state.helpTopics["can I add movies from Claude"] = "connect_assistant";
  await backend.authenticate(page);
  await page.goto(`/bowl/${BOWL.id}`);
  await expect(page.getByRole("button", { name: "Bowl settings" })).toBeVisible();

  await page.getByRole("button", { name: "Help", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Help" });
  await panel.getByRole("button", { name: "How do I…" }).click();
  await panel.getByRole("textbox", { name: "Question" }).fill("can I add movies from Claude");
  await panel.getByRole("button", { name: "Ask" }).click();
  await panel.getByRole("button", { name: "Connect an assistant" }).click();

  const row = page.locator("#connect-assistant");
  await expect(row).toHaveClass(/help-target/);
  await row.click();
  const sheet = page.getByRole("dialog", { name: "Connect an assistant" });
  await expect(sheet.getByText("127.0.0.1:4173/api/mcp")).toBeInViewport();
  await expect(sheet.getByRole("link", { name: "Open Claude's connectors" })).toBeInViewport();
  await expect(sheet.getByText("Tap Connect")).toBeInViewport({ ratio: 1 });

  // A phone on its side is shorter than the sheet, so the sheet scrolls; the
  // page behind it is locked and cannot.
  await page.setViewportSize({ width: 740, height: 360 });
  await expect(sheet.getByRole("button", { name: "Close" })).toBeInViewport({ ratio: 1 });
  await sheet.getByText("Tap Connect").scrollIntoViewIfNeeded();
  await expect(sheet.getByText("Tap Connect")).toBeInViewport({ ratio: 1 });
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toHaveCount(0);
});

// Labels are placed by measuring the page, so only a real layout can show that
// each is on screen, clear of the others, and leads where it says.
test("the ? names the icons on a bowl's page, and a label opens what it names", async ({ page, backend }) => {
  await seedBowl(backend);
  const now = new Date().toISOString();
  backend.state.bowl_movies.push({ id: "m1", bowl_id: BOWL.id, tmdb_id: 949, title: "Heat", added_by: "user-smoke", added_at: now, drawn_at: null });
  await backend.authenticate(page);

  for (const width of [page.viewportSize().width, 320]) {
    await page.setViewportSize({ width, height: 720 });
    await page.goto(`/bowl/${BOWL.id}`);
    await expect(page.getByRole("button", { name: /^Drawing from 1 title/ })).toBeVisible();
    await page.getByRole("button", { name: "Help", exact: true }).click();
    const labels = page.locator(".bowl-label");
    await expect(labels).toHaveText(["Your bowls", "Filters", "Settings", "Movies", "People", "How it picks"]);
    const boxes = await labels.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().toJSON()));
    boxes.forEach((box, index) => {
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(width);
      boxes.slice(index + 1).forEach((other) => {
        const apart = box.right <= other.left || other.right <= box.left || box.bottom <= other.top || other.bottom <= box.top;
        expect(apart).toBe(true);
      });
    });
    await page.keyboard.press("Escape");
    await expect(labels).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Help", exact: true })).toBeFocused();
  }

  await page.getByRole("button", { name: "Help", exact: true }).click();
  await page.locator(".bowl-label", { hasText: "Filters" }).click();
  await expect(page.getByRole("dialog", { name: "Narrow the draw" })).toBeVisible();
  await expect(page.locator(".bowl-label")).toHaveCount(0);
});

test("a new bowl shows only how to start it, until a movie goes in", async ({ page, backend }) => {
  await seedBowl(backend);
  await backend.authenticate(page);
  await page.goto(`/bowl/${BOWL.id}`);

  const add = page.getByRole("button", { name: "Add your first movie to this bowl" });
  await expect(add).toBeVisible();
  await expect(page.getByText("Nothing to draw")).toHaveCount(0);
  await expect(page.locator("#my-movies")).toBeHidden();
  await expect(page.locator("#watched")).toBeHidden();
  await page.getByRole("button", { name: "Invite people" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");

  await add.click();
  await page.getByPlaceholder("Movie, actor or director").fill("Smoke Feature");
  await page.getByRole("button", { name: 'Add "Smoke Feature"' }).click();
  await page.getByRole("button", { name: "Close add movie" }).click();
  await expect(page.getByRole("button", { name: /^Draw movie from bowl/ })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Add a movie to this bowl" })).toBeFocused();
  await expect(page.locator("#my-movies")).toBeVisible();
});
