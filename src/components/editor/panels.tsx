"use client";
import { ArrowLeft, ArrowRight, Check, Copy, Download, Plug, Plus, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { UploadBox } from "@/components/studio/upload-box";
import { Badge, Button, Field } from "@/components/ui";
import { Chips, Slider, Toggle } from "@/components/ui/controls";
import { toast } from "@/components/ui/toast";
import { assetUrl, videoUrl } from "@/lib/client";
import { clipLength, docDuration, parseCaptions, placeClips, toSrt, TRANSITIONS, type AudioItem, type Clip, type EditorDoc } from "@/lib/editor/model";
import { clock } from "@/lib/format";
import type { AssetView, VideoView } from "@/lib/types";
import type { Change, Selection } from "./editor";

const uid = () => crypto.randomUUID();
export interface PanelProps {
  doc: EditorDoc;
  change: Change;
  select: (s: Selection) => void;
  now: () => number;
}

const COLORS = ["#ffffff", "#05060d", "#ffc05c", "#ff7185", "#37d6a0", "#8fb8ff"];
function ColorPick({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div role="group" aria-label="Color" className="flex flex-wrap items-center gap-2">
      {COLORS.map((c) => <button key={c} type="button" aria-label={c} aria-pressed={value === c} onClick={() => onChange(c)} className="size-8 rounded-full border-2 border-line aria-pressed:border-violet aria-pressed:ring-2 aria-pressed:ring-violet/50" style={{ background: c }} />)}
      <input type="color" aria-label="Custom color" value={value} onChange={(e) => onChange(e.target.value)} className="size-8 rounded bg-transparent" />
    </div>
  );
}

function Time({ label, value, onChange, min = 0, max = 7200 }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft.trim() && Number.isFinite(Number(draft))) onChange(Math.min(Math.max(Number(draft), min), max));
    setDraft(null);
  };
  return (
    <label className="min-w-0 text-sm"><span className="mb-1 block text-soft">{label}</span>
      <input inputMode="decimal" className="field py-1.5 tabular-nums" value={draft ?? value.toFixed(2)} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} />
    </label>
  );
}

export function MediaPanel({ videos, uploads, onUploaded, change, select }: PanelProps & { videos: VideoView[]; uploads: AssetView[]; onUploaded: (a: AssetView) => void }) {
  const add = (source: Clip["source"], name: string, length: number | null) => {
    if (!length) return void toast.error(new Error("This file has no readable length."));
    const id = uid();
    change((d) => ({ ...d, clips: [...d.clips, { id, source, name: name.slice(0, 200), in: 0, out: length, length, volume: 1, transition: { type: "none", duration: 0.5 } }] }));
    select({ kind: "clip", id });
  };
  const files = uploads.filter((a) => a.kind === "video");
  const tile = (key: string, src: string, name: string, length: number | null, onClick: () => void) => (
    <li key={key}>
      <button type="button" onClick={onClick} className="group w-full overflow-hidden rounded-lg border border-line bg-void text-left hover:border-violet">
        <span className="relative block"><video src={`${src}#t=0.1`} muted playsInline preload="metadata" className="aspect-video w-full object-cover" aria-hidden /><span className="absolute right-1.5 bottom-1.5 rounded bg-void/80 px-1.5 text-xs tabular-nums">{clock(length ?? 0)}</span><span className="absolute inset-0 grid place-items-center bg-void/60 opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100"><Plus /></span></span>
        <span className="block truncate px-2 py-1.5 text-[13px]"><span className="sr-only">Add </span>{name}</span>
      </button>
    </li>
  );
  return (
    <div className="space-y-5">
      <UploadBox kind="video" label="Add your own clip" value={null} onChange={(a) => { if (a) { onUploaded(a); add({ type: "asset", id: a.id }, a.name, a.duration); } }} />
      <div>
        <h3 className="mb-2 text-base font-semibold">My creations</h3>
        {videos.length ? <ul className="grid grid-cols-2 gap-2">{videos.map((v) => tile(v.id, videoUrl(v.id), v.title, v.duration, () => add({ type: "video", id: v.id }, v.title, v.duration)))}</ul>
          : <p className="text-[15px] text-soft">Nothing here yet. <Link href="/studio/text" className="text-[#b99bff] underline">Generate a video</Link> or upload a clip.</p>}
      </div>
      {files.length > 0 && <div><h3 className="mb-2 text-base font-semibold">Uploads</h3><ul className="grid grid-cols-2 gap-2">{files.map((a) => tile(a.id, assetUrl(a.id), a.name, a.duration, () => add({ type: "asset", id: a.id }, a.name, a.duration)))}</ul></div>}
    </div>
  );
}

