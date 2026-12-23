import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { makeUser, signIn } from "./helpers";

test("edit with clips, text, captions and music, then export a real file", async ({ page }) => {
  const user = await makeUser();
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await signIn(page, user.email);
  await page.goto("/editor");
  await page.getByLabel("Name").fill("Launch teaser");
  await page.getByRole("button", { name: "Open the editor" }).click();
  await page.waitForURL(/editor\/[0-9a-f-]{36}/);

  await page.getByLabel("Add to video").locator('input[type="file"]').setInputFiles("test-results/media/own.mp4");
  await expect(page.getByRole("button", { name: /^Clip / })).toHaveCount(1);
  await page.getByRole("button", { name: "Duplicate" }).click();
  await expect(page.getByRole("button", { name: /^Clip / })).toHaveCount(2);
  await page.getByRole("button", { name: "Dissolve" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(page.getByText("/ 0:05.5")).toBeVisible();

  // Trim the first clip, then split it at the playhead.
  await page.getByRole("button", { name: /^Clip / }).first().click();
  await page.getByLabel("Trim end").fill("2");
  await page.getByLabel("Trim end").press("Enter");
  await expect(page.getByText("/ 0:04.5")).toBeVisible();
  const ruler = page.getByLabel("Timeline").locator(".cursor-pointer.touch-none").first();
  await ruler.click({ position: { x: 60, y: 10 } });
  await page.getByRole("button", { name: "Split at playhead" }).click();
  await expect(page.getByRole("button", { name: /^Clip / })).toHaveCount(3);

  await page.getByRole("tab", { name: "Text" }).click();
  await page.getByRole("button", { name: "Title", exact: true }).click();
  await page.getByLabel("Text", { exact: true }).last().fill("Meet Solis");
  await page.getByRole("tab", { name: "Captions" }).click();
  await page.getByLabel("Caption file").setInputFiles({ name: "a.srt", mimeType: "text/plain", buffer: Buffer.from("1\n00:00:00,500 --> 00:00:02,000\nHello there\n") });
  await expect(page.getByRole("button", { name: "Caption Hello there" })).toBeVisible();
  await page.getByRole("tab", { name: "Audio" }).click();
  await page.getByLabel("Add to video").locator('input[type="file"]').setInputFiles("test-results/media/music.wav");
  await expect(page.getByRole("button", { name: /^music / })).toBeVisible();
  await page.getByRole("tab", { name: "Features" }).click();
  await expect(page.getByText("needs a speech-to-text service")).toBeVisible();

  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByText(/^0:0[1-4]\.\d/).first()).toBeVisible();
  await page.getByRole("button", { name: "Pause" }).click();
  // The preview holds real picture detail, not a flat color.
  expect((await page.locator("canvas").screenshot()).length).toBeGreaterThan(15_000);
  await expect(page.getByText("All changes saved")).toBeVisible();
  await page.screenshot({ path: "test-results/editor.png" });
  await page.reload();
  await expect(page.getByRole("button", { name: /^Clip / })).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Text Meet Solis" })).toBeVisible();

  await page.getByRole("button", { name: "Export", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "480p" }).click();
  await dialog.getByRole("button", { name: "24" }).click();
  await dialog.getByRole("button", { name: "Export", exact: true }).click();
  await expect(dialog.getByText("Saved to My creations.")).toBeVisible({ timeout: 60_000 });
  const download = page.waitForEvent("download");
  await dialog.getByRole("link", { name: "Download" }).click();
  await (await download).saveAs("test-results/export.mp4");
  const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", "test-results/export.mp4"]).toString());
  const video = probe.streams.find((s: { codec_type: string }) => s.codec_type === "video");
  expect([video.width, video.height]).toEqual([854, 480]);
  expect(probe.streams.some((s: { codec_type: string }) => s.codec_type === "audio")).toBe(true);
  expect(Number(probe.format.duration)).toBeGreaterThan(4.3);
  expect(Number(probe.format.duration)).toBeLessThan(4.8);
  await dialog.getByRole("link", { name: "Open My creations" }).click();
  await expect(page.getByText("Editor export").first()).toBeVisible();
  expect(problems).toEqual([]);
});
