import type { Metadata } from "next";
import clsx from "clsx";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { AdminToggle, ModelEditor, PlanEditor, ProviderCard, SettingsForm, ShowcaseManager, TicketCard, UserEditor, type ModelRow, type ProviderRow, type UserRow } from "@/components/admin/controls";
import { DailyChart } from "@/components/admin/daily-chart";
import type { Ticket } from "@/components/app/support";
import { STATUS } from "@/lib/studio";
import { Badge, Button, ButtonLink, Notice, Panel } from "@/components/ui";
import { requireAdminPage } from "@/lib/auth";
import { env } from "@/lib/env";
import { date, dateTime, money, number, resolutionLabel } from "@/lib/format";
import { adminDb } from "@/lib/supabase/admin";
import type { Job, Plan } from "@/lib/types";

export const metadata: Metadata = { title: "Admin" };

const SECTIONS = [["", "Overview"], ["users", "Users"], ["plans", "Plans"], ["providers", "Providers"], ["models", "Models"], ["jobs", "Jobs"], ["errors", "Errors"], ["support", "Support"], ["showcase", "Showcase"], ["settings", "Settings"]] as const;
const PAGE = 40;

function Table({ head, children, empty }: { head: string[]; children: ReactNode[]; empty: string }) {
  if (!children.length) return <Panel><p className="text-soft">{empty}</p></Panel>;
  return (
    <Panel className="overflow-x-auto p-0"><table className="w-full min-w-[44rem] text-left text-[15px]"><thead className="text-sm text-faint"><tr>{head.map((h) => <th key={h} className="px-4 py-3 font-normal">{h}</th>)}</tr></thead><tbody className="divide-y divide-line/60 [&_td]:px-4 [&_td]:py-3 [&_td]:align-top">{children}</tbody></table></Panel>
  );
}
function Pager({ path, page, more, query = "" }: { path: string; page: number; more: boolean; query?: string }) {
  if (!page && !more) return null;
  return <div className="mt-4 flex gap-2">{page > 0 && <ButtonLink href={`/admin/${path}?page=${page - 1}${query}`}>Newer</ButtonLink>}{more && <ButtonLink href={`/admin/${path}?page=${page + 1}${query}`}>Older</ButtonLink>}</div>;
}

async function Overview() {
  const db = adminDb();
  const [{ data }, { data: providers }] = await Promise.all([db.rpc("admin_overview", { p_days: 14 }), db.from("ai_providers").select("id, name, enabled, key_last4")]);
  const connected = (providers ?? []).filter((p) => p.enabled && p.key_last4);
  const revenue = Object.entries(data.revenue as Record<string, number>);
  const done = data.succeeded + data.failed;
  const stats: [string, ReactNode, string][] = [
    ["Users", number(data.users), `${number(data.new_users)} new`], ["Paying customers", number(data.paying), "active in Stripe"],
    ["Payments received", revenue.length ? revenue.map(([c, v]) => money(v, c)).join(" + ") : money(0), "last 14 days"], ["Credits used", number(data.credits_used), "last 14 days, after refunds"],
    ["Generations", number(data.jobs), `${number(data.active)} running now`], ["Success rate", done ? `${Math.round((data.succeeded / done) * 100)}%` : "None yet", `${number(data.failed)} failed`],
  ];
  return (
    <div className="space-y-5">
      {!connected.length && <Notice tone="warn">No AI provider is connected, so nobody can generate video yet. <Link className="underline" href="/admin/providers">Add an API key</Link></Notice>}
      {!env.stripeSecret && <Notice tone="warn">Stripe isn&apos;t connected, so plans and credit packs can&apos;t be bought. See docs/DEPLOYMENT.md.</Notice>}
      {data.open_tickets > 0 && <Notice>{data.open_tickets} support {data.open_tickets === 1 ? "request is" : "requests are"} waiting. <Link className="underline" href="/admin/support">Answer</Link></Notice>}
      <dl className="glass grid grid-cols-2 gap-px overflow-hidden rounded-2xl md:grid-cols-3">{stats.map(([k, v, note]) => <div key={k} className="p-5"><dt className="text-sm text-soft">{k}</dt><dd className="font-display text-3xl font-bold">{v}</dd><dd className="text-sm text-faint">{note}</dd></div>)}</dl>
      <Panel><DailyChart data={data.daily} /></Panel>
      <Table head={["Model", "Generations, 14 days", "Failed"]} empty="No generations in the last 14 days.">{(data.by_model as { model_id: string; jobs: number; failed: number }[]).map((m) => <tr key={m.model_id}><td>{m.model_id}</td><td className="tabular-nums">{number(m.jobs)}</td><td className="tabular-nums">{number(m.failed)}</td></tr>)}</Table>
    </div>
  );
}

