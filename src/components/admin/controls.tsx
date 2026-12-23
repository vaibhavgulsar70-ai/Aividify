"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { Conversation, TICKET_TONE, type Ticket } from "@/components/app/support";
import { Badge, Button, Field, Notice, Panel } from "@/components/ui";
import { Modal, Toggle } from "@/components/ui/controls";
import { toast } from "@/components/ui/toast";
import { api, videoUrl } from "@/lib/client";
import type { CreditPack } from "@/lib/billing/stripe";
import { dateTime, money, number } from "@/lib/format";
import type { Plan, Profile } from "@/lib/types";

function useAdmin() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (action: string, body: unknown, done?: string) => {
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ ok: boolean; message?: string }>(`/api/admin/${action}`, { body });
      if (done) toast.success(done);
      router.refresh();
      return result;
    } catch (problem) {
      setError((problem as Error).message);
      toast.error(problem);
      return null;
    } finally {
      setBusy(false);
    }
  };
  return { run, busy, error };
}

export function AdminToggle({ action, id, enabled, label, hint }: { action: string; id: string; enabled: boolean; label: string; hint?: string }) {
  const { run, busy } = useAdmin();
  return <Toggle label={label} hint={hint} checked={enabled} disabled={busy} onChange={(v) => run(action, { id, enabled: v }, v ? `${label} is on.` : `${label} is off.`)} />;
}

export interface UserRow extends Profile {
  subscriptions: { plan_id: string; status: string; source: string } | null;
  credit_accounts: { balance: number; held: number } | null;
}
export function UserEditor({ user, plans, self }: { user: UserRow; plans: { id: string; name: string }[]; self: boolean }) {
  const { run, busy } = useAdmin();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [key, setKey] = useState("");
  const [plan, setPlan] = useState(user.subscriptions?.plan_id ?? "free");
  const start = () => { setKey(crypto.randomUUID()); setOpen(true); };
  const credits = async (e: FormEvent) => {
    e.preventDefault();
    if (await run("user-credits", { id: user.id, amount: Number(amount), reason, key }, "Credits updated.")) { setAmount(""); setReason(""); setKey(crypto.randomUUID()); }
  };
  return (
    <>
      <Button size="sm" onClick={start}>Manage</Button>
      <Modal open={open} onClose={() => setOpen(false)} title={user.full_name || user.email}>
        <div className="space-y-7">
          <p className="break-all text-soft">{user.email}</p>
          <form onSubmit={credits} className="space-y-3">
            <h3 className="font-semibold">Credits: {number(user.credit_accounts?.balance ?? 0)}{user.credit_accounts?.held ? `, ${number(user.credit_accounts.held)} reserved` : ""}</h3>
            <div className="grid grid-cols-[7rem_1fr] gap-3">
              <Field label="Amount" htmlFor="amount"><input id="amount" type="number" step={1} required className="field" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="100" /></Field>
              <Field label="Reason, shown to the user" htmlFor="reason"><input id="reason" required minLength={3} maxLength={200} className="field" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Goodwill credit" /></Field>
            </div>
            <p className="text-sm text-faint">Use a minus sign to remove credits.</p>
            <Button type="submit" size="sm" busy={busy}>Apply</Button>
          </form>
          <div className="space-y-3">
            <h3 className="font-semibold">Plan</h3>
            {user.subscriptions?.source === "stripe" ? <p className="text-soft">Paid through Stripe. Change or cancel it in Stripe.</p> : (
              <div className="flex gap-2"><select aria-label="Plan" className="field" value={plan} onChange={(e) => setPlan(e.target.value)}>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select><Button busy={busy} disabled={plan === user.subscriptions?.plan_id} onClick={() => run("user-plan", { id: user.id, plan }, "Plan changed.")}>Change</Button></div>
            )}
          </div>
          {self ? <p className="text-sm text-faint">You can&apos;t change your own role or suspend yourself.</p> : (
            <div className="space-y-2">
              <h3 className="font-semibold">Access</h3>
              <Toggle label="Administrator" hint="Can see and change everything here" checked={user.role === "admin"} disabled={busy} onChange={(v) => run("user-update", { id: user.id, role: v ? "admin" : "user" }, "Role changed.")} />
              <Toggle label="Suspended" hint="Can sign in but can't generate or change anything" checked={user.suspended} disabled={busy} onChange={(v) => run("user-update", { id: user.id, suspended: v }, v ? "User suspended." : "User restored.")} />
            </div>
          )}
        </div>
      </Modal>
    </>
  );
}

