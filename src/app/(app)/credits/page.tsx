import type { Metadata } from "next";
import clsx from "clsx";
import { BillingButton } from "@/components/app/billing-button";
import { Badge, ButtonLink, Notice, PageHeader, Panel, type Tone } from "@/components/ui";
import { getAccount } from "@/lib/auth";
import type { CreditPack } from "@/lib/billing/stripe";
import { env } from "@/lib/env";
import { date, dateTime, money, number } from "@/lib/format";
import { setting } from "@/lib/jobs/worker";
import { adminDb } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Credit history" };

const TYPES: Record<string, { label: string; tone: Tone }> = {
  grant: { label: "Plan credits", tone: "blue" }, purchase: { label: "Purchase", tone: "good" }, charge: { label: "Generation", tone: "neutral" },
  refund: { label: "Refund", tone: "good" }, adjustment: { label: "Adjustment", tone: "violet" },
};
const PAGE = 50;

export default async function CreditsPage({ searchParams }: { searchParams: Promise<{ checkout?: string; before?: string }> }) {
  const { checkout, before } = await searchParams;
  const { profile, credits, held, plan, subscription } = await getAccount();
  const db = adminDb();
  let history = db.from("credit_transactions").select("*").eq("user_id", profile.id).order("id", { ascending: false }).limit(PAGE);
  if (before && /^\d{1,18}$/.test(before)) history = history.lt("id", before);
  const [{ data: rows }, { data: payments }, packs] = await Promise.all([
    history, db.from("payments").select("*").eq("user_id", profile.id).order("created_at", { ascending: false }).limit(12), setting<CreditPack[]>("credit_packs", []),
  ]);
  return (
    <>
      <PageHeader title="Credits" />
      {checkout === "success" && <div className="mb-5"><Notice tone="good">Thank you. Your credits appear below as soon as Stripe confirms the payment, usually within a minute.</Notice></div>}
      <div className="grid gap-5 lg:grid-cols-[1fr_2fr]">
        <Panel>
          <p className="font-display text-6xl font-bold tabular-nums">{number(credits)}</p>
          <p className="text-soft">credits to spend</p>
          {held > 0 && <p className="mt-2 text-[15px] text-soft">{number(held)} more are reserved for generations that haven&apos;t been accepted yet.</p>}
          <p className="mt-4 text-[15px] text-soft">{plan.name} plan, {subscription.cancel_at_period_end ? "ends" : "next credits"} {date(subscription.current_period_end)}.</p>
          <ButtonLink href="/pricing" className="mt-5 w-full">See plans</ButtonLink>
        </Panel>
        <Panel>
          <h2 className="text-xl font-semibold">Add credits</h2>
          <p className="mt-1 mb-4 text-soft">One payment, no subscription. {!env.stripeSecret && "Payments aren't connected yet."}</p>
          <div className="grid gap-3 sm:grid-cols-3">
            {packs.map((pack) => (
              <div key={pack.id} className="rounded-xl border border-line bg-void/40 p-4">
                <p className="font-display text-2xl font-bold tabular-nums">{number(pack.credits)}</p>
                <p className="mb-4 text-soft">credits for {money(pack.price_cents)}</p>
                <BillingButton body={{ pack: pack.id }} disabled={!env.stripeSecret}>{env.stripeSecret ? "Buy" : "Not on sale yet"}</BillingButton>
              </div>
            ))}
          </div>
        </Panel>
      </div>
      <Panel className="mt-5">
        <h2 className="mb-2 text-xl font-semibold">History</h2>
        <ul className="divide-y divide-line/60">
          {rows?.map((r) => (
            <li key={r.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-3 sm:grid-cols-[8.5rem_1fr_auto_6rem]">
              <span className="hidden sm:block"><Badge tone={TYPES[r.type].tone}>{TYPES[r.type].label}</Badge></span>
              <span className="min-w-0"><span className="block truncate">{r.description}</span><span className="text-sm text-faint">{dateTime(r.created_at)}</span></span>
              <span className={clsx("text-right font-semibold tabular-nums", r.amount > 0 ? "text-good" : "text-ink")}>{r.amount > 0 ? "+" : "−"}{number(Math.abs(r.amount))}</span>
              <span className="hidden text-right text-sm text-faint tabular-nums sm:block">{number(r.balance_after)} left</span>
            </li>
          ))}
        </ul>
        {!rows?.length && <p className="text-soft">No credit activity on this page.</p>}
        {rows?.length === PAGE && <ButtonLink href={`/credits?before=${rows.at(-1)!.id}`} className="mt-4">Older</ButtonLink>}
      </Panel>
      {Boolean(payments?.length) && (
        <Panel className="mt-5">
          <h2 className="mb-2 text-xl font-semibold">Payments</h2>
          <ul className="divide-y divide-line/60">
            {payments!.map((p) => <li key={p.id} className="flex justify-between gap-4 py-3"><span>{p.kind === "credits" ? `${number(p.credits)} credits` : "Subscription"}<span className="block text-sm text-faint">{date(p.created_at)}</span></span><span className="font-semibold">{money(p.amount_cents, p.currency)}</span></li>)}
          </ul>
        </Panel>
      )}
    </>
  );
}
