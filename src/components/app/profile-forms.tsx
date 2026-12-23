"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Field, Notice, Panel } from "@/components/ui";
import { Modal } from "@/components/ui/controls";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/client";

export function ProfileForm({ name, company, email }: { name: string; company: string; email: string }) {
  const router = useRouter();
  const [form, setForm] = useState({ full_name: name, company });
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/profile", { method: "PATCH", body: form });
      toast.success("Profile saved.");
      router.refresh();
    } catch (error) { toast.error(error); }
    setBusy(false);
  };
  return (
    <Panel>
      <form onSubmit={save} className="space-y-5">
        <h2 className="text-xl font-semibold">Your details</h2>
        <Field label="Name" htmlFor="full_name"><input id="full_name" className="field" maxLength={120} autoComplete="name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></Field>
        <Field label="Company or channel" htmlFor="company"><input id="company" className="field" maxLength={120} autoComplete="organization" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} /></Field>
        <Field label="Email" htmlFor="email" hint="Contact support to change your sign-in email."><input id="email" className="field opacity-70" value={email} readOnly /></Field>
        <Button type="submit" variant="primary" busy={busy}>Save changes</Button>
      </form>
    </Panel>
  );
}

export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const remove = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/profile", { method: "DELETE", body: { password } });
      // A full load, so nothing from the old session stays in memory.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      location.assign("/");
    } catch (problem) {
      setError((problem as Error).message);
      setBusy(false);
    }
  };
  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>Delete account</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Delete your account?">
        <form onSubmit={remove} className="space-y-4">
          <p className="text-soft">Your videos, uploads, projects and remaining credits are erased, and any subscription is canceled. This can&apos;t be undone.</p>
          {error && <Notice tone="bad">{error}</Notice>}
          <Field label="Enter your password to confirm" htmlFor="confirm-password"><input id="confirm-password" type="password" className="field" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          <div className="flex justify-end gap-2"><Button onClick={() => setOpen(false)}>Keep my account</Button><Button type="submit" variant="danger" busy={busy}>Delete everything</Button></div>
        </form>
      </Modal>
    </>
  );
}
