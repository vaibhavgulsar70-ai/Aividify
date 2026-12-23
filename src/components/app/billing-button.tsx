"use client";
import { useState } from "react";
import { Button } from "@/components/ui";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/client";

/** Opens Stripe's own checkout or billing portal. Card details never touch this app. */
export function BillingButton({ body, portal, children, primary, disabled }: { body?: { plan: string } | { pack: string }; portal?: boolean; children: React.ReactNode; primary?: boolean; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      const { url } = await api<{ url: string }>(portal ? "/api/billing/portal" : "/api/billing/checkout", { method: "POST", body: body ?? {} });
      location.assign(url);
    } catch (error) {
      toast.error(error);
      setBusy(false);
    }
  };
  return <Button className="w-full" variant={primary ? "primary" : "secondary"} busy={busy} disabled={disabled} onClick={go}>{children}</Button>;
}