export function PlanEditor({ plan, models }: { plan: Plan; models: { id: string; name: string }[] }) {
  const { run, busy, error } = useAdmin();
  const [open, setOpen] = useState(false);
  const [p, setP] = useState(plan);
  const set = (patch: Partial<Plan>) => setP((old) => ({ ...old, ...patch }));
  const amount = (label: string, key: "price_cents" | "monthly_credits" | "daily_generations" | "max_concurrent_jobs" | "max_duration", hint?: string) => (
    <Field label={label} htmlFor={key} hint={hint}><input id={key} type="number" min={0} step={1} required className="field" value={p[key]} onChange={(e) => set({ [key]: Number(e.target.value) })} /></Field>
  );
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const { id, name, tagline, price_cents, monthly_credits, daily_generations, max_concurrent_jobs, max_resolution, max_duration, model_ids, features, stripe_price_id, contact_sales, is_active } = p;
    const body = { id, name, tagline, price_cents, monthly_credits, daily_generations, max_concurrent_jobs, max_resolution, max_duration, model_ids, features: features.map((f) => f.trim()).filter(Boolean), stripe_price_id: stripe_price_id?.trim() || null, contact_sales, is_active };
    if (await run("plan-save", body, "Plan saved.")) setOpen(false);
  };
  return (
    <>
      <Button size="sm" onClick={() => { setP(plan); setOpen(true); }}>Edit</Button>
      <Modal open={open} onClose={() => setOpen(false)} title={`${plan.name} plan`} wide>
        <form onSubmit={save} className="space-y-5">
          {error && <Notice tone="bad">{error}</Notice>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" htmlFor="plan-name"><input id="plan-name" required maxLength={60} className="field" value={p.name} onChange={(e) => set({ name: e.target.value })} /></Field>
            <Field label="Tagline" htmlFor="tagline"><input id="tagline" maxLength={120} className="field" value={p.tagline} onChange={(e) => set({ tagline: e.target.value })} /></Field>
            {amount("Price in cents, per month", "price_cents", `${money(p.price_cents, p.currency)}. The amount charged is set by the Stripe price.`)}
            <Field label="Stripe price id" htmlFor="stripe" hint="Leave empty to take the plan off sale."><input id="stripe" className="field font-mono" placeholder="price_…" value={p.stripe_price_id ?? ""} onChange={(e) => set({ stripe_price_id: e.target.value })} /></Field>
            {amount("Credits per month", "monthly_credits")}{amount("Generations per day", "daily_generations")}{amount("Generations at the same time", "max_concurrent_jobs")}{amount("Longest shot, in seconds", "max_duration")}
            <Field label="Highest resolution" htmlFor="max_res"><select id="max_res" className="field" value={p.max_resolution} onChange={(e) => set({ max_resolution: Number(e.target.value) })}><option value={480}>480p</option><option value={720}>720p</option><option value={1080}>1080p</option><option value={2160}>4K</option></select></Field>
          </div>
          <Toggle label="All models" hint="Includes models you add later" checked={p.model_ids === null} onChange={(all) => set({ model_ids: all ? null : models.map((m) => m.id) })} />
          {p.model_ids && (
            <fieldset className="grid gap-x-4 sm:grid-cols-2"><legend className="mb-1 text-sm font-medium">Models in this plan</legend>
              {models.map((m) => <label key={m.id} className="flex items-center gap-2.5 py-1.5"><input type="checkbox" className="size-4 accent-violet" checked={p.model_ids!.includes(m.id)} onChange={(e) => set({ model_ids: e.target.checked ? [...p.model_ids!, m.id] : p.model_ids!.filter((x) => x !== m.id) })} />{m.name}</label>)}
            </fieldset>
          )}
          <Field label="Selling points, one per line" htmlFor="features"><textarea id="features" rows={5} className="field" value={p.features.join("\n")} onChange={(e) => set({ features: e.target.value.split("\n").slice(0, 12) })} /></Field>
          <Toggle label="Sold through contact" hint="Shows “Contact us” instead of checkout" checked={p.contact_sales} onChange={(contact_sales) => set({ contact_sales })} />
          <Toggle label="Active" hint="Turn off to hide it from new customers" checked={p.is_active} onChange={(is_active) => set({ is_active })} />
          <Button type="submit" variant="primary" busy={busy}>Save plan</Button>
        </form>
      </Modal>
    </>
  );
}

