import { route } from "@/lib/http";
import { customerFor, stripe } from "@/lib/billing/stripe";
import { env } from "@/lib/env";

export const POST = route(async ({ profile }) => {
  const session = await stripe().billingPortal.sessions.create({ customer: await customerFor(profile), return_url: `${env.appUrl}/credits` });
  return { url: session.url };
});
