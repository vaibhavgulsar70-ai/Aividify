"use client";
import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, Field, Panel } from "@/components/ui";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/client";
import { dateTime } from "@/lib/format";

export interface Ticket {
  id: string;
  subject: string;
  category: string;
  status: "open" | "answered" | "closed";
  updated_at: string;
  support_messages: { id: number; body: string; from_staff: boolean; created_at: string }[];
}
export const TICKET_TONE = { open: "warn", answered: "good", closed: "neutral" } as const;

export function Conversation({ messages, staffView }: { messages: Ticket["support_messages"]; staffView?: boolean }) {
  return (
    <ol className="space-y-3">
      {[...messages].sort((a, b) => a.id - b.id).map((m) => (
        <li key={m.id} className={clsx("max-w-[85%] rounded-xl px-4 py-3", m.from_staff === Boolean(staffView) ? "ml-auto bg-violet/16" : "bg-raised")}>
          <p className="break-words whitespace-pre-wrap">{m.body}</p>
          <p className="mt-1 text-sm text-faint">{m.from_staff ? "Aividify team" : staffView ? "Customer" : "You"}, {dateTime(m.created_at)}</p>
        </li>
      ))}
    </ol>
  );
}

export function NewTicket({ topic }: { topic: string }) {
  const router = useRouter();
  const blank = { subject: "", category: topic, body: "" };
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState(false);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/support", { body: form });
      setForm(blank);
      toast.success("Message sent. We'll answer on this page.");
      router.refresh();
    } catch (error) { toast.error(error); }
    setBusy(false);
  };
  return (
    <Panel>
      <form onSubmit={send} className="space-y-5">
        <h2 className="text-xl font-semibold">Contact support</h2>
        <Field label="Topic" htmlFor="category">
          <select id="category" className="field" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            <option value="general">General</option><option value="generation">A generation</option><option value="billing">Billing and plans</option><option value="account">My account</option>
          </select>
        </Field>
        <Field label="Subject" htmlFor="subject"><input id="subject" className="field" required minLength={3} maxLength={160} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} /></Field>
        <Field label="Message" htmlFor="message"><textarea id="message" className="field" rows={6} required maxLength={5000} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></Field>
        <Button type="submit" variant="primary" busy={busy}>Send message</Button>
      </form>
    </Panel>
  );
}

export function TicketList({ tickets }: { tickets: Ticket[] }) {
  const router = useRouter();
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const reply = async (id: string) => {
    setBusy(id);
    try {
      await api(`/api/support/${id}`, { body: { body: replies[id] } });
      setReplies({ ...replies, [id]: "" });
      router.refresh();
    } catch (error) { toast.error(error); }
    setBusy(null);
  };
  return (
    <Panel>
      <h2 className="mb-2 text-xl font-semibold">Your messages</h2>
      {!tickets.length && <p className="text-soft">You haven&apos;t written to us yet.</p>}
      {tickets.map((t) => (
        <details key={t.id} className="border-b border-line/60 last:border-0">
          <summary className="flex list-none items-center justify-between gap-3 py-3.5"><span className="min-w-0 truncate font-medium">{t.subject}</span><Badge tone={TICKET_TONE[t.status]}>{t.status}</Badge></summary>
          <div className="space-y-4 pb-5">
            <Conversation messages={t.support_messages} />
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); reply(t.id); }}>
              <input aria-label="Reply" className="field" required maxLength={5000} value={replies[t.id] ?? ""} onChange={(e) => setReplies({ ...replies, [t.id]: e.target.value })} placeholder="Write a reply" /><Button type="submit" busy={busy === t.id}>Reply</Button>
            </form>
          </div>
        </details>
      ))}
    </Panel>
  );
}
