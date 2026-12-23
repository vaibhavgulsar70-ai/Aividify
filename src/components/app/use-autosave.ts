"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "@/components/ui/toast";

export type SaveState = "saved" | "saving" | "unsaved" | "error";

/** Saves `value` shortly after it stops changing. `flush` saves at once and resolves when it is stored. */
export function useAutosave<T>(value: T, save: (value: T) => Promise<unknown>, delay = 1200) {
  const [state, setState] = useState<SaveState>("saved");
  const stored = useRef(value);
  const latest = useRef(value);
  const saver = useRef(save);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => { latest.current = value; saver.current = save; });

  const flush = useCallback(() => {
    chain.current = chain.current.catch(() => undefined).then(async () => {
      const next = latest.current;
      if (next === stored.current) return;
      setState("saving");
      try {
        await saver.current(next);
        stored.current = next;
        setState(latest.current === next ? "saved" : "unsaved");
      } catch (error) {
        setState("error");
        toast.error(error);
        throw error;
      }
    });
    return chain.current;
  }, []);

  useEffect(() => {
    if (value === stored.current) return;
    const timer = setTimeout(() => { setState((s) => (s === "saving" ? s : "unsaved")); flush().catch(() => undefined); }, delay);
    return () => clearTimeout(timer);
  }, [value, delay, flush]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (latest.current !== stored.current) e.preventDefault(); };
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, []);
  return { state, flush };
}

export const SAVE_LABEL: Record<SaveState, string> = { saved: "All changes saved", saving: "Saving…", unsaved: "Unsaved changes", error: "Couldn't save. We'll retry when you make a change." };