export function TextPanel({ doc, change, select, now }: PanelProps) {
  const add = (patch: { text: string; y: number; size: number; box: boolean }) => {
    const id = uid();
    const start = Math.min(now(), Math.max(docDuration(doc) - 1, 0));
    change((d) => ({ ...d, texts: [...d.texts, { id, start, end: start + 3, x: 0.5, color: "#ffffff", bold: true, ...patch }] }));
    select({ kind: "text", id });
  };
  return (
    <div className="space-y-2">
      <button type="button" className="w-full rounded-xl border border-line bg-void/50 p-4 text-left font-display text-2xl font-bold hover:border-violet" onClick={() => add({ text: "Your title", y: 0.45, size: 0.12, box: false })}>Title</button>
      <button type="button" className="w-full rounded-xl border border-line bg-void/50 p-4 text-left text-lg font-semibold hover:border-violet" onClick={() => add({ text: "A supporting line", y: 0.62, size: 0.06, box: false })}>Subtitle</button>
      <button type="button" className="w-full rounded-xl border border-line bg-void/50 p-4 text-left hover:border-violet" onClick={() => add({ text: "Name, role", y: 0.85, size: 0.05, box: true })}><span className="rounded bg-raised px-2 py-1">Label with background</span></button>
      <p className="pt-1 text-sm text-faint">Text is added at the playhead. Select it on the timeline to change it.</p>
    </div>
  );
}