async function Users({ page, q, self }: { page: number; q: string; self: string }) {
  const db = adminDb();
  let query = db.from("profiles").select("*, subscriptions (plan_id, status, source), credit_accounts (balance, held)").order("created_at", { ascending: false }).range(page * PAGE, page * PAGE + PAGE);
  // Only plain characters reach the filter, which has its own syntax.
  const term = q.replace(/[^\p{L}\p{N}@._+ -]/gu, "").trim();
  if (term) query = query.or(`email.ilike."%${term}%",full_name.ilike."%${term}%"`);
  const [{ data }, { data: plans }] = await Promise.all([query, db.from("plans").select("id, name").order("sort")]);
  const users = (data ?? []) as UserRow[];
  const name = (id?: string) => plans?.find((p) => p.id === id)?.name ?? id;
  return (
    <>
      <form className="mb-4 flex max-w-md gap-2"><input name="q" aria-label="Search users" defaultValue={q} className="field" placeholder="Name or email" /><Button type="submit">Search</Button></form>
      <Table head={["User", "Plan", "Credits", "Joined", ""]} empty="No users match.">{users.slice(0, PAGE).map((u) => (
        <tr key={u.id}><td><span className="font-medium">{u.full_name || "No name"}</span> {u.role === "admin" && <Badge tone="violet">Admin</Badge>} {u.suspended && <Badge tone="bad">Suspended</Badge>}<span className="block text-sm text-faint">{u.email}</span></td>
          <td>{name(u.subscriptions?.plan_id)}<span className="block text-sm text-faint">{u.subscriptions?.source === "stripe" ? `Stripe, ${u.subscriptions.status}` : u.subscriptions?.source === "manual" ? "Set by an admin" : "Free"}</span></td>
          <td className="tabular-nums">{number(u.credit_accounts?.balance ?? 0)}</td><td>{date(u.created_at)}</td><td className="text-right"><UserEditor user={u} plans={plans ?? []} self={u.id === self} /></td></tr>
      ))}</Table>
      <Pager path="users" page={page} more={users.length > PAGE} query={q ? `&q=${encodeURIComponent(q)}` : ""} />
    </>
  );
}

async function Plans() {
  const db = adminDb();
  const [{ data: plans }, { data: models }] = await Promise.all([db.from("plans").select("*").order("sort"), db.from("ai_models").select("id, name").order("sort")]);
  return <Table head={["Plan", "Price", "Credits", "Limits", "Models", ""]} empty="No plans.">{((plans ?? []) as Plan[]).map((p) => (
    <tr key={p.id}><td className="font-medium">{p.name} {!p.is_active && <Badge>Hidden</Badge>}</td><td>{p.contact_sales ? "By contact" : money(p.price_cents, p.currency)}<span className="block text-sm text-faint">{p.price_cents && !p.contact_sales ? (p.stripe_price_id ? "On sale" : "No Stripe price yet") : ""}</span></td><td className="tabular-nums">{number(p.monthly_credits)}</td>
      <td>{resolutionLabel(p.max_resolution)}, {p.max_duration} s<span className="block text-sm text-faint">{p.daily_generations} a day, {p.max_concurrent_jobs} at once</span></td><td>{p.model_ids ? p.model_ids.length : "All"}</td><td className="text-right"><PlanEditor plan={p} models={models ?? []} /></td></tr>
  ))}</Table>;
}

