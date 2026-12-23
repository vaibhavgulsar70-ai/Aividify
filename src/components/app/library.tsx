"use client";
import { Bookmark, BookmarkCheck, Download, Film, Pencil, ScissorsLineDashed, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, buttonClass, ButtonLink, Empty } from "@/components/ui";
import { Confirm, Modal } from "@/components/ui/controls";
import { toast } from "@/components/ui/toast";
import { api, videoUrl } from "@/lib/client";
import { emptyDoc } from "@/lib/editor/model";
import { clock, date } from "@/lib/format";
import type { VideoView } from "@/lib/types";

export function Library({ initial, models, savedOnly }: { initial: VideoView[]; models: Record<string, string>; savedOnly: boolean }) {
  const router = useRouter();
  const [videos, setVideos] = useState(initial);
  const [open, setOpen] = useState<string | null>(null);
  const [removing, setRemoving] = useState<VideoView | null>(null);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const current = videos.find((v) => v.id === open);

  const act = async (name: string, work: () => Promise<void>) => {
    setBusy(name);
    try { await work(); } catch (error) { toast.error(error); }
    setBusy(null);
  };
  const patch = (video: VideoView, body: { title?: string; saved?: boolean }) => act("patch", async () => {
    const result = await api<{ video: VideoView }>(`/api/videos/${video.id}`, { method: "PATCH", body });
    setVideos((l) => l.map((v) => (v.id === video.id ? { ...result.video, modelId: v.modelId } : v)));
    toast.success(body.title ? "Renamed." : result.video.saved ? "Saved." : "Removed from saved.");
  });
  const edit = (video: VideoView) => act("edit", async () => {
    const ratio = (video.width ?? 16) / (video.height ?? 9);
    const aspect = ([["9:16", 9 / 16], ["4:5", 4 / 5], ["1:1", 1], ["16:9", 16 / 9]] as const).reduce((a, b) => (Math.abs(b[1] - ratio) < Math.abs(a[1] - ratio) ? b : a))[0];
    const { id } = await api<{ id: string }>("/api/projects", { body: { kind: "editor", name: video.title, aspect } });
    const length = video.duration ?? 5;
    const doc = emptyDoc(aspect);
    doc.clips.push({ id: crypto.randomUUID(), source: { type: "video", id: video.id }, name: video.title, in: 0, out: length, length, volume: 1, transition: { type: "none", duration: 0.5 } });
    await api(`/api/projects/${id}`, { method: "PATCH", body: { data: doc } });
    router.push(`/editor/${id}`);
  });
  const remove = () => act("remove", async () => {
    await api(`/api/videos/${removing!.id}`, { method: "DELETE" });
    setVideos((l) => l.filter((v) => v.id !== removing!.id));
    setRemoving(null);
    setOpen(null);
    toast.success("Video deleted.");
  });

  const shown = savedOnly ? videos.filter((v) => v.saved) : videos;
  if (!shown.length) {
    return <Empty icon={<Film className="size-9" strokeWidth={1.4} />} title={savedOnly ? "No saved videos yet" : "No videos yet"} action={<ButtonLink href="/studio/text" variant="primary">Make a video</ButtonLink>}>
      {savedOnly ? "Press “Save to My creations” on a video you like, and it will stay here." : "Finished generations and editor exports are kept here, visible only to you."}
    </Empty>;
  }
  return (
    <>
      <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
        {shown.map((v) => (
          <li key={v.id} className="glass overflow-hidden rounded-2xl">
            <button type="button" onClick={() => { setOpen(v.id); setTitle(v.title); }} className="block w-full text-left">
              <video src={`${videoUrl(v.id)}#t=0.1`} muted playsInline preload="metadata" className="aspect-video w-full bg-void object-contain" aria-hidden
                onMouseEnter={(e) => e.currentTarget.play().catch(() => undefined)} onMouseLeave={(e) => { e.currentTarget.pause(); e.currentTarget.currentTime = 0.1; }} />
              <span className="block px-4 py-3">
                <span className="flex items-center gap-1.5"><span className="truncate font-medium">{v.title}</span>{v.saved && <BookmarkCheck className="size-4 shrink-0 text-violet" aria-label="Saved" />}</span>
                <span className="block truncate text-sm text-faint">{v.duration ? `${clock(v.duration)} · ` : ""}{v.source === "export" ? "Editor export" : (models[v.modelId ?? ""] ?? v.modelId ?? "Generated")} · {date(v.createdAt)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Modal open={Boolean(current)} onClose={() => setOpen(null)} title={current?.title ?? ""} wide>
        {current && (
          <div className="space-y-4">
            <video src={videoUrl(current.id)} controls autoPlay playsInline loop className="max-h-[58vh] w-full rounded-xl bg-void" />
            <div className="flex flex-wrap gap-2">
              <a href={videoUrl(current.id, true)} className={buttonClass({ variant: "primary" })}><Download className="size-4" />Download</a>
              <Button busy={busy === "edit"} onClick={() => edit(current)}><ScissorsLineDashed className="size-4" />Edit</Button>
              <Button aria-pressed={current.saved} onClick={() => patch(current, { saved: !current.saved })}>{current.saved ? <BookmarkCheck className="size-4 text-violet" /> : <Bookmark className="size-4" />}{current.saved ? "Saved" : "Save"}</Button>
              <Button variant="danger" className="ml-auto" onClick={() => setRemoving(current)}><Trash2 className="size-4" />Delete</Button>
            </div>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); patch(current, { title }); }}>
              <input aria-label="Video title" className="field" maxLength={160} required value={title} onChange={(e) => setTitle(e.target.value)} />
              <Button type="submit" disabled={!title.trim() || title === current.title}><Pencil className="size-4" />Rename</Button>
            </form>
            <div className="flex flex-wrap gap-1.5">
              {current.width && <Badge>{current.width} × {current.height}</Badge>}{current.duration && <Badge>{current.duration.toFixed(1)} s</Badge>}<Badge>{current.mime.replace("video/", "").toUpperCase()}</Badge>
            </div>
          </div>
        )}
      </Modal>
      <Confirm open={Boolean(removing)} onClose={() => setRemoving(null)} onConfirm={remove} busy={busy === "remove"} title="Delete this video?" action="Delete video">
        The file is erased for good. Editor projects that use it will show a missing clip.
      </Confirm>
    </>
  );
}
