"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { isActive, type JobView } from "@/lib/types";

/** Keeps a list of jobs current while any of them is running. */
export function useJobs(initial: JobView[]) {
  const router = useRouter();
  const [jobs, setJobs] = useState(initial);
  const latest = useRef(jobs);
  useEffect(() => { latest.current = jobs; }, [jobs]);

  const merge = useCallback((incoming: JobView[]) => {
    setJobs((list) => {
      const map = new Map(list.map((j) => [j.id, j]));
      for (const job of incoming) map.set(job.id, job);
      return [...map.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    });
  }, []);

  const running = jobs.some((j) => isActive(j.status));
  useEffect(() => {
    if (!running) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;
    const tick = async () => {
      const ids = latest.current.filter((j) => isActive(j.status)).map((j) => j.id).slice(0, 50);
      if (ids.length && !document.hidden) {
        try {
          const { jobs: fresh } = await api<{ jobs: JobView[] }>(`/api/generations?ids=${ids.join(",")}`);
          failures = 0;
          if (stopped) return;
          merge(fresh);
          // Credits change when a job is accepted, refunded or finished: refresh the balance in the sidebar.
          if (fresh.some((f) => latest.current.find((j) => j.id === f.id)?.creditState !== f.creditState || !isActive(f.status))) router.refresh();
        } catch {
          failures++;
        }
      }
      if (!stopped) timer = setTimeout(tick, Math.min(3000 * 2 ** failures, 30_000));
    };
    timer = setTimeout(tick, 1500);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [running, merge, router]);

  return { jobs, merge, setJobs };
}