export interface ProviderRow {
  id: string;
  name: string;
  enabled: boolean;
  website: string;
  key_last4: string | null;
  key_updated_at: string | null;
  last_check_at: string | null;
  last_check_ok: boolean | null;
  last_check_error: string | null;
}
export function ProviderCard({ provider: p }: { provider: ProviderRow }) {
  const { run, busy } = useAdmin();
  const [key, setKey] = useState("");
  const has = Boolean(p.key_last4);
  const test = async () => {
    const result = await run("provider-test", { id: p.id });
    if (result?.message) { if (result.ok) toast.success(result.message); else toast.error(new Error(result.message)); }
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (await run("provider-key", { id: p.id, key }, "Key saved and encrypted.")) { setKey(""); await test(); }
  };
  return (
    <Panel className="space-y-5">
      <div className="flex items-center justify-between gap-3"><h2 className="text-xl font-semibold">{p.name}</h2><Badge tone={!has ? "warn" : p.last_check_ok === false ? "bad" : p.last_check_ok ? "good" : "neutral"}>{!has ? "No key" : p.last_check_ok === false ? "Check failed" : p.last_check_ok ? "Connected" : "Not tested"}</Badge></div>
      <div className="text-[15px] text-soft">
        <p>{p.key_last4 ? `Key ending in ${p.key_last4}, added ${dateTime(p.key_updated_at!)}` : "Its models show as unavailable until you add a key."}</p>
        {p.last_check_at && <p className={p.last_check_ok ? "" : "text-bad"}>{p.last_check_ok ? "Key accepted" : p.last_check_error} on {dateTime(p.last_check_at)}</p>}
        {p.website && <a href={p.website} target="_blank" rel="noreferrer" className="text-[#b99bff] underline">Get a key from {p.name}</a>}
      </div>
      <form onSubmit={save} className="flex gap-2"><input type="password" autoComplete="off" aria-label={`${p.name} API key`} required minLength={8} className="field font-mono" placeholder={has ? "Replace the key" : "Paste the API key"} value={key} onChange={(e) => setKey(e.target.value)} /><Button type="submit" busy={busy} disabled={key.length < 8}>Save</Button></form>
      <div className="flex gap-2"><Button size="sm" disabled={!has} busy={busy} onClick={test}>Test key</Button>{p.key_last4 && <Button size="sm" variant="danger" disabled={busy} onClick={() => run("provider-key", { id: p.id, key: null }, "Key removed.")}>Remove key</Button>}</div>
      <AdminToggle action="provider-toggle" id={p.id} enabled={p.enabled} label={`Use ${p.name}`} hint="Off pauses every model from this provider" />
    </Panel>
  );
}

