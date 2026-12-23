"use client";
import clsx from "clsx";
import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from ".";

export interface Option<T> {
  value: T;
  label: ReactNode;
  disabled?: boolean;
  title?: string;
}

/** Pick one. With `clearable`, pressing the chosen chip again clears it. */
export function Chips<T extends string | number>({ label, options, value, onChange, clearable }: {
  label: string; options: Option<T>[]; value: T | undefined; onChange: (value: T | undefined) => void; clearable?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button key={o.value} type="button" aria-pressed={active} disabled={o.disabled} title={o.title}
            onClick={() => onChange(active && clearable ? undefined : o.value)}
            className={clsx("min-h-9 rounded-lg border px-3 text-sm transition disabled:opacity-40",
              active ? "border-violet bg-violet/18 text-ink" : "border-line bg-void/40 text-soft hover:border-[#4a569a] hover:text-ink")}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Slider({ label, value, onChange, min = 0, max = 1, step = 0.05, format, low, high }: {
  label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; format?: (v: number) => string; low?: string; high?: string;
}) {
  const id = useId();
  return (
    <div>
      <div className="mb-1 flex justify-between text-sm">
        <label htmlFor={id} className="font-medium">{label}</label>
        <span className="text-faint tabular-nums">{format ? format(value) : value}</span>
      </div>
      <input id={id} type="range" className="h-6 w-full" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      {(low || high) && <div className="flex justify-between text-[13px] text-faint"><span>{low}</span><span>{high}</span></div>}
    </div>
  );
}

export function Toggle({ label, checked, onChange, hint, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className="flex min-h-9 w-full items-center justify-between gap-4 text-left disabled:opacity-45">
      <span className="min-w-0">
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="block text-sm text-faint">{hint}</span>}
      </span>
      <span className={clsx("relative h-6 w-10 shrink-0 rounded-full transition-colors", checked ? "accent-fill" : "bg-line")}>
        <span className={clsx("absolute top-0.5 left-0.5 size-5 rounded-full bg-white transition-transform", checked && "translate-x-4")} />
      </span>
    </button>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog?.open) dialog?.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-label={title}
      className={clsx("m-auto max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-2xl border border-line bg-navy p-0 text-left text-ink backdrop:bg-void/80 backdrop:backdrop-blur-sm", wide ? "max-w-4xl" : "max-w-lg")}>
      {open && (
        <div className="p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2 className="text-xl font-bold">{title}</h2>
            <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose}><X className="size-5" /></Button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function Confirm({ open, onClose, onConfirm, title, action, busy, children }: { open: boolean; onClose: () => void; onConfirm: () => void; title: string; action: string; busy?: boolean; children: ReactNode }) {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <div className="text-soft">{children}</div>
      <div className="mt-6 flex justify-end gap-2">
        <Button onClick={onClose}>Keep it</Button>
        <Button variant="danger" busy={busy} onClick={onConfirm}>{action}</Button>
      </div>
    </Modal>
  );
}
