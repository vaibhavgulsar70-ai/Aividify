"use client";
import clsx from "clsx";
import { AudioLines, Captions, Film, LoaderCircle, Pause, Play, Plug, Redo2, Scissors, SkipBack, Type, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SAVE_LABEL, useAutosave } from "@/components/app/use-autosave";
import { Button } from "@/components/ui";
import { Chips } from "@/components/ui/controls";
import { api } from "@/lib/client";
import { docDuration, outputSize, splitClip, type EditorDoc } from "@/lib/editor/model";
import { Player } from "@/lib/editor/player";
import type { AssetView, VideoView } from "@/lib/types";
import { ExportDialog } from "./export-dialog";
import { AudioPanel, CaptionPanel, FeaturesPanel, Inspector, MediaPanel, TextPanel } from "./panels";
import { Timeline } from "./timeline";

export type Selection = { kind: "clip" | "text" | "caption" | "audio"; id: string } | null;
/** Edits the document. Edits in a row with the same `group` undo together. */
export type Change = (edit: (doc: EditorDoc) => EditorDoc, group?: string) => void;

const TABS = [["media", "Media", Film], ["text", "Text", Type], ["captions", "Captions", Captions], ["audio", "Audio", AudioLines], ["features", "Features", Plug]] as const;
const time = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;

interface History {
  doc: EditorDoc;
  past: EditorDoc[];
  future: EditorDoc[];
  group?: string;
}

