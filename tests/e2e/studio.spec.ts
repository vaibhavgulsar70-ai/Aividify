import { expect, test } from "@playwright/test";
import { balance, makeUser, signIn } from "./helpers";

test("text to video: generate, watch, save, download, find it in the library", async ({ page }) => {
  const user = await makeUser();
  const before = (await balance(user.id)).balance;
  await signIn(page, user.email);
  await page.goto("/studio/text");
  await page.getByLabel("Prompt").fill("A red fox trots through fresh snow at dawn");
  await page.getByRole("button", { name: "9:16" }).click();
  await page.getByRole("button", { name: /^Generate/ }).last().click();
  await expect(page.getByText("Generation started.")).toBeVisible();
  const player = page.locator("video[controls]").first();
  await expect(player).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => player.evaluate((v: HTMLVideoElement) => v.readyState), { timeout: 15_000 }).toBeGreaterThan(0);
  const after = await balance(user.id);
  expect(after.balance).toBeLessThan(before);
  expect(after.held).toBe(0);
  await page.getByRole("button", { name: /Save/ }).first().click();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: /Download/ }).first().click();
  expect((await download).suggestedFilename()).toMatch(/\.mp4$/);

  await page.goto("/creations?view=saved");
  await page.locator("li button").first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Video title").fill("Fox at dawn");
  await dialog.getByRole("button", { name: "Rename" }).click();
  await expect(dialog.getByRole("heading", { name: "Fox at dawn" })).toBeVisible();
  await dialog.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete video" }).click();
  await expect(page.getByText("No saved videos yet")).toBeVisible();
  await page.goto("/creations?view=history");
  await expect(page.getByText("A red fox trots").first()).toBeVisible();
});

test("image to video needs an image, then uses the upload", async ({ page }) => {
  const user = await makeUser();
  await signIn(page, user.email);
  await page.goto("/studio/image");
  await expect(page.getByText("Add an image to continue.")).toBeVisible();
  await page.locator('input[type="file"]').first().setInputFiles("test-results/media/start.png");
  await expect(page.getByRole("button", { name: "Remove start.png" })).toBeVisible();
  await page.getByLabel("Prompt").fill("Curtains move in the breeze");
  await page.getByRole("button", { name: /^Generate/ }).last().click();
  await expect(page.locator("video[controls]").first()).toBeVisible({ timeout: 60_000 });
});

test("other workflows open with only their own controls", async ({ page }) => {
  const user = await makeUser();
  await signIn(page, user.email);
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await page.goto("/studio/social");
  await expect(page.getByRole("button", { name: "TikTok" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Instagram Reels" })).toBeVisible();
  await page.goto("/studio/video");
  await expect(page.getByText("Source video")).toBeVisible();
  await page.goto("/studio/character");
  await page.getByRole("button", { name: "From my performance video" }).click();
  await expect(page.getByText("takes no prompt")).toBeVisible();
  await expect(page.getByLabel("Prompt", { exact: true })).toHaveCount(0);
  await page.goto("/studio/cinematic");
  await expect(page.getByRole("group", { name: "Shot" })).toBeVisible();
  expect(problems).toEqual([]);
});

test("a story becomes scenes, videos and an editor project", async ({ page }) => {
  const user = await makeUser();
  await signIn(page, user.email);
  await page.goto("/studio/story");
  await page.getByLabel("Project name").fill("Harbor");
  await page.getByLabel("Your story or script").fill("Scene 1: The harbor\nA fishing boat drifts in through the fog.\n\nScene 2: The pier\nMira lifts her lantern and calls out.");
  await page.getByRole("button", { name: "Create scenes" }).click();
  await page.waitForURL(/studio\/story\/[0-9a-f-]{36}/);
  await expect(page.getByRole("region", { name: /^Scene \d/ })).toHaveCount(2);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("Mira");
  await page.getByLabel("Look").fill("a tall sailor with a silver braid");
  await page.getByText("Prompt sent to the model").last().click();
  await expect(page.getByText(/silver braid/).last()).toBeVisible();
  await page.getByRole("button", { name: "Add a scene" }).click();
  await expect(page.getByRole("region", { name: /^Scene \d/ })).toHaveCount(3);
  await page.getByRole("button", { name: "Delete scene" }).last().click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete scene" }).click();
  await expect(page.getByText("All changes saved")).toBeVisible();
  await page.getByRole("button", { name: /^Generate 2 scenes/ }).click();
  await expect(page.locator("video[controls]")).toHaveCount(2, { timeout: 80_000 });
  await page.reload();
  await expect(page.locator("video[controls]")).toHaveCount(2);
  await expect(page.getByLabel("Look")).toHaveValue("a tall sailor with a silver braid");
  await page.getByRole("button", { name: /finished in the editor/ }).click();
  await page.waitForURL(/editor\/[0-9a-f-]{36}/);
  await expect(page.getByRole("button", { name: /^Clip / })).toHaveCount(2);
  await expect(page.getByRole("button", { name: /^Caption / })).toHaveCount(2);
});

test("an ad brief becomes a shot list", async ({ page }) => {
  const user = await makeUser();
  await signIn(page, user.email);
  await page.goto("/studio/ads");
  await page.getByLabel("Product or business").fill("Solis bottle");
  await page.getByLabel("What makes it worth buying?").fill("Keeps drinks cold for a full day");
  await page.getByLabel("Call to action").fill("Order today");
  await page.getByRole("button", { name: "Create scenes" }).click();
  await page.waitForURL(/studio\/story\//);
  expect(await page.getByRole("region", { name: /^Scene \d/ }).count()).toBeGreaterThan(2);
  await expect(page.getByLabel("Call to action (text on screen)")).toHaveValue("Order today");
});