export interface ModelRow {
  id: string;
  provider_id: string;
  name: string;
  description: string;
  modes: string[];
  capabilities: { resolutions: number[] };
  request_map: unknown;
  credits_per_second: Record<string, number>;
  enabled: boolean;
}
export function ModelEditor({ model }: { model: ModelRow }) {
  const { run, busy, error } = useAdmin();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(model.name);
  const [description, setDescription] = useState(model.description);
  const [prices, setPrices] = useState(model.credits_per_second);
  const [raw, setRaw] = useState("");
  const [bad, setBad] = useState<string | null>(null);
  const start = () => { setRaw(JSON.stringify({ modes: model.modes, capabilities: model.capabilities, request_map: model.request_map }, null, 2)); setBad(null); setOpen(true); };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    let advanced: object;
    try { advanced = JSON.parse(raw); setBad(null); } catch (problem) { setBad(`The technical settings aren't valid JSON. ${(problem as Error).message}`); return; }
    if (await run("model-save", { id: model.id, provider_id: model.provider_id, name, description, credits_per_second: prices, ...advanced }, "Model saved.")) setOpen(false);
  };
  return (
    <>
      <Button size="sm" onClick={start}>Edit</Button>
      <Modal open={open} onClose={() => setOpen(false)} title={model.name} wide>
        <form onSubmit={save} className="space-y-5">
          {(bad ?? error) && <Notice tone="bad">{bad ?? error}</Notice>}
          <Field label="Name" htmlFor="model-name"><input id="model-name" required maxLength={80} className="field" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Description" htmlFor="model-description"><textarea id="model-description" rows={2} maxLength={300} className="field" value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
          <div><p className="mb-1.5 text-sm font-medium">Credits per second</p><div className="flex flex-wrap gap-3">{model.capabilities.resolutions.map((r) => <label key={r} className="text-sm text-soft">{r}p<input type="number" min={1} required className="field mt-1 w-28" value={prices[r] ?? ""} onChange={(e) => setPrices({ ...prices, [r]: Number(e.target.value) })} /></label>)}</div></div>
          <Field label="Technical settings" htmlFor="raw" hint="What the model can do, and how our request maps to the provider's. See docs/PROVIDERS.md."><textarea id="raw" rows={14} spellCheck={false} className="field font-mono text-sm" value={raw} onChange={(e) => setRaw(e.target.value)} /></Field>
          <Button type="submit" variant="primary" busy={busy}>Save model</Button>
        </form>
      </Modal>
    </>
  );
}

export function TicketCard({ ticket, from }: { ticket: Ticket; from: string }) {
  const { run, busy } = useAdmin();
  const [body, setBody] = useState("");
  const send = async (e: FormEvent) => { e.preventDefault(); if (await run("ticket-reply", { id: ticket.id, body }, "Reply sent.")) setBody(""); };
  return (
    <details className="glass rounded-2xl px-5" open={ticket.status === "open"}>
      <summary className="flex list-none items-center justify-between gap-3 py-4"><span className="min-w-0"><span className="block truncate font-semibold">{ticket.subject}</span><span className="block truncate text-sm text-faint">{from}, {ticket.category}, {dateTime(ticket.updated_at)}</span></span><Badge tone={TICKET_TONE[ticket.status]}>{ticket.status}</Badge></summary>
      <div className="space-y-4 pb-5">
        <Conversation messages={ticket.support_messages} staffView />
        <form onSubmit={send} className="space-y-3"><textarea aria-label="Reply" rows={3} required maxLength={5000} className="field" value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write a reply" />
          <div className="flex gap-2"><Button type="submit" variant="primary" busy={busy}>Send reply</Button><Button disabled={busy} onClick={() => run("ticket-status", { id: ticket.id, status: ticket.status === "closed" ? "open" : "closed" })}>{ticket.status === "closed" ? "Reopen" : "Close"}</Button></div></form>
      </div>
    </details>
  );
}

