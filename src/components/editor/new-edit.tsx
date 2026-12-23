"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Field, Panel } from "@/components/ui";
import { Chips } from "@/components/ui/controls";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/client";
import type { AspectRatio } from "@/lib/types";

export function NewEdit() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [aspect, setAspect] = useState<AspectRatio>("16:9");
  const [busy, setBusy] = useState(false);
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { id } = await api<{ id: string }>("/api/projects", { body: { kind: "editor", name: name.trim() || "Untitled edit", aspect } });
      router.push(`/editor/${id}`);
    } catch (error) { toast.error(error); setBusy(false); }
  };
  return (
    <Panel>
      <form onSubmit={create} className="space-y-5">
        <h2 className="text-xl font-semibold">New edit</h2>
        <Field label="Name" htmlFor="edit-name"><input id="edit-name" className="field" maxLength={160} value={name} onChange={(e) => setName(e.target.value)} placeholder="Launch teaser" /></Field>
        <div><p className="mb-1.5 text-sm font-medium">Frame shape</p><Chips<AspectRatio> label="Frame shape" value={aspect} onChange={(a) => a && setAspect(a)} options={[{ value: "16:9", label: "16:9 wide" }, { value: "9:16", label: "9:16 vertical" }, { value: "1:1", label: "1:1 square" }, { value: "4:5", label: "4:5 portrait" }]} /></div>
        <Button type="submit" variant="primary" busy={busy}>Open the editor</Button>
      </form>
    </Panel>
  );
}