async function Providers() {
  const { data } = await adminDb().from("ai_providers").select("id, name, enabled, website, key_last4, key_updated_at, last_check_at, last_check_ok, last_check_error").order("id");
  return <div className="grid items-start gap-5 lg:grid-cols-2 xl:grid-cols-3">{(data ?? []).map((p) => <ProviderCard key={p.id} provider={p as ProviderRow} />)}</div>;
}

async function Models() {
  const { data } = await adminDb().from("ai_models").select("*").order("sort");
  return (
    <>
      <p className="mb-4 max-w-[68ch] text-soft">Credit prices are starting values. Compare them with what each provider charges you before you open sign-ups.</p>
      <Table head={["Model", "Credits per second", "In the studio", ""]} empty="No models.">{((data ?? []) as ModelRow[]).map((m) => (
        <tr key={m.id}><td><span className="font-medium">{m.name}</span><span className="block text-sm text-faint">{m.provider_id}, {m.modes.map((x) => x.replaceAll("_", " ")).join(", ")}</span></td><td className="tabular-nums">{Object.entries(m.credits_per_second).map(([r, c]) => `${resolutionLabel(Number(r))}: ${c}`).join("  ·  ")}</td><td className="w-44"><AdminToggle action="model-toggle" id={m.id} enabled={m.enabled} label={m.enabled ? "On" : "Off"} /></td><td className="text-right"><ModelEditor model={m} /></td></tr>
      ))}</Table>
    </>
  );
}

async function Jobs({ page, status }: { page: number; status: string }) {
  const known = Object.keys(STATUS).includes(status) ? status : "";
  let query = adminDb().from("generation_jobs").select("id, status, workflow, model_id, credits_cost, credit_state, attempts, error_code, error_message, provider_request_id, created_at, profiles (email)").order("created_at", { ascending: false }).range(page * PAGE, page * PAGE + PAGE);
  if (known) query = query.eq("status", known);
  const rows = ((await query).data ?? []) as unknown as (Job & { profiles: { email: string } })[];
  return (
    <>
      <nav aria-label="Filter" className="mb-4 flex flex-wrap gap-1.5">{["", ...Object.keys(STATUS)].map((s) => <Link key={s} href={`/admin/jobs${s ? `?status=${s}` : ""}`} aria-current={s === known ? "page" : undefined} className={clsx("rounded-lg border px-3 py-1.5 text-sm", s === known ? "border-violet bg-violet/18" : "border-line text-soft hover:text-ink")}>{s ? STATUS[s as Job["status"]].label : "All"}</Link>)}</nav>
      <Table head={["Started", "User", "Model", "Status", "Credits"]} empty="No generations here.">{rows.slice(0, PAGE).map((j) => (
        <tr key={j.id}><td className="whitespace-nowrap">{dateTime(j.created_at)}<span className="block font-mono text-xs text-faint">{j.id.slice(0, 8)}</span></td><td>{j.profiles.email}</td><td>{j.model_id}<span className="block text-sm text-faint">{j.workflow}</span></td>
          <td className="max-w-md"><Badge tone={STATUS[j.status].tone}>{STATUS[j.status].label}</Badge>{j.error_message && <span className="mt-1 block text-sm text-soft">{j.error_message}</span>}{j.provider_request_id && <span className="mt-1 block font-mono text-xs break-all text-faint">{j.provider_request_id}</span>}</td><td className="tabular-nums">{number(j.credits_cost)}<span className="block text-sm text-faint">{j.credit_state}</span></td></tr>
      ))}</Table>
      <Pager path="jobs" page={page} more={rows.length > PAGE} query={known ? `&status=${known}` : ""} />
    </>
  );
}