export function SettingsForm({ settings }: { settings: Record<string, unknown> }) {
  const { run, busy } = useAdmin();
  const [announcement, setAnnouncement] = useState(String(settings.announcement ?? ""));
  const [timeout, setTimeoutMinutes] = useState(String(settings.job_timeout_minutes ?? 60));
  const [packs, setPacks] = useState((settings.credit_packs ?? []) as CreditPack[]);
  const save = (key: string, value: unknown) => run("setting-save", { key, value }, "Setting saved.");
  const flag = (key: string, label: string, hint: string): ReactNode => <Toggle label={label} hint={hint} checked={settings[key] !== false} disabled={busy} onChange={(v) => save(key, v)} />;
  const setPack = (i: number, patch: Partial<CreditPack>) => setPacks((l) => l.map((p, n) => (n === i ? { ...p, ...patch } : p)));
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <Panel className="space-y-4"><h2 className="text-xl font-semibold">Platform</h2>
        {flag("generation_enabled", "Generation", "Off stops new generations for everyone. Running ones finish.")}
        {flag("signups_enabled", "New accounts", "Off closes registration.")}
        {flag("refund_content_rejections", "Refund safety rejections", "Give credits back when a provider blocks a finished request for its content. Some providers still charge you.")}
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); save("job_timeout_minutes", Number(timeout)); }}><div className="flex-1"><Field label="Give up on a generation after (minutes)" htmlFor="timeout"><input id="timeout" type="number" min={5} max={720} required className="field" value={timeout} onChange={(e) => setTimeoutMinutes(e.target.value)} /></Field></div><Button type="submit" busy={busy}>Save</Button></form>
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); save("announcement", announcement.trim()); }}><Field label="Announcement" htmlFor="announcement" hint="Shown above every app page. Leave empty to hide it."><textarea id="announcement" rows={2} maxLength={300} className="field" value={announcement} onChange={(e) => setAnnouncement(e.target.value)} /></Field><Button type="submit" busy={busy}>Save</Button></form>
      </Panel>
      <Panel className="space-y-4"><h2 className="text-xl font-semibold">Credit packs</h2>
        {packs.map((p, i) => (
          <div key={p.id} className="flex items-end gap-2"><Field label="Credits" htmlFor={`c-${p.id}`}><input id={`c-${p.id}`} type="number" min={1} className="field" value={p.credits} onChange={(e) => setPack(i, { credits: Number(e.target.value) })} /></Field><Field label={`Price in cents (${money(p.price_cents)})`} htmlFor={`p-${p.id}`}><input id={`p-${p.id}`} type="number" min={50} className="field" value={p.price_cents} onChange={(e) => setPack(i, { price_cents: Number(e.target.value) })} /></Field><Button variant="danger" onClick={() => setPacks(packs.filter((x) => x.id !== p.id))}>Remove</Button></div>
        ))}
        <div className="flex gap-2"><Button disabled={packs.length >= 8} onClick={() => setPacks([...packs, { id: `pack-${crypto.randomUUID().slice(0, 8)}`, credits: 1000, price_cents: 1500 }])}>Add a pack</Button><Button variant="primary" busy={busy} onClick={() => save("credit_packs", packs)}>Save packs</Button></div>
      </Panel>
    </div>
  );
}

export function ShowcaseManager({ items, videos }: { items: { id: string; title: string; model_name: string }[]; videos: { id: string; title: string }[] }) {
  const { run, busy } = useAdmin();
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <Panel><h2 className="mb-1 text-xl font-semibold">On the landing page</h2><p className="mb-4 text-soft">Videos here are public.</p>
        {items.length ? <ul className="divide-y divide-line/60">{items.map((i) => <li key={i.id} className="flex items-center justify-between gap-3 py-3"><span className="min-w-0"><span className="block truncate font-medium">{i.title}</span><span className="text-sm text-faint">Made with {i.model_name}</span></span><Button size="sm" variant="danger" disabled={busy} onClick={() => run("showcase-remove", { id: i.id }, "Removed.")}>Remove</Button></li>)}</ul> : <p className="text-soft">Nothing yet. The landing page says examples are on their way.</p>}
      </Panel>
      <Panel><h2 className="mb-1 text-xl font-semibold">Your generated videos</h2><p className="mb-4 text-soft">Only videos you made yourself with a connected model can be shown.</p>
        {videos.length ? <ul className="grid grid-cols-2 gap-3">{videos.map((v) => <li key={v.id} className="overflow-hidden rounded-xl border border-line bg-void"><video src={`${videoUrl(v.id)}#t=0.1`} muted playsInline preload="metadata" className="aspect-video w-full" /><div className="p-3"><p className="mb-2 truncate">{v.title}</p><Button size="sm" disabled={busy} onClick={() => run("showcase-add", { videoId: v.id, title: v.title.slice(0, 100) }, "Now on the landing page.")}>Make public</Button></div></li>)}</ul> : <p className="text-soft">Generate a video first.</p>}
      </Panel>
    </div>
  );
}
