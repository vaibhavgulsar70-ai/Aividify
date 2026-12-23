import { createClient } from "@supabase/supabase-js";
import { expect, type Page } from "@playwright/test";

export const PASSWORD = "Correct-horse-42";
export const db = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
export const control = (body: object) => fetch("http://127.0.0.1:4555/control", { method: "POST", body: JSON.stringify(body) });

export async function makeUser({ admin = false, plan = "creator", credits = 5000, name = "Asha Verma" } = {}) {
  const email = `e2e-${crypto.randomUUID()}@example.com`;
  const { data, error } = await db().auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: name } });
  if (error) throw error;
  const id = data.user.id;
  await db().from("subscriptions").update({ plan_id: plan, source: "manual" }).eq("user_id", id);
  if (credits) await db().rpc("apply_credits", { p_user: id, p_type: "adjustment", p_amount: credits, p_description: "Test credits", p_key: `e2e:${id}` });
  if (admin) await db().from("profiles").update({ role: "admin" }).eq("id", id);
  return { id, email };
}

export async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/dashboard");
}

/** Newest link sent to an address, read from the local mail catcher. */
export async function mailLink(email: string, after = 0) {
  for (let i = 0; i < 40; i++) {
    const { messages } = await (await fetch(`http://127.0.0.1:54324/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    if (messages?.length > after) {
      const { HTML } = await (await fetch(`http://127.0.0.1:54324/api/v1/message/${messages[0].ID}`)).json();
      return HTML.match(/href="([^"]+)"/)![1].replaceAll("&amp;", "&") as string;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No mail for ${email}`);
}

/** Fails the test if the page is wider than the screen. */
export async function noSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${page.url()} is too wide`).toBeLessThanOrEqual(0);
}

export async function balance(id: string) {
  return (await db().from("credit_accounts").select("balance, held").eq("user_id", id).single()).data!;
}
