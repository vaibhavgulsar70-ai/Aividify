"use client";
import { Ban, Bookmark, BookmarkCheck, CircleAlert, Download, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, buttonClass } from "@/components/ui";
import { toast } from "@/components/ui/toast";
import { api, videoUrl } from "@/lib/client";
import { clock, resolutionLabel } from "@/lib/format";
import { STATUS } from "@/lib/studio";
import { isActive, type JobView, type VideoView } from "@/lib/types";

const CREDIT_NOTE: Record<JobView["creditState"], (n: number) => string> = {
  held: (n) => `${n} credits reserved, not charged yet`,
  charged: (n) => `${n} credits charged`,
  released: () => "No credits charged",
  refunded: (n) => `${n} credits refunded`,
};

function Elapsed({ since }: { since: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, []);
  return <span className="tabular-nums">{now ? clock((now - new Date(since).getTime()) / 1000) : ""}</span>;
}

/** Live status, using only what the provider reports. No invented percentages. */
export function Progress({ job }: { job: JobView }) {
  const status = STATUS[job.status];
  const known = job.status === "processing" && job.progress ? job.progress : null;
  return (
    <div className="w-full max-w-sm" role="status">
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <span className="font-display text-lg font-semibold">{status.label}</span>
        <span className="text-soft">{known ? `${Math.round(known * 100)}%` : <Elapsed since={job.createdAt} />}</span>
      </div>
      <div className={known ? "h-1.5 overflow-hidden rounded-full bg-line" : "working h-1.5 rounded-full bg-line"}>
        {known && <div className="accent-fill h-full rounded-full transition-[width] duration-700" style={{ width: `${known * 100}%` }} />}
      </div>
      <p className="mt-2.5 text-[15px] text-soft">
        {job.error ?? (job.status === "processing" && job.queuePosition ? `Number ${job.queuePosition} in the provider's queue` : status.detail)}.
      </p>
      <p className="mt-1 text-sm text-faint">{CREDIT_NOTE[job.creditState](job.credits)}. You can leave this page.</p>
    </div>
  );
}

export function useJobActions(onChange: (jobs: JobView[]) => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (name: string, work: () => Promise<void>) => {
    setBusy(name);
    try {
      await work();
    } catch (error) {
      toast.error(error);
    } finally {
      setBusy(null);
    }
  };
  return {
    busy,
    cancel: (job: JobView) => run("cancel", async () => onChange((await api<{ jobs: JobView[] }>(`/api/generations/${job.id}/cancel`, { method: "POST" })).jobs)),
    save: (job: JobView) => run("save", async () => {
      const { video } = await api<{ video: VideoView }>(`/api/videos/${job.video!.id}`, { method: "PATCH", body: { saved: !job.video!.saved } });
      onChange([{ ...job, video }]);
      toast.success(video.saved ? "Saved to My creations." : "Removed from saved.");
    }),
    regenerate: (job: JobView) => run("again", async () => {
      const { jobs } = await api<{ jobs: JobView[] }>("/api/generations", {
        body: {
          workflow: job.workflow, mode: job.mode, modelId: job.modelId, prompt: job.prompt, presets: job.params.presets ?? {}, settings: job.params.settings,
          count: 1, inputAssetId: job.inputAssetId ?? undefined, referenceAssetId: job.referenceAssetId ?? undefined,
          projectId: job.projectId ?? undefined, sceneId: job.sceneId ?? undefined, idempotencyKey: crypto.randomUUID(),
        },
      });
      onChange(jobs);
    }),
  };
}

export function JobStage({ job, modelName, onChange }: { job: JobView; modelName: string; onChange: (jobs: JobView[]) => void }) {
  const { busy, cancel, save, regenerate } = useJobActions(onChange);
  const settings = job.params.settings as { resolution: number; aspect?: string; duration?: number };
  return (
    <div className="flex h-full flex-col">
      <div className="grid min-h-72 flex-1 place-items-center overflow-hidden rounded-xl bg-void p-3">
        {job.video ? (
          <video key={job.video.id} src={videoUrl(job.video.id)} className="max-h-[62vh] w-full rounded-lg object-contain" controls playsInline loop aria-label={job.prompt || "Generated video"} />
        ) : isActive(job.status) ? (
          <Progress job={job} />
        ) : (
          <div className="max-w-md px-4 text-center">
            {job.status === "failed" ? <CircleAlert className="mx-auto size-9 text-bad" /> : <Ban className="mx-auto size-9 text-faint" />}
            <p className="mt-3 text-lg font-semibold">{job.status === "failed" ? "This one didn't work" : STATUS[job.status].label}</p>
            <p className="mt-1.5 text-soft">{job.error ?? "The video file was deleted."}</p>
            <p className="mt-1.5 text-sm text-faint">{CREDIT_NOTE[job.creditState](job.credits)}.</p>
          </div>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {job.video && (
          <>
            <a href={videoUrl(job.video.id, true)} className={buttonClass({ variant: "primary" })}><Download className="size-4" />Download</a>
            <Button busy={busy === "save"} onClick={() => save(job)} aria-pressed={job.video.saved}>
              {job.video.saved ? <BookmarkCheck className="size-4 text-violet" /> : <Bookmark className="size-4" />}{job.video.saved ? "Saved" : "Save to My creations"}
            </Button>
          </>
        )}
        {isActive(job.status) ? (
          ["queued", "processing"].includes(job.status) && <Button busy={busy === "cancel"} onClick={() => cancel(job)}><Ban className="size-4" />Cancel</Button>
        ) : (
          <Button busy={busy === "again"} onClick={() => regenerate(job)}><RotateCcw className="size-4" />{job.video ? "Regenerate" : "Try again"} <span className="text-faint">{job.credits} credits</span></Button>
        )}
      </div>
      <div className="mt-4 flex flex-wrap gap-1.5">
        <Badge tone={STATUS[job.status].tone}>{STATUS[job.status].label}</Badge>
        <Badge>{modelName}</Badge>
        <Badge>{resolutionLabel(settings.resolution)}</Badge>
        {settings.aspect && <Badge>{settings.aspect}</Badge>}
        {settings.duration && <Badge>{settings.duration} s</Badge>}
      </div>
      {job.prompt && <p className="mt-3 line-clamp-3 text-[15px] text-soft">{job.prompt}</p>}
    </div>
  );
}
