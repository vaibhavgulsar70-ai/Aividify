import { z } from "zod";
import { ApiError, rateLimit, readJson, route } from "@/lib/http";
import { adminDb } from "@/lib/supabase/admin";
import { customerFor, stripe, type CreditPack } from "@/lib/billing/stripe";
import { env } from "@/lib/env";
import { setting } from "@/lib/jobs/worker";

const schema = z.union([z.strictObject({ plan: z.string().max(40) }), z.strictObject({ pack: z.string().max(40) })]);

export const POST = route(async ({ request, profile }) => {
  await rateLimit(`checkout:${profile.id}`, 10, 600);
  const body = await readJson(request, schema);
  const api = stripe();
  const urls = { success_url: `${env.appUrl}/credits?checkout=success`, cancel_url: `${env.appUrl}/pricing?checkout=canceled` };

  if ("plan" in body) {
    const db = adminDb();
    const { data: plan } = await db.from("plans").select("stripe_price_id").eq("id", body.plan).eq("is_active", true).maybeSingle();
    if (!plan?.stripe_price_id) throw new ApiError(409, "PLAN_NOT_SOLD", "This plan can't be bought online yet.");
    const { data: sub } = await db.from("subscriptions").select("source, stripe_subscription_id").eq("user_id", profile.id).single();
    const customer = await customerFor(profile);
    if (sub?.source === "stripe" && sub.stripe_subscription_id) {
      // Already subscribed: change plans in the billing portal, so nobody ends up with two subscriptions.
      return { url: (await api.billingPortal.sessions.create({ customer, return_url: `${env.appUrl}/pricing` })).url };
    }
    const session = await api.checkout.sessions.create({ mode: "subscription", customer, line_items: [{ price: plan.stripe_price_id, quantity: 1 }], ...urls });
    return { url: session.url };
  }

  const pack = (await setting<CreditPack[]>("credit_packs", [])).find((p) => p.id === body.pack);
  if (!pack) throw new ApiError(404, "NOT_FOUND", "This credit pack no longer exists.");
  const session = await api.checkout.sessions.create({
    mode: "payment",
    customer: await customerFor(profile),
    line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: pack.price_cents, product_data: { name: `${pack.credits} Aividify credits` } } }],
    metadata: { credits: String(pack.credits) },
    ...urls,
  });
  return { url: session.url };
});
