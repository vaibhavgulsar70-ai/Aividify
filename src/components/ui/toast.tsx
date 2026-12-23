"use client";
import clsx from "clsx";
import { CircleAlert, CircleCheck } from "lucide-react";
import { useEffect, useState } from "react";

interface Toast {
  id: number;
  tone: "good" | "bad";
  text: string;
}
let push: ((t: Omit<Toast, "id">) => void) | undefined;
export const toast = {
  success: (text: string) => push?.({ tone: "good", text }),
  error: (error: unknown) => push?.({ tone: "bad", text: error instanceof Error ? error.message : String(error) }),
};

export function Toaster() {
  const [items, setItems] = useState<Toast[]>([]);
  useEffect(() => {
    let n = 0;
    push = (t) => {
      const id = ++n;
      setItems((list) => [...list.slice(-2), { ...t, id }]);
      setTimeout(() => setItems((list) => list.filter((i) => i.id !== id)), t.tone === "bad" ? 8000 : 4000);
    };
    return () => { push = undefined; };
  }, []);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-center gap-2 sm:items-end">
      {items.map((t) => (
        <div key={t.id} className="pointer-events-auto flex max-w-md animate-rise items-start gap-3 rounded-xl border border-line bg-panel px-4 py-3 text-[15px] shadow-2xl">
          {t.tone === "good" ? <CircleCheck className="mt-0.5 size-5 shrink-0 text-good" /> : <CircleAlert className="mt-0.5 size-5 shrink-0 text-bad" />}
          <span className={clsx("min-w-0 break-words")}>{t.text}</span>
        </div>
      ))}
    </div>
  );
}
