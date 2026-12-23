import { createClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { adminDb } from "@/lib/supabase/admin";
import { handleStripeEvent } from "@/lib/billing/stripe";
import { account, clientFor, createUser } from "../support/users";

const db = adminDb();

describe("row level security", () => {
  it("keeps users out of each other's data and out of server-only tables", async () => {
    const [alice, bob] = [await createUser(), await createUser()];
    await db.from("projects").insert({ user_id: bob.id, name: "Secret" });
    await db.storage.from("assets").upload(`${bob.id}/x.png`, new Blob(["x"]), { contentType: "image/png" });
    const client = await clientFor(alice.email);
    for (const table of ["profiles", "projects", "subscriptions", "credit_accounts", "credit_transactions", "generation_jobs", "videos", "assets", "payments", "support_tickets"]) {
      const { data, error } = await client.from(table).select("*");
      expect(error, table).toBeNull();
      expect(data!.every((r) => (r.user_id ?? r.id) === alice.id), table).toBe(true);
    }
    for (const table of ["ai_providers", "ai_models", "api_errors", "platform_settings", "audit_log", "rate_limits", "webhook_events"]) {
      expect((await client.from(table).select("*")).error, table).not.toBeNull();
    }
    expect((await client.storage.from("assets").download(`${bob.id}/x.png`)).error).not.toBeNull();
    expect((await client.storage.from("assets").upload(`${alice.id}/y.png`, new Blob(["x"]), { contentType: "image/png" })).error).not.toBeNull();
  });

  it("blocks self-promotion, free credits and server functions", async () => {
    const user = await createUser();
    const client = await clientFor(user.email);
    expect((await client.from("profiles").update({ role: "admin" }).eq("id", user.id)).error).not.toBeNull();
    expect((await client.from("profiles").update({ full_name: "New name" }).eq("id", user.id)).error).toBeNull();
    expect((await client.from("credit_accounts").update({ balance: 9999 }).eq("user_id", user.id)).error).not.toBeNull();
    expect((await client.from("generation_jobs").insert({ user_id: user.id })).error).not.toBeNull();
    expect((await client.rpc("apply_credits", { p_user: user.id, p_type: "grant", p_amount: 100, p_description: "x", p_key: "x" })).error).not.toBeNull();
    expect((await client.rpc("claim_generation_jobs", {})).error).not.toBeNull();
    expect((await db.from("profiles").select("role, full_name").eq("id", user.id).single()).data).toEqual({ role: "user", full_name: "New name" });
  });

  it("shows visitors the plans and nothing private", async () => {
    const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
    expect((await anon.from("plans").select("id")).data!.length).toBe(5);
    expect((await anon.from("profiles").select("id")).error).not.toBeNull();
  });
});

describe("credits and billing", () => {
  it("starts new users with the free allowance and refills it without piling up", async () => {
    const user = await createUser();
    expect((await account(user.id)).balance).toBe(50);
    await db.rpc("apply_credits", { p_user: user.id, p_type: "adjustment", p_amount: -20, p_description: "x", p_key: `t:${user.id}` });
    await db.from("subscriptions").update({ current_period_end: new Date(Date.now() - 1000).toISOString() }).eq("user_id", user.id);
    await db.rpc("refill_due_subscriptions", { p_user: user.id });
    await db.rpc("refill_due_subscriptions", { p_user: user.id });
    expect((await account(user.id)).balance).toBe(50);
  });

  it("applies a verified Stripe payment exactly once and ignores bad signatures", async () => {
    const user = await createUser();
    const customer = `cus_${user.id.slice(0, 8)}`;
    await db.from("subscriptions").update({ stripe_customer_id: customer }).eq("user_id", user.id);
    const payload = JSON.stringify({
      id: "evt_1", object: "event", type: "checkout.session.completed",
      data: { object: { id: `cs_${user.id}`, object: "checkout.session", mode: "payment", payment_status: "paid", customer, amount_total: 900, currency: "usd", metadata: { credits: "500" } } },
    });
    const api = new Stripe("sk_test_placeholder");
    const header = api.webhooks.generateTestHeaderString({ payload, secret: "whsec_test" });
    expect(() => api.webhooks.constructEvent(payload.replace("500", "999"), header, "whsec_test")).toThrow();
    const event = api.webhooks.constructEvent(payload, header, "whsec_test");
    await handleStripeEvent(event);
    await handleStripeEvent(event);
    expect((await account(user.id)).balance).toBe(550);
    expect((await db.from("payments").select("amount_cents").eq("user_id", user.id)).data).toEqual([{ amount_cents: 900 }]);
  });

  it("grants plan credits when an invoice is paid", async () => {
    const user = await createUser();
    const customer = `cus_${user.id.slice(0, 8)}`;
    const price = `price_${user.id.slice(0, 8)}`;
    await db.from("subscriptions").update({ stripe_customer_id: customer }).eq("user_id", user.id);
    await db.from("plans").update({ stripe_price_id: price }).eq("id", "starter");
    const invoice = (id: string, billing_reason: string, amount: number) =>
      ({ type: "invoice.paid", data: { object: { id: `${id}_${user.id}`, customer, amount_paid: amount, currency: "usd", billing_reason, parent: { subscription_details: {} }, lines: { data: [{ amount: -100, pricing: null }, { amount, pricing: { price_details: { price } } }] } } } }) as unknown as Stripe.Event;
    await handleStripeEvent(invoice("in1", "subscription_create", 1200));
    expect((await account(user.id)).balance).toBe(850);
    await handleStripeEvent(invoice("in2", "subscription_update", 600));
    expect((await account(user.id)).balance).toBe(1250);
    await db.from("plans").update({ stripe_price_id: null }).eq("id", "starter");
  });
});
