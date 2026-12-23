import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { env } from "@/lib/env";
import { handleStripeEvent, stripe } from "@/lib/billing/stripe";

export async function POST(request: NextRequest) {
  const signature = request.headers.get("stripe-signature");
  if (!env.stripeSecret || !env.stripeWebhookSecret || !signature) return NextResponse.json({ error: "Not available" }, { status: 400 });
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(await request.text(), signature, env.stripeWebhookSecret);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }
  try {
    await handleStripeEvent(event);
  } catch (error) {
    console.error("[stripe]", event.id, error);
    return NextResponse.json({ error: "Processing failed" }, { status: 500 }); // Stripe will retry
  }
  return NextResponse.json({ received: true });
}
