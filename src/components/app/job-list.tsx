"use client";
import { Clapperboard } from "lucide-react";
import { useState } from "react";
import { Badge, ButtonLink, Empty } from "@/components/ui";
import { Modal } from "@/components/ui/controls";
import { JobStage } from "@/components/studio/job-view";
import { useJobs } from "@/components/studio/use-jobs";
import { videoUrl } from "@/lib/client";
import { dateTime } from "@/lib/format";
import { MODE_LABEL, STATUS } from "@/lib/studio";
import type { JobView } from "@/lib/types";

export function JobList({ initial, models }: { initial: JobView[]; models: Record<string, string> }) {
  const { jobs, merge } = useJobs(initial);
  const [open, setOpen] = useState<string | null>(null);
  const current = jobs.find((j) => j.id === open);
  if (!jobs.length) {
    return <Empty icon={<Clapperboard className="size-9" strokeWidth={1.4} />} title="Nothing here yet" action={<ButtonLink href="/studio/text" variant="primary">Open the studio</ButtonLink>}>Your generations will be listed here with their status and cost.</Empty>;
  }
  return (
    <>
      <ul className="divide-y divide-line/70">
        {jobs.map((job) => (
          <li key={job.id}>
            <button type="button" onClick={() => setOpen(job.id)} className="flex w-full items-center gap-4 rounded-lg px-1 py-3 text-left hover:bg-raised/40">
              <span className="aspect-video w-24 shrink-0 overflow-hidden rounded-lg bg-void">{job.video && <video src={`${videoUrl(job.video.id)}#t=0.1`} muted playsInline preload="metadata" className="size-full object-cover" />}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{job.prompt || MODE_LABEL[job.mode]}</span>
                <span className="block truncate text-sm text-faint">{models[job.modelId] ?? job.modelId} · {dateTime(job.createdAt)}</span>
              </span>
              <Badge tone={STATUS[job.status].tone}>{STATUS[job.status].label}</Badge>
            </button>
          </li>
        ))}
      </ul>
      <Modal open={Boolean(current)} onClose={() => setOpen(null)} title={current ? MODE_LABEL[current.mode] : ""} wide>
        {current && <JobStage job={current} modelName={models[current.modelId] ?? current.modelId} onChange={(changed) => { merge(changed); setOpen(changed[0]?.id ?? null); }} />}
      </Modal>
    </>
  );
}
