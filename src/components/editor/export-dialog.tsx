"use client";
import { Download } from "lucide-react";
import { useRef, useState } from "react";
import { Button, buttonClass, ButtonLink, Notice } from "@/components/ui";
import { Chips, Modal } from "@/components/ui/controls";
import { api, putFile } from "@/lib/client";
import { docDuration, outputSize, type EditorDoc } from "@/lib/editor/model";
import { clock, resolutionLabel } from "@/lib/format";
import type { VideoView } from "@/lib/types";
import type { Change } from "./editor";

type Stage = { name: "setup" } | { name: "working"; share: number; step: string } | { name: "done"; url: string; file: string; saved: "saving" | "yes" | string } | { name: "failed"; message: string };

export function ExportDialog({ open, onClose, doc, change, projectId, name }: { open: boolean; onClose: () => void; doc: EditorDoc; change: Change; projectId: string; name: string }) {
  const [stage, setStage] = useState<Stage>({ name: "setup" });
  const abort = useRef<AbortController | null>(null);
  const size = outputSize(doc.aspect, doc.export.resolution);
  const set = (patch: Partial<EditorDoc["export"]>) => change((d) => ({ ...d, export: { ...d.export, ...patch } }), "export");

  const save = async (blob: Blob, done: Extract<Stage, { name: "done" }>) => {
    try {
      const { id, url } = await api<{ id: string; url: string }>("/api/exports", { body: { mime: blob.type, size: blob.size } });
      await putFile(url, blob, blob.type);
      await api<{ video: VideoView }>(`/api/exports/${id}`, { body: { mime: blob.type, title: name || "Untitled export", projectId } });
      setStage({ ...done, saved: "yes" });
    } catch (error) {
      setStage({ ...done, saved: (error as Error).message });
    }
  };
  const run = async () => {
    abort.current = new AbortController();
    setStage({ name: "working", share: 0, step: "Starting" });
    try {
      const { exportVideo } = await import("@/lib/editor/export");
      const blob = await exportVideo(doc, (share, step) => setStage({ name: "working", share, step }), abort.current.signal);
      const done = { name: "done" as const, url: URL.createObjectURL(blob), file: `${name || "video"}.${blob.type === "video/mp4" ? "mp4" : "webm"}`, saved: "saving" };
      setStage(done);
      await save(blob, done);
    } catch (error) {
      setStage((error as Error).name === "AbortError" ? { name: "setup" } : { name: "failed", message: (error as Error).message });
    }
  };
  const close = () => {
    abort.current?.abort();
    if (stage.name === "done") URL.revokeObjectURL(stage.url);
    setStage({ name: "setup" });
    onClose();
  };

  return (
    <Modal open={open} onClose={close} title="Export video">
      {stage.name === "setup" || stage.name === "failed" ? (
        <div className="space-y-5">
          {stage.name === "failed" && <Notice tone="bad">{stage.message}</Notice>}
          <div><p className="mb-1.5 text-sm font-medium">Resolution</p><Chips label="Resolution" value={doc.export.resolution} onChange={(resolution) => resolution && set({ resolution })} options={([480, 720, 1080, 2160] as const).map((r) => ({ value: r, label: resolutionLabel(r) }))} /></div>
          <div><p className="mb-1.5 text-sm font-medium">Frames per second</p><Chips label="Frames per second" value={doc.export.fps} onChange={(fps) => fps && set({ fps })} options={([24, 30, 60] as const).map((f) => ({ value: f, label: String(f) }))} /></div>
          <p className="text-soft">{clock(docDuration(doc))} at {size.width} × {size.height}. Rendering happens on this device and uses no credits. A small clip exported larger won&apos;t gain detail.</p>
          <Button variant="primary" size="lg" className="w-full" disabled={!doc.clips.length} onClick={run}>{doc.clips.length ? "Export" : "Add a clip first"}</Button>
        </div>
      ) : stage.name === "working" ? (
        <div className="space-y-4">
          <div className="flex justify-between"><span role="status">{stage.step}</span><span className="tabular-nums">{Math.round(stage.share * 100)}%</span></div>
          <div role="progressbar" aria-valuenow={Math.round(stage.share * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Export" className="h-2 overflow-hidden rounded-full bg-line"><div className="accent-fill h-full transition-[width]" style={{ width: `${stage.share * 100}%` }} /></div>
          <p className="text-soft">Keep this tab open and visible until it finishes.</p>
          <Button onClick={() => abort.current?.abort()}>Cancel export</Button>
        </div>
      ) : (
        <div className="space-y-4">
          <video src={stage.url} controls playsInline className="max-h-[45vh] w-full rounded-xl bg-void" />
          {stage.saved === "saving" ? <Notice>Saving a copy to My creations…</Notice> : stage.saved === "yes" ? <Notice tone="good">Saved to My creations.</Notice> : <Notice tone="warn">It couldn&apos;t be saved to My creations: {stage.saved} You can still download it.</Notice>}
          <div className="flex flex-wrap gap-2"><a href={stage.url} download={stage.file} className={buttonClass({ variant: "primary" })}><Download className="size-4" />Download</a>{stage.saved === "yes" && <ButtonLink href="/creations">Open My creations</ButtonLink>}<Button className="ml-auto" onClick={close}>Close</Button></div>
        </div>
      )}
    </Modal>
  );
}
