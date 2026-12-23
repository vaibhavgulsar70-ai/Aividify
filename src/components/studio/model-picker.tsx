"use client";
import clsx from "clsx";
import { ChevronDown, Lock, Plug } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui";
import { Modal } from "@/components/ui/controls";
import type { ModelView } from "@/lib/generation/schema";
import { resolutionLabel } from "@/lib/format";
import type { Mode } from "@/lib/types";

function facts(model: ModelView) {
  const { durations, resolutions, audio } = model.capabilities;
  const length = !durations ? "follows your clip" : "values" in durations ? `${durations.values.join(", ")} s` : `${durations.min} to ${durations.max} s`;
  return [length, resolutions.map(resolutionLabel).join(", "), audio && "audio"].filter(Boolean).join(" · ");
}
const price = (model: ModelView) => `From ${Math.min(...Object.values(model.credits))} credits per second`;

export function ModelPicker({ models, mode, value, onChange }: { models: ModelView[]; mode: Mode; value: ModelView | undefined; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const list = models.filter((m) => m.modes.includes(mode));
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium" id="model-label">Model</p>
      <button type="button" aria-labelledby="model-label" onClick={() => setOpen(true)} className="field flex items-center justify-between gap-3 text-left">
        <span className="min-w-0">
          <span className="block truncate font-semibold">{value?.name ?? "No model for this workflow"}</span>
          {value && <span className={clsx("block truncate text-sm", value.available ? "text-faint" : "text-warn")}>{value.available ? facts(value) : value.reason}</span>}
        </span>
        <ChevronDown className="size-5 shrink-0 text-faint" />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Choose a model" wide>
        {!list.length && <p className="text-soft">No model supports this workflow yet.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          {list.map((m) => (
            <button key={m.id} type="button" aria-pressed={m.id === value?.id} onClick={() => { onChange(m.id); setOpen(false); }}
              className={clsx("rounded-xl border p-4 text-left transition", m.id === value?.id ? "border-violet bg-violet/12" : "border-line bg-void/40 hover:border-[#4a569a]")}>
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-display text-lg font-semibold">{m.name}</span>
                {m.available ? <Badge tone="good">Available</Badge> : <Badge tone="warn">{m.reason?.includes("plan") ? <Lock className="size-3.5" /> : <Plug className="size-3.5" />}{m.reason}</Badge>}
              </span>
              <span className="mt-1 block text-[15px] text-soft">{m.description}</span>
              <span className="mt-2.5 block text-sm text-faint">{facts(m)}</span>
              <span className="block text-sm text-faint">{price(m)}, through {m.provider}</span>
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
}
