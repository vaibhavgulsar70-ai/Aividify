import { expect, test } from "@playwright/test";
import { balance, db, makeUser, signIn } from "./helpers";

test("an admin manages credits, plans, models, support and settings", async ({ page }) => {
  const customer = await makeUser({ credits: 0, plan: "free" });
  await db().from("support_tickets").insert({ user_id: customer.id, subject: "Please help me", category: "general" }).select("id").single()
    .then(({ data }) => db().from("support_messages").insert({ ticket_id: data!.id, author_id: customer.id, body: "Stuck" }));
  const admin = await makeUser({ admin: true });
  await signIn(page, admin.email);
  const start = (await balance(customer.id)).balance;

  for (const section of ["", "/users", "/plans", "/models", "/jobs", "/errors", "/support", "/showcase", "/settings"]) {
    await page.goto(`/admin${section}`);
    await expect(page.getByRole("heading", { name: "Admin", exact: true })).toBeVisible();
  }
  await page.goto(`/admin/users?q=${customer.email}`);
  await page.getByRole("button", { name: "Manage" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Amount").fill("250");
  await dialog.getByLabel("Reason, shown to the user").fill("Goodwill");
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect.poll(async () => (await balance(customer.id)).balance).toBe(start + 250);
  await dialog.getByLabel("Plan", { exact: true }).selectOption("starter");
  await dialog.getByRole("button", { name: "Change", exact: true }).click();
  await expect.poll(async () => (await db().from("subscriptions").select("plan_id").eq("user_id", customer.id).single()).data!.plan_id).toBe("starter");

  await page.goto("/admin/plans");
  await page.getByRole("row", { name: /Creator/ }).getByRole("button", { name: "Edit" }).click();
  await page.getByRole("dialog").getByLabel("Tagline").fill("For regular publishing");
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByText("Plan saved.")).toBeVisible();

  await page.goto("/admin/models");
  await page.getByRole("button", { name: "Edit" }).first().click();
  await page.getByRole("button", { name: "Save model" }).click();
  await expect(page.getByText("Model saved.")).toBeVisible();

  await page.goto("/admin/support");
  const ticket = page.locator("details").filter({ hasText: customer.email });
  await ticket.getByLabel("Reply").fill("On it.");
  await ticket.getByRole("button", { name: "Send reply" }).click();
  await expect(page.getByText("Reply sent.")).toBeVisible();

  await page.goto("/admin/settings");
  await page.getByRole("button", { name: "Save", exact: true }).first().click();
  await expect(page.getByText("Setting saved.")).toBeVisible();
  await expect(page.getByText("user credits").first()).toBeVisible();
});
