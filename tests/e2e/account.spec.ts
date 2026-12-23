import { expect, test } from "@playwright/test";
import { db, mailLink, makeUser, PASSWORD, signIn } from "./helpers";

test("register, confirm by email, sign out, reset the password, delete the account", async ({ page }) => {
  const email = `e2e-${crypto.randomUUID()}@example.com`;
  await page.goto("/register");
  await page.getByLabel("Name").fill("Ravi Nair");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Almost there" })).toBeVisible();
  await page.goto(await mailLink(email));
  await page.waitForURL("**/dashboard");
  await expect(page.getByText(/Ravi/).first()).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL((u) => ["/", "/login"].includes(u.pathname));
  await page.goto("/dashboard");
  await page.waitForURL("**/login**");

  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("heading", { name: "Almost there" })).toBeVisible();
  await page.goto(await mailLink(email, 1));
  await page.waitForURL("**/reset-password");
  await page.getByLabel("New password").fill("Better-horse-43");
  await page.getByLabel("Repeat the password").fill("Better-horse-43");
  await page.getByRole("button", { name: "Save password" }).click();
  await page.waitForURL((u) => ["/dashboard", "/login"].includes(u.pathname));
  await page.context().clearCookies();
  await signIn(page, email, "Better-horse-43");

  await page.goto("/profile");
  await page.getByLabel("Company or channel").fill("Nair Films");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Profile saved.")).toBeVisible();
  await page.getByRole("button", { name: "Delete account" }).click();
  await page.getByLabel("Enter your password to confirm").fill("nope-nope-1");
  await page.getByRole("button", { name: "Delete everything" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
  await page.getByLabel("Enter your password to confirm").fill("Better-horse-43");
  await page.getByRole("button", { name: "Delete everything" }).click();
  await page.waitForURL((u) => u.pathname === "/");
  expect((await db().from("profiles").select("id").eq("email", email)).data).toHaveLength(0);
});

test("a wrong password shows an error, and admin pages don't exist for normal users", async ({ page }) => {
  const { email } = await makeUser();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("wrong-pass-1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /./ }).first()).toBeVisible();
  await signIn(page, email);
  await page.goto("/admin/users");
  await expect(page.getByRole("heading", { name: "This page isn't here" })).toBeVisible();
  const denied = await page.request.post("/api/admin/user-credits", { data: {}, headers: { Origin: "http://localhost:3100" } });
  expect([403, 404]).toContain(denied.status());
});

test("plans, credits and support work, and say that payments aren't connected", async ({ page }) => {
  const user = await makeUser();
  await signIn(page, user.email);
  await page.goto("/pricing");
  await expect(page.getByText("Payments aren't connected yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Your plan" })).toBeVisible();
  await page.goto("/credits");
  await expect(page.getByText("Test credits")).toBeVisible();
  await page.goto("/help");
  await page.getByLabel("Subject").fill("Where is my invoice?");
  await page.getByLabel("Message").fill("I can't find it.");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("Message sent.")).toBeVisible();
  await page.locator("summary", { hasText: "Where is my invoice?" }).click();
  await expect(page.getByText("I can't find it.")).toBeVisible();
});
