import type { Metadata } from "next";
import { BillingButton } from "@/components/app/billing-button";
import { PlanGrid } from "@/components/plans";
import { Badge, Button, ButtonLink, Notice, PageHeader, Panel } from "@/components/ui";
import { getAccount } from "@/lib/auth";
import { env } from "@/lib/env";
import { resolutionLabel } from "@/lib/format";
import { getCatalog } from "@/lib/generation/catalog";
import { getPublicData } from "@/lib/public-data";

export const metadata: Metadata = { title: "Plans and pricing" };

export default async function PricingPage({ searchParams }: { searchParams: Promise<{ checkout?: string }> }) {
  const { checkout } = await searchParams;
  const { plan: current, subscription } = await getAccount();
  const [{ plans }, models] = await Promise.all([getPublicData(), getCatalog(current)]);
  const paying = subscription.source === "stripe";
  return (
    <>
      <PageHeader title="Plans and pricing" action={paying && <div><BillingButton portal>Manage billing</BillingButton></div>}>Pay monthly, change or cancel at any time. Unused paid credits carry over while your account is open.</PageHeader>
      <div className="mb-6 space-y-3 empty:hidden">
        {checkout === "canceled" && <Notice>Checkout was closed. You haven&apos;t been charged.</Notice>}
        {!env.stripeSecret && <Notice tone="warn">Payments aren&apos;t connected yet, so paid plans can&apos;t be bought. The free plan works normally.</Notice>}
      </div>
      <PlanGrid plans={plans ?? []} highlight={current.id === "free" ? "creator" : current.id} action={(plan) =>
        plan.id === current.id ? <Button disabled className="w-full">Your plan</Button>
          : plan.contact_sales ? <ButtonLink href="/help?topic=billing" className="w-full">Contact us</ButtonLink>
          : plan.price_cents === 0 ? (paying ? <BillingButton portal>Cancel subscription</BillingButton> : <Button disabled className="w-full">Included</Button>)
          : !env.stripeSecret || !plan.stripe_price_id ? <Button disabled className="w-full">Not on sale yet</Button>
          : <BillingButton body={{ plan: plan.id }} primary={plan.id === "creator"}>Choose {plan.name}</BillingButton>} />
      <Panel className="mt-6">
        <h2 className="text-xl font-semibold">What a second of video costs</h2>
        <p className="mt-1 mb-4 text-soft">Credits per second. Multiply by the length of your shot.</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-left text-[15px]">
            <thead className="text-faint"><tr><th className="py-2 font-normal">Model</th>{[480, 720, 1080, 2160].map((r) => <th key={r} className="py-2 text-right font-normal">{resolutionLabel(r)}</th>)}<th className="py-2 pl-6 font-normal">Status</th></tr></thead>
            <tbody className="divide-y divide-line/60">
              {models.map((m) => (
                <tr key={m.id}>
                  <td className="py-2.5 font-medium">{m.name}</td>
                  {[480, 720, 1080, 2160].map((r) => <td key={r} className="py-2.5 text-right tabular-nums">{m.credits[r] ?? <span className="text-faint">–</span>}</td>)}
                  <td className="py-2.5 pl-6"><Badge tone={m.available ? "good" : "warn"}>{m.available ? "Available" : m.reason}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}