export function CaptionPanel({ doc, change, select, now, name }: PanelProps & { name: string }) {
  const file = useRef<HTMLInputElement>(null);
  const style = doc.captionStyle;
  const setStyle = (patch: Partial<EditorDoc["captionStyle"]>) => change((d) => ({ ...d, captionStyle: { ...d.captionStyle, ...patch } }), "caption-style");
  const add = () => {
    const id = uid();
    change((d) => ({ ...d, captions: [...d.captions, { id, text: "New caption", start: now(), end: now() + 2 }] }));
    select({ kind: "caption", id });
  };
  const load = async (f?: File) => {
    if (!f) return;
    if (f.size > 2_000_000) return void toast.error(new Error("Caption files can be up to 2 MB."));
    const captions = parseCaptions(await f.text(), uid).slice(0, 1000);
    if (!captions.length) return void toast.error(new Error("No captions found. Use an SRT or VTT file."));
    change((d) => ({ ...d, captions }));
    toast.success(`${captions.length} ${captions.length === 1 ? "caption" : "captions"} added.`);
  };
  const save = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([toSrt(doc.captions)], { type: "application/x-subrip" }));
    a.download = `${name || "captions"}.srt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={add}><Plus className="size-4" />Add at playhead</Button>
        <Button size="sm" onClick={() => file.current?.click()}><Upload className="size-4" />Import SRT or VTT</Button>
        <Button size="sm" disabled={!doc.captions.length} onClick={save}><Download className="size-4" />Export SRT</Button>
        <input ref={file} type="file" accept=".srt,.vtt" aria-label="Caption file" className="hidden" onChange={(e) => { load(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      <div className="space-y-4">
        <Slider label="Size" min={0.03} max={0.12} step={0.005} value={style.size} format={(v) => `${Math.round(v * 100)}%`} onChange={(size) => setStyle({ size })} />
        <Slider label="Height on screen" min={0.1} max={0.95} step={0.01} value={style.y} format={(v) => `${Math.round(v * 100)}%`} onChange={(y) => setStyle({ y })} />
        <ColorPick value={style.color} onChange={(color) => setStyle({ color })} />
        <Toggle label="Dark background" checked={style.box} onChange={(box) => setStyle({ box })} />
      </div>
      <ul className="space-y-1">
        {[...doc.captions].sort((a, b) => a.start - b.start).map((c) => (
          <li key={c.id}><button type="button" onClick={() => select({ kind: "caption", id: c.id })} className="flex w-full gap-3 rounded-lg px-2 py-1.5 text-left text-[15px] hover:bg-raised/60"><span className="shrink-0 text-faint tabular-nums">{clock(c.start)}</span><span className="truncate">{c.text}</span></button></li>
        ))}
      </ul>
    </div>
  );
}

export function AudioPanel({ doc, change, select, now, uploads, onUploaded }: PanelProps & { uploads: AssetView[]; onUploaded: (a: AssetView) => void }) {
  const [role, setRole] = useState<AudioItem["role"]>("music");
  const add = (a: AssetView) => {
    if (!a.duration) return void toast.error(new Error("This file has no readable length."));
    const id = uid();
    const start = role === "music" ? 0 : now();
    const out = role === "music" && docDuration(doc) ? Math.min(a.duration, docDuration(doc)) : a.duration;
    change((d) => ({ ...d, audio: [...d.audio, { id, source: { type: "asset", id: a.id }, name: a.name.slice(0, 200), role, start, in: 0, out, length: a.duration!, volume: role === "music" ? 0.4 : 1, fadeIn: 0, fadeOut: role === "music" ? 1.5 : 0 }] }));
    select({ kind: "audio", id });
  };
  const files = uploads.filter((a) => a.kind === "audio");
  return (
    <div className="space-y-5">
      <Chips label="Add as" value={role} onChange={(r) => r && setRole(r)} options={[{ value: "music", label: "Background music" }, { value: "voiceover", label: "Voiceover" }]} />
      <UploadBox kind="audio" label={role === "music" ? "Upload music" : "Upload a voiceover"} value={null} onChange={(a) => { if (a) { onUploaded(a); add(a); } }} />
      <p className="text-sm text-faint">Only use sound you have the rights to. {role === "voiceover" && "Voiceovers start at the playhead."}</p>
      {files.length > 0 && (
        <div><h3 className="mb-2 text-base font-semibold">Uploaded sound</h3>
          <ul className="space-y-1.5">{files.map((a) => <li key={a.id} className="flex items-center gap-2 rounded-lg bg-void/50 px-3 py-2 text-[15px]"><span className="min-w-0 flex-1 truncate">{a.name}</span><span className="text-sm text-faint tabular-nums">{clock(a.duration ?? 0)}</span><Button size="icon" variant="ghost" aria-label={`Add ${a.name}`} onClick={() => add(a)}><Plus className="size-4" /></Button></li>)}</ul>
        </div>
      )}
    </div>
  );
}

const NATIVE = ["Trim, split, reorder and delete clips", "Dissolve, fade, slide and wipe transitions", "Titles and text overlays", "Captions you type or import (SRT, VTT)", "Music and voiceover from your own files", "Volume, fades and mixing", "Export to MP4 up to 4K, on your device"];
const EXTERNAL = [
  ["Automatic captions", "needs a speech-to-text service"], ["AI voiceover", "needs a text-to-speech service"], ["AI music", "needs a music generation service"],
  ["Stock footage and music library", "needs a licensed media library"], ["Upscaling", "needs an upscaling model from a provider"],
];
export function FeaturesPanel() {
  return (
    <div className="space-y-6">
      <div><h3 className="mb-2 text-base font-semibold">Works in this editor</h3><ul className="space-y-1.5 text-[15px]">{NATIVE.map((n) => <li key={n} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-good" />{n}</li>)}</ul></div>
      <div><h3 className="mb-2 text-base font-semibold">Needs an integration</h3><p className="mb-2 text-[15px] text-soft">Not connected, so these aren&apos;t offered in the editor.</p><ul className="space-y-1.5 text-[15px]">{EXTERNAL.map(([n, why]) => <li key={n} className="flex gap-2"><Plug className="mt-0.5 size-4 shrink-0 text-warn" /><span>{n}<span className="block text-sm text-faint">{why}</span></span></li>)}</ul></div>
    </div>
  );
}

/** Settings for whatever is selected on the timeline. */
export function Inspector({ doc, change, select, selection, failed }: Omit<PanelProps, "now"> & { selection: Selection; failed: (id: string) => boolean }) {
  if (selection?.kind === "clip") {
    const index = doc.clips.findIndex((c) => c.id === selection.id);
    const clip = doc.clips[index];
    if (!clip) return null;
    const set = (patch: Partial<Clip>) => change((d) => ({ ...d, clips: d.clips.map((c) => (c.id === clip.id ? { ...c, ...patch } : c)) }), `clip-${clip.id}-${Object.keys(patch)[0]}`);
    const move = (by: number) => change((d) => { const clips = [...d.clips]; clips.splice(index, 1); clips.splice(index + by, 0, clip); return { ...d, clips }; });
    const overlap = placeClips(doc.clips)[index].overlap;
    return (
      <div className="space-y-5">
        <div><h3 className="truncate text-base font-semibold">{clip.name}</h3><p className="text-sm text-faint">Clip {index + 1} of {doc.clips.length}, {clipLength(clip).toFixed(2)} of {clip.length.toFixed(2)} s used</p></div>
        {failed(clip.id) && <Badge tone="bad">File missing or unreadable</Badge>}
        <div className="grid grid-cols-2 gap-3"><Time label="Trim start" value={clip.in} max={clip.out - 0.2} onChange={(v) => set({ in: v })} /><Time label="Trim end" value={clip.out} min={clip.in + 0.2} max={clip.length} onChange={(v) => set({ out: v })} /></div>
        <Slider label="Volume" value={clip.volume} format={(v) => `${Math.round(v * 100)}%`} onChange={(volume) => set({ volume })} />
        {index > 0 && (
          <div className="space-y-3">
            <p className="text-sm font-medium">How it comes in</p>
            <Chips label="Transition" value={clip.transition.type} onChange={(type) => type && set({ transition: { ...clip.transition, type } })} options={TRANSITIONS.map((t) => ({ value: t.id, label: t.label }))} />
            {clip.transition.type !== "none" && <Slider label="Transition length" min={0.1} max={3} step={0.1} value={clip.transition.duration} format={() => `${overlap.toFixed(1)} s`} onChange={(duration) => set({ transition: { ...clip.transition, duration } })} />}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={!index} onClick={() => move(-1)}><ArrowLeft className="size-4" />Earlier</Button>
          <Button size="sm" disabled={index === doc.clips.length - 1} onClick={() => move(1)}>Later<ArrowRight className="size-4" /></Button>
          <Button size="sm" onClick={() => { const id = uid(); change((d) => ({ ...d, clips: [...d.clips.slice(0, index + 1), { ...clip, id }, ...d.clips.slice(index + 1)] })); select({ kind: "clip", id }); }}><Copy className="size-4" />Duplicate</Button>
          <Button size="sm" variant="danger" onClick={() => { change((d) => ({ ...d, clips: d.clips.filter((c) => c.id !== clip.id) })); select(null); }}><Trash2 className="size-4" />Delete</Button>
        </div>
      </div>
    );
  }
  if (selection?.kind === "text") {
    const t = doc.texts.find((x) => x.id === selection.id);
    if (!t) return null;
    const set = (patch: Partial<typeof t>) => change((d) => ({ ...d, texts: d.texts.map((x) => (x.id === t.id ? { ...x, ...patch } : x)) }), `text-${t.id}-${Object.keys(patch)[0]}`);
    return (
      <div className="space-y-5">
        <Field label="Text" htmlFor="overlay"><textarea id="overlay" rows={3} maxLength={500} className="field" value={t.text} onChange={(e) => set({ text: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3"><Time label="Starts" value={t.start} max={t.end - 0.2} onChange={(start) => set({ start })} /><Time label="Ends" value={t.end} min={t.start + 0.2} onChange={(end) => set({ end })} /></div>
        <Slider label="Size" min={0.03} max={0.3} step={0.005} value={t.size} format={(v) => `${Math.round(v * 100)}%`} onChange={(size) => set({ size })} />
        <Slider label="Left to right" step={0.01} value={t.x} format={(v) => `${Math.round(v * 100)}%`} onChange={(x) => set({ x })} />
        <Slider label="Top to bottom" step={0.01} value={t.y} format={(v) => `${Math.round(v * 100)}%`} onChange={(y) => set({ y })} />
        <ColorPick value={t.color} onChange={(color) => set({ color })} />
        <Toggle label="Bold" checked={t.bold} onChange={(bold) => set({ bold })} /><Toggle label="Dark background" checked={t.box} onChange={(box) => set({ box })} />
        <Button size="sm" variant="danger" onClick={() => { change((d) => ({ ...d, texts: d.texts.filter((x) => x.id !== t.id) })); select(null); }}><Trash2 className="size-4" />Delete</Button>
      </div>
    );
  }
  if (selection?.kind === "caption") {
    const c = doc.captions.find((x) => x.id === selection.id);
    if (!c) return null;
    const set = (patch: Partial<typeof c>) => change((d) => ({ ...d, captions: d.captions.map((x) => (x.id === c.id ? { ...x, ...patch } : x)) }), `caption-${c.id}-${Object.keys(patch)[0]}`);
    return (
      <div className="space-y-5">
        <Field label="Caption" htmlFor="caption"><textarea id="caption" rows={3} maxLength={500} className="field" value={c.text} onChange={(e) => set({ text: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3"><Time label="Starts" value={c.start} max={c.end - 0.2} onChange={(start) => set({ start })} /><Time label="Ends" value={c.end} min={c.start + 0.2} onChange={(end) => set({ end })} /></div>
        <Button size="sm" variant="danger" onClick={() => { change((d) => ({ ...d, captions: d.captions.filter((x) => x.id !== c.id) })); select(null); }}><Trash2 className="size-4" />Delete</Button>
      </div>
    );
  }
  if (selection?.kind === "audio") {
    const a = doc.audio.find((x) => x.id === selection.id);
    if (!a) return null;
    const set = (patch: Partial<AudioItem>) => change((d) => ({ ...d, audio: d.audio.map((x) => (x.id === a.id ? { ...x, ...patch } : x)) }), `audio-${a.id}-${Object.keys(patch)[0]}`);
    return (
      <div className="space-y-5">
        <h3 className="truncate text-base font-semibold">{a.name}</h3>
        {failed(a.id) && <Badge tone="bad">File missing or unreadable</Badge>}
        <Time label="Starts on the timeline" value={a.start} onChange={(start) => set({ start })} />
        <div className="grid grid-cols-2 gap-3"><Time label="Trim start" value={a.in} max={a.out - 0.2} onChange={(v) => set({ in: v })} /><Time label="Trim end" value={a.out} min={a.in + 0.2} max={a.length} onChange={(v) => set({ out: v })} /></div>
        <Slider label="Volume" value={a.volume} format={(v) => `${Math.round(v * 100)}%`} onChange={(volume) => set({ volume })} />
        <Slider label="Fade in" max={10} step={0.1} value={a.fadeIn} format={(v) => `${v.toFixed(1)} s`} onChange={(fadeIn) => set({ fadeIn })} />
        <Slider label="Fade out" max={10} step={0.1} value={a.fadeOut} format={(v) => `${v.toFixed(1)} s`} onChange={(fadeOut) => set({ fadeOut })} />
        <Button size="sm" variant="danger" onClick={() => { change((d) => ({ ...d, audio: d.audio.filter((x) => x.id !== a.id) })); select(null); }}><Trash2 className="size-4" />Delete</Button>
      </div>
    );
  }
  return <p className="text-[15px] text-soft">Select something on the timeline to change it.</p>;
}
