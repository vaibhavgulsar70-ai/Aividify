import "server-only";
import Stripe from "stripe";
import { env } from "@/lib/env";
import { ApiError } from "@/lib/http";
import { adminDb } from "@/lib/supabase/admin";
import type { Profile } from "@/lib/types";

let client: Stripe | undefined;

export function stripe() {
  if (!env.stripeSecret) throw new ApiError(503, "PAYMENTS_OFF", "Payments aren't connected yet.");
  return (client ??= new Stripe(env.stripeSecret));
}

export interface CreditPack {
  id: string;
  credits: number;
  price_cents: number;
}

export async function customerFor(profile: Profile) {
  const db = adminDb();
  const { data } = await db.from("subscriptions").select("stripe_customer_id").eq("user_id", profile.id).single();
  if (data?.stripe_customer_id) return data.stripe_customer_id as string;
  const customer = await stripe().customers.create(
    { email: profile.email, name: profile.full_name || undefined, metadata: { user_id: profile.id } },
    { idempotencyKey: `customer:${profile.id}` },
  );
  await db.from("subscriptions").update({ stripe_customer_id: customer.id }).eq("user_id", profile.id);
  return customer.id;
}

const idOf = (value: string | { id: string } | null | undefined) => (typeof value === "string" ? value : value?.id);
const iso = (seconds: number) => new Date(seconds * 1000).toISOString();

async function userForCustomer(customer: string | undefined) {
  if (!customer) return null;
  const { data } = await adminDb().from("subscriptions").select("user_id").eq("stripe_customer_id", customer).maybeSingle();
  return (data?.user_id as string | undefined) ?? null;
}

async function planForPrice(price: string | undefined) {
  if (!price) return null;
  const { data } = await adminDb().from("plans").select("id, name, monthly_credits, price_cents").eq("stripe_price_id", price).maybeSingle();
  return data as { id: string; name: string; monthly_credits: number; price_cents: number } | null;
}

async function syncSubscription(sub: Stripe.Subscription) {
  const db = adminDb();
  const userId = await userForCustomer(idOf(sub.customer));
  if (!userId) return;
  if (sub.status === "canceled" || sub.status === "incomplete_expired") {
    const { data: current } = await db.from("subscriptions").select("stripe_subscription_id").eq("user_id", userId).single();
    if (current?.stripe_subscription_id && current.stripe_subscription_id !== sub.id) return;
    await update(userId, { plan_id: "free", status: "active", source: "free", stripe_subscription_id: null, cancel_at_period_end: false,
      current_period_start: new Date().toISOString(), current_period_end: new Date(Date.now() + 30 * 86400_000).toISOString() });
    return;
  }
  const item = sub.items.data[0];
  const plan = await planForPrice(item?.price.id);
  if (!plan) throw new Error(`No plan uses Stripe price ${item?.price.id}`);
  await update(userId, { plan_id: plan.id, status: sub.status, source: "stripe", stripe_subscription_id: sub.id,
    cancel_at_period_end: sub.cancel_at_period_end || Boolean(sub.cancel_at),
    current_period_start: iso(item.current_period_start), current_period_end: iso(item.current_period_end) });
}

async function update(userId: string, values: Record<string, unknown>) {
  const { error } = await adminDb().from("subscriptions").update(values).eq("user_id", userId);
  if (error) throw new Error(error.message);
}

async function recordPayment(args: Record<string, unknown>) {
  const { error } = await adminDb().rpc("record_payment", args);
  if (error) throw new Error(error.message);
}

async function invoicePaid(invoice: Stripe.Invoice) {
  const userId = await userForCustomer(idOf(invoice.customer));
  if (!userId || !invoice.id || !invoice.parent?.subscription_details) return;
  // On an upgrade the invoice also lists a refund line for the old plan, so take the highest charge.
  const line = [...invoice.lines.data].sort((a, b) => b.amount - a.amount)[0];
  const plan = await planForPrice(idOf(line?.pricing?.price_details?.price));
  // A new period brings the full allowance. A mid-period upgrade brings the share that was paid for.
  let credits = 0;
  if (plan && (invoice.billing_reason === "subscription_create" || invoice.billing_reason === "subscription_cycle")) credits = plan.monthly_credits;
  else if (plan && invoice.billing_reason === "subscription_update" && plan.price_cents > 0) {
    credits = Math.floor(plan.monthly_credits * Math.min(invoice.amount_paid / plan.price_cents, 1));
  }
  await recordPayment({
    p_user: userId, p_kind: "subscription", p_amount: invoice.amount_paid, p_currency: invoice.currency,
    p_credits: credits, p_plan: plan?.id ?? null, p_payment_id: invoice.id,
    p_description: plan ? `${plan.name} plan monthly credits` : "Subscription payment",
  });
}

async function packPaid(session: Stripe.Checkout.Session) {
  if (session.mode !== "payment" || session.payment_status !== "paid") return;
  const userId = await userForCustomer(idOf(session.customer));
  const credits = Number(session.metadata?.credits);
  if (!userId || !Number.isInteger(credits) || credits <= 0) throw new Error(`Unusable credit purchase ${session.id}`);
  await recordPayment({
    p_user: userId, p_kind: "credits", p_amount: session.amount_total ?? 0, p_currency: session.currency ?? "usd",
    p_credits: credits, p_plan: null, p_payment_id: session.id, p_description: `${credits} credits`,
  });
}

/** Only ever called with an event whose signature Stripe's library has verified. Safe to run twice. */
export async function handleStripeEvent(event: Stripe.Event) {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      return packPaid(event.data.object);
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      // Events can arrive out of order, so read the current state instead of trusting this copy.
      return syncSubscription(event.type === "customer.subscription.deleted" ? event.data.object : await stripe().subscriptions.retrieve(event.data.object.id));
    case "invoice.paid":
      return invoicePaid(event.data.object);
  }
}