async function Errors({ page }: { page: number }) {
  const { data } = await adminDb().from("api_errors").select("*").order("id", { ascending: false }).range(page * PAGE, page * PAGE + PAGE);
  const rows = data ?? [];
  return (
    <>
      <Table head={["Time", "Provider", "Step", "Problem"]} empty="No provider errors recorded.">{rows.slice(0, PAGE).map((e) => <tr key={e.id}><td className="whitespace-nowrap">{dateTime(e.created_at)}</td><td>{e.provider_id}<span className="block text-sm text-faint">{e.model_id}</span></td><td>{e.stage}<span className="block text-sm text-faint">{e.code}{e.http_status ? `, HTTP ${e.http_status}` : ""}</span></td><td className="break-words">{e.message}</td></tr>)}</Table>
      <Pager path="errors" page={page} more={rows.length > PAGE} />
    </>
  );
}

async function Support() {
  const { data } = await adminDb().from("support_tickets").select("id, subject, category, status, updated_at, profiles (email), support_messages (id, body, from_staff, created_at)").order("status").order("updated_at", { ascending: false }).limit(60);
  if (!data?.length) return <Panel><p className="text-soft">No support requests yet.</p></Panel>;
  return <div className="space-y-3">{data.map((t) => <TicketCard key={t.id} ticket={t as Ticket} from={(t.profiles as unknown as { email: string }).email} />)}</div>;
}

async function Showcase({ self }: { self: string }) {
  const db = adminDb();
  const [{ data: items }, { data: videos }] = await Promise.all([db.from("showcase_items").select("id, title, model_name").order("created_at", { ascending: false }), db.from("videos").select("id, title").eq("user_id", self).eq("source", "generated").order("created_at", { ascending: false }).limit(20)]);
  return <ShowcaseManager items={items ?? []} videos={videos ?? []} />;
}

async function Settings() {
  const db = adminDb();
  const [{ data }, { data: log }] = await Promise.all([db.from("platform_settings").select("key, value"), db.from("audit_log").select("id, action, target, created_at, profiles (email)").order("id", { ascending: false }).limit(20)]);
  return (
    <div className="space-y-5">
      <SettingsForm settings={Object.fromEntries((data ?? []).map((s) => [s.key, s.value]))} />
      <h2 className="text-xl font-semibold">Recent admin changes</h2>
      <Table head={["Time", "Admin", "Change", "Target"]} empty="No changes yet.">{(log ?? []).map((l) => <tr key={l.id}><td className="whitespace-nowrap">{dateTime(l.created_at)}</td><td>{(l.profiles as unknown as { email: string } | null)?.email ?? "Deleted account"}</td><td>{l.action.replace("-", " ")}</td><td className="font-mono text-sm break-all">{l.target}</td></tr>)}</Table>
    </div>
  );
}

export default async function AdminPage({ params, searchParams }: { params: Promise<{ section?: string[] }>; searchParams: Promise<{ page?: string; q?: string; status?: string }> }) {
  // Checked on the server for every request. The admin API checks again for each action.
  const admin = await requireAdminPage();
  const { section: path = [] } = await params;
  const section = path[0] ?? "";
  if (path.length > 1 || !SECTIONS.some(([id]) => id === section)) notFound();
  const { page: rawPage, q = "", status = "" } = await searchParams;
  const page = Math.min(Math.max(Number.parseInt(rawPage ?? "0", 10) || 0, 0), 10_000);
  return (
    <>
      <h1 className="text-3xl font-bold">Admin</h1>
      <nav aria-label="Admin sections" className="mt-4 mb-6 flex gap-1 overflow-x-auto border-b border-line/70">{SECTIONS.map(([id, label]) => <Link key={id} href={`/admin${id && `/${id}`}`} aria-current={id === section ? "page" : undefined} className={clsx("shrink-0 border-b-2 px-3 pt-1 pb-2.5", id === section ? "border-violet font-semibold" : "border-transparent text-soft hover:text-ink")}>{label}</Link>)}</nav>
      {section === "" && <Overview />}
      {section === "users" && <Users page={page} q={q} self={admin.id} />}
      {section === "plans" && <Plans />}
      {section === "providers" && <Providers />}
      {section === "models" && <Models />}
      {section === "jobs" && <Jobs page={page} status={status} />}
      {section === "errors" && <Errors page={page} />}
      {section === "support" && <Support />}
      {section === "showcase" && <Showcase self={admin.id} />}
      {section === "settings" && <Settings />}
    </>
  );
}
