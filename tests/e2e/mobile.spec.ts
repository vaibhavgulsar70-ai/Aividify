import { expect, test } from "@playwright/test";
import { makeUser, noSidewaysScroll, signIn } from "./helpers";

test("every page fits a phone", async ({ page }) => {
  test.setTimeout(150_000);
  const user = await makeUser({ admin: true });
  for (const path of ["/", "/login", "/register", "/forgot-password"]) {
    await page.goto(path);
    await noSidewaysScroll(page);
  }
  await signIn(page, user.email);
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("link", { name: "Video editor" }).click();
  await page.getByRole("button", { name: "Open the editor" }).click();
  await page.waitForURL(/editor\/[0-9a-f-]{36}/);
  await expect(page.getByLabel("Timeline")).toBeVisible();
  await noSidewaysScroll(page);
  for (const path of ["/dashboard", "/studio/text", "/studio/image", "/studio/video", "/studio/character", "/studio/cinematic", "/studio/social", "/studio/story", "/studio/ads", "/creations", "/pricing", "/credits", "/profile", "/help", "/admin", "/admin/users", "/admin/providers", "/admin/models", "/admin/settings"]) {
    await page.goto(path);
    await noSidewaysScroll(page);
  }
});