export function Editor({ projectId, initialName, initialDoc, videos, initialUploads }: { projectId: string; initialName: string; initialDoc: EditorDoc; videos: VideoView[]; initialUploads: AssetView[] }) {
  const [name, setName] = useState(initialName);
  const [history, setHistory] = useState<History>({ doc: initialDoc, past: [], future: [] });
  const { doc } = history;
  const [uploads, setUploads] = useState(initialUploads);
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("media");
  const [selection, setSelection] = useState<Selection>(null);
  const [scale, setScale] = useState(60);
  const [exporting, setExporting] = useState(false);
  const [player, setPlayer] = useState<Player | null>(null);
  const [transport, setTransport] = useState({ playing: false, waiting: false, time: "0:00.0" });
  const canvas = useRef<HTMLCanvasElement>(null);

  const change = useCallback<Change>((edit, group) => setHistory((h) => {
    const next = edit(h.doc);
    if (next === h.doc) return h;
    return { doc: next, past: group && group === h.group ? h.past : [...h.past.slice(-99), h.doc], future: [], group };
  }), []);
  const undo = useCallback(() => setHistory((h) => (h.past.length ? { doc: h.past.at(-1)!, past: h.past.slice(0, -1), future: [h.doc, ...h.future] } : h)), []);
  const redo = useCallback(() => setHistory((h) => (h.future.length ? { doc: h.future[0], past: [...h.past, h.doc], future: h.future.slice(1) } : h)), []);
  const select = useCallback((s: Selection) => { setSelection(s); }, []);

  const saved = useMemo(() => ({ name: name.trim() || "Untitled edit", data: doc }), [name, doc]);
  const { state: saveState } = useAutosave(saved, (body) => api(`/api/projects/${projectId}`, { method: "PATCH", body }));

  useEffect(() => {
    const p = new Player(canvas.current!, initialDoc);
    p.onChange = () => setTransport((old) => {
      const next = { playing: p.playing, waiting: p.waiting, time: time(p.time) };
      return old.playing === next.playing && old.waiting === next.waiting && old.time === next.time ? old : next;
    });
    setPlayer(p);
    return () => p.destroy();
  }, [initialDoc]);
  useEffect(() => { player?.setDoc(doc); }, [player, doc]);

  const split = useCallback(() => { if (player) change((d) => splitClip(d, player.time, crypto.randomUUID())); }, [player, change]);
  const remove = useCallback(() => {
    if (!selection) return;
    const key = ({ clip: "clips", text: "texts", caption: "captions", audio: "audio" } as const)[selection.kind];
    change((d) => ({ ...d, [key]: (d[key] as { id: string }[]).filter((x) => x.id !== selection.id) }));
    setSelection(null);
  }, [selection, change]);
  const toggle = useCallback(() => (player?.playing ? player.pause() : player?.play()), [player]);

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (exporting || target.closest("input:not([type=range]), textarea, select, dialog")) return;
      const command = e.metaKey || e.ctrlKey;
      if (command && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (command && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); }
      else if (command) return;
      else if (e.key === " " && !target.closest("button, a, summary")) { e.preventDefault(); toggle(); }
      else if (e.key.toLowerCase() === "s") split();
      else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); remove(); }
      else if (player && e.key === "ArrowLeft" && target.getAttribute("type") !== "range") player.seek(player.time - (e.shiftKey ? 1 : 1 / 30));
      else if (player && e.key === "ArrowRight" && target.getAttribute("type") !== "range") player.seek(player.time + (e.shiftKey ? 1 : 1 / 30));
    };
    addEventListener("keydown", keys);
    return () => removeEventListener("keydown", keys);
  }, [exporting, player, redo, undo, toggle, split, remove]);

  const frame = outputSize(doc.aspect, 720);
  const panel = { doc, change, select, now: () => player?.time ?? 0 };
  const addUpload = (a: AssetView) => setUploads((l) => [a, ...l]);

  return (
    <div>
      <header className="mb-4 flex flex-wrap items-center gap-3">
        <input aria-label="Project name" value={name} maxLength={160} onChange={(e) => setName(e.target.value)} className="min-w-0 flex-1 basis-48 rounded-lg border border-transparent bg-transparent px-2 py-1 font-display text-2xl font-bold hover:border-line focus:border-violet" />
        <span role="status" className="text-sm text-faint">{SAVE_LABEL[saveState]}</span>
        <Button size="icon" variant="ghost" aria-label="Undo" disabled={!history.past.length} onClick={undo}><Undo2 className="size-5" /></Button>
        <Button size="icon" variant="ghost" aria-label="Redo" disabled={!history.future.length} onClick={redo}><Redo2 className="size-5" /></Button>
        <Button variant="primary" onClick={() => { player?.pause(); setExporting(true); }}>Export</Button>
      </header>

      <div className="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)] xl:grid-cols-[20rem_minmax(0,1fr)_18rem]">
        <section aria-label="Preview" className="order-first min-w-0 lg:order-2">
          <div className="grid h-[42vh] min-h-64 place-items-center overflow-hidden rounded-2xl border border-line/60 bg-black lg:h-[54vh]">
            <canvas ref={canvas} width={frame.width} height={frame.height} aria-label="Video preview" role="img" className={clsx("max-h-full max-w-full", !doc.clips.length && "hidden")} style={{ aspectRatio: `${frame.width} / ${frame.height}`, height: "100%", width: "auto", objectFit: "contain" }} />
            {!doc.clips.length && <p className="px-6 text-center text-soft">Add a clip from Media to start your edit.</p>}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <Button size="icon" variant="ghost" aria-label="Go to start" onClick={() => player?.seek(0)}><SkipBack className="size-5" /></Button>
            <Button size="icon" variant="primary" aria-label={transport.playing ? "Pause" : "Play"} disabled={!doc.clips.length} onClick={toggle}>{transport.playing ? (transport.waiting ? <LoaderCircle className="size-5 animate-spin" /> : <Pause className="size-5" />) : <Play className="size-5" />}</Button>
            <span className="w-32 text-center tabular-nums">{transport.time} <span className="text-faint">/ {time(docDuration(doc))}</span></span>
            <Chips<EditorDoc["aspect"]> label="Frame shape" value={doc.aspect} onChange={(aspect) => aspect && change((d) => ({ ...d, aspect }))} options={(["16:9", "9:16", "1:1", "4:5"] as const).map((a) => ({ value: a, label: a }))} />
          </div>
        </section>

        <section aria-label="Add to video" className="glass flex max-h-[62vh] min-w-0 flex-col rounded-2xl lg:order-1">
          <div role="tablist" aria-label="Panels" className="grid grid-cols-5 border-b border-line/70">
            {TABS.map(([id, label, Icon]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={clsx("flex flex-col items-center gap-1 border-b-2 py-2.5 text-xs", tab === id ? "border-violet text-ink" : "border-transparent text-faint hover:text-ink")}><Icon className="size-[18px]" />{label}</button>
            ))}
          </div>
          <div role="tabpanel" className="overflow-y-auto p-4">
            {tab === "media" && <MediaPanel {...panel} videos={videos} uploads={uploads} onUploaded={addUpload} />}
            {tab === "text" && <TextPanel {...panel} />}
            {tab === "captions" && <CaptionPanel {...panel} name={name} />}
            {tab === "audio" && <AudioPanel {...panel} uploads={uploads} onUploaded={addUpload} />}
            {tab === "features" && <FeaturesPanel />}
          </div>
        </section>

        <section aria-label="Selected item" className="glass max-h-[62vh] min-w-0 overflow-y-auto rounded-2xl p-4 lg:order-3 lg:col-span-2 xl:col-span-1">
          <Inspector key={selection?.id} doc={doc} change={change} select={select} selection={selection} failed={(id) => player?.failed(id) ?? false} />
        </section>
      </div>

      <section aria-label="Timeline" className="mt-4 rounded-2xl border border-line/70 bg-navy/80">
        <div className="flex items-center gap-1 px-3 py-2">
          <Button size="sm" disabled={!doc.clips.length} onClick={split} title="S"><Scissors className="size-4" />Split at playhead</Button>
          <span className="ml-3 hidden text-sm text-faint md:inline">Drag to move, pull the ends to trim. Space plays, S splits, Delete removes.</span>
          <span className="ml-auto flex"><Button size="icon" variant="ghost" aria-label="Zoom out" disabled={scale <= 8} onClick={() => setScale((s) => s / 1.5)}><ZoomOut className="size-5" /></Button><Button size="icon" variant="ghost" aria-label="Zoom in" disabled={scale >= 300} onClick={() => setScale((s) => s * 1.5)}><ZoomIn className="size-5" /></Button></span>
        </div>
        <Timeline doc={doc} change={change} player={player} selection={selection} onSelect={select} scale={scale} />
      </section>
      <ExportDialog open={exporting} onClose={() => setExporting(false)} doc={doc} change={change} projectId={projectId} name={name} />
    </div>
  );
}
