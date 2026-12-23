"use client";
import clsx from "clsx";
import { AudioLines, Captions, Film, Type } from "lucide-react";
import { useEffect, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { clipLength, docDuration, placeClips, type EditorDoc } from "@/lib/editor/model";
import type { Player } from "@/lib/editor/player";
import { clock } from "@/lib/format";
import type { Change, Selection } from "./editor";

const MIN = 0.2;
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

function Item({ left, width, selected, tone, label, onPick, onDrag, onTrim, children }: {
  left: number; width: number; selected: boolean; tone: string; label: string; onPick: () => void;
  onDrag: (dx: number, start: boolean) => void; onTrim: (side: "in" | "out", dx: number, start: boolean) => void; children: ReactNode;
}) {
  const drag = (run: (dx: number, start: boolean) => void) => (e: PointerEvent<HTMLElement>) => {
    if (e.button) return;
    e.stopPropagation();
    onPick();
    const target = e.currentTarget;
    const origin = e.clientX;
    let moved = false;
    target.setPointerCapture(e.pointerId);
    const move = (ev: globalThis.PointerEvent) => {
      const dx = ev.clientX - origin;
      if (!moved && Math.abs(dx) < 3) return;
      run(dx, !moved);
      moved = true;
    };
    const stop = () => { target.removeEventListener("pointermove", move); target.removeEventListener("pointerup", stop); target.removeEventListener("pointercancel", stop); };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", stop);
    target.addEventListener("pointercancel", stop);
  };
  return (
    <div className={clsx("absolute inset-y-1 overflow-hidden rounded-lg border text-[13px]", tone, selected ? "z-10 border-white ring-1 ring-white" : "border-white/15")} style={{ left, width: Math.max(width - 1, 4) }}>
      <button type="button" aria-pressed={selected} aria-label={label} onClick={onPick} onPointerDown={drag(onDrag)} className="absolute inset-0 flex touch-none items-center gap-1.5 overflow-hidden px-3 text-left whitespace-nowrap active:cursor-grabbing">{children}</button>
      <span aria-hidden onPointerDown={drag((dx, s) => onTrim("in", dx, s))} className="absolute inset-y-0 left-0 w-2 cursor-ew-resize touch-none bg-white/25 hover:bg-white/60" />
      <span aria-hidden onPointerDown={drag((dx, s) => onTrim("out", dx, s))} className="absolute inset-y-0 right-0 w-2 cursor-ew-resize touch-none bg-white/25 hover:bg-white/60" />
    </div>
  );
}

function Track({ icon, name, height, children }: { icon: ReactNode; name: string; height: string; children: ReactNode }) {
  return (
    <div className={clsx("relative border-t border-line/60", height)}>
      <span className="sticky left-0 z-20 flex h-full w-11 items-center justify-center bg-navy/95 text-faint" title={name}>{icon}<span className="sr-only">{name}</span></span>
      <div className="absolute inset-y-0 right-0 left-11">{children}</div>
    </div>
  );
}

export function Timeline({ doc, change, player, selection, onSelect, scale }: {
  doc: EditorDoc; change: Change; player: Player | null; selection: Selection; onSelect: (s: Selection) => void; scale: number;
}) {
  const head = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const duration = docDuration(doc);
  const placed = placeClips(doc.clips);
  const span = Math.max(duration, ...doc.audio.map((a) => a.start + a.out - a.in), ...doc.captions.map((c) => c.end), ...doc.texts.map((t) => t.end), 10) + 2;

  // The playhead moves every frame, so it is placed directly instead of through React.
  useEffect(() => {
    if (!player) return;
    let raf = 0;
    const follow = () => {
      raf = requestAnimationFrame(follow);
      const x = player.time * scale;
      if (head.current) {
        head.current.style.transform = `translateX(${x}px)`;
        head.current.setAttribute("aria-valuenow", player.time.toFixed(2));
      }
      const box = scroller.current;
      if (box && player.playing && (x - box.scrollLeft > box.clientWidth - 120 || x < box.scrollLeft)) box.scrollLeft = x - 60;
    };
    follow();
    return () => cancelAnimationFrame(raf);
  }, [player, scale]);

  const scrub = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget;
    const to = (x: number) => player?.seek((x - box.getBoundingClientRect().left) / scale);
    to(e.clientX);
    box.setPointerCapture(e.pointerId);
    const move = (ev: globalThis.PointerEvent) => to(ev.clientX);
    const stop = () => { box.removeEventListener("pointermove", move); box.removeEventListener("pointerup", stop); box.removeEventListener("pointercancel", stop); };
    box.addEventListener("pointermove", move);
    box.addEventListener("pointerup", stop);
    box.addEventListener("pointercancel", stop);
  };
  const keys = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1 / 30, ArrowRight: 1 / 30, PageUp: 1, PageDown: -1 }[e.key];
    if (step && player) { e.preventDefault(); e.stopPropagation(); player.seek(player.time + step); }
  };

  /** Each drag is worked out from the document as it was when the drag began. */
  const base = useRef(doc);
  const begin = (start: boolean) => { if (start) base.current = doc; return base.current; };

  const moveClip = (id: string, dx: number, start: boolean) => {
    const from = begin(start);
    const spots = placeClips(from.clips);
    const self = spots.find((p) => p.clip.id === id)!;
    const center = (self.start + self.end) / 2 + dx / scale;
    const others = spots.filter((p) => p.clip.id !== id);
    const index = others.filter((p) => (p.start + p.end) / 2 < center).length;
    const clips = others.map((p) => p.clip);
    clips.splice(index, 0, self.clip);
    change((d) => ({ ...d, clips }), `move-${id}`);
  };
  const trimClip = (id: string, side: "in" | "out", dx: number, start: boolean) => {
    const c = begin(start).clips.find((x) => x.id === id)!;
    const patch = side === "in" ? { in: clamp(c.in + dx / scale, 0, c.out - MIN) } : { out: clamp(c.out + dx / scale, c.in + MIN, c.length) };
    change((d) => ({ ...d, clips: d.clips.map((x) => (x.id === id ? { ...x, ...patch } : x)) }), `trim-${id}`);
  };
  const spanned = (kind: "texts" | "captions", id: string) => ({
    onDrag: (dx: number, start: boolean) => {
      const item = begin(start)[kind].find((x) => x.id === id)!;
      const at = Math.max(item.start + dx / scale, 0);
      change((d) => ({ ...d, [kind]: d[kind].map((x) => (x.id === id ? { ...x, start: at, end: at + item.end - item.start } : x)) }), `move-${id}`);
    },
    onTrim: (side: "in" | "out", dx: number, start: boolean) => {
      const item = begin(start)[kind].find((x) => x.id === id)!;
      const patch = side === "in" ? { start: clamp(item.start + dx / scale, 0, item.end - MIN) } : { end: Math.max(item.end + dx / scale, item.start + MIN) };
      change((d) => ({ ...d, [kind]: d[kind].map((x) => (x.id === id ? { ...x, ...patch } : x)) }), `trim-${id}`);
    },
  });
  const sound = (id: string) => ({
    onDrag: (dx: number, start: boolean) => {
      const item = begin(start).audio.find((x) => x.id === id)!;
      change((d) => ({ ...d, audio: d.audio.map((x) => (x.id === id ? { ...x, start: Math.max(item.start + dx / scale, 0) } : x)) }), `move-${id}`);
    },
    onTrim: (side: "in" | "out", dx: number, start: boolean) => {
      const a = begin(start).audio.find((x) => x.id === id)!;
      const by = clamp(dx / scale, Math.max(-a.in, -a.start), a.out - a.in - MIN);
      const patch = side === "in" ? { in: a.in + by, start: a.start + by } : { out: clamp(a.out + dx / scale, a.in + MIN, a.length) };
      change((d) => ({ ...d, audio: d.audio.map((x) => (x.id === id ? { ...x, ...patch } : x)) }), `trim-${id}`);
    },
  });

  const tick = [1, 2, 5, 10, 30, 60, 120].find((s) => s * scale >= 60) ?? 300;
  const is = (kind: NonNullable<Selection>["kind"], id: string) => selection?.kind === kind && selection.id === id;

  return (
    <div ref={scroller} className="relative overflow-x-auto rounded-b-2xl select-none" onPointerDown={(e) => e.target === e.currentTarget && onSelect(null)}>
      <div className="relative min-w-full" style={{ width: span * scale + 44 }}>
        <div className="relative ml-11 h-7 cursor-pointer touch-none" onPointerDown={scrub}>
          {Array.from({ length: Math.ceil(span / tick) }, (_, i) => (
            <span key={i} className="pointer-events-none absolute bottom-1 border-l border-line pl-1.5 text-xs text-faint tabular-nums" style={{ left: i * tick * scale }}>{clock(i * tick)}</span>
          ))}
        </div>
        <Track icon={<Film className="size-4" />} name="Clips" height="h-16">
          {placed.map(({ clip, start }) => (
            <Item key={clip.id} left={start * scale} width={clipLength(clip) * scale} selected={is("clip", clip.id)} tone="bg-[#33308a]" label={`Clip ${clip.name}, ${clipLength(clip).toFixed(1)} seconds`}
              onPick={() => onSelect({ kind: "clip", id: clip.id })} onDrag={(dx, s) => moveClip(clip.id, dx, s)} onTrim={(side, dx, s) => trimClip(clip.id, side, dx, s)}>
              {clip.transition.type !== "none" && start > 0 && <span className="h-6 w-1.5 shrink-0 rounded-full bg-violet" title="Transition" />}
              <span className="truncate"><span className="block truncate font-medium">{clip.name}</span><span className="text-white/65 tabular-nums">{clipLength(clip).toFixed(1)} s</span></span>
            </Item>
          ))}
        </Track>
        <Track icon={<Type className="size-4" />} name="Text" height="h-10">
          {doc.texts.map((t) => <Item key={t.id} left={t.start * scale} width={(t.end - t.start) * scale} selected={is("text", t.id)} tone="bg-[#124a86]" label={`Text ${t.text}`} onPick={() => onSelect({ kind: "text", id: t.id })} {...spanned("texts", t.id)}><span className="truncate">{t.text || "Empty text"}</span></Item>)}
        </Track>
        <Track icon={<Captions className="size-4" />} name="Captions" height="h-10">
          {doc.captions.map((t) => <Item key={t.id} left={t.start * scale} width={(t.end - t.start) * scale} selected={is("caption", t.id)} tone="bg-[#3b4263]" label={`Caption ${t.text}`} onPick={() => onSelect({ kind: "caption", id: t.id })} {...spanned("captions", t.id)}><span className="truncate">{t.text}</span></Item>)}
        </Track>
        {(["music", "voiceover"] as const).map((role) => (
          <Track key={role} icon={role === "music" ? <AudioLines className="size-4" /> : <span className="text-xs font-semibold">Voice</span>} name={role === "music" ? "Music" : "Voiceover"} height="h-10">
            {doc.audio.filter((a) => a.role === role).map((a) => (
              <Item key={a.id} left={a.start * scale} width={(a.out - a.in) * scale} selected={is("audio", a.id)} tone="bg-[#14605a]" label={`${role} ${a.name}`} onPick={() => onSelect({ kind: "audio", id: a.id })} {...sound(a.id)}><span className="truncate">{a.name}</span></Item>
            ))}
          </Track>
        ))}
        {duration > 0 && <div className="pointer-events-none absolute top-7 bottom-0 border-l border-dashed border-soft/50" style={{ left: 44 + duration * scale }} />}
        <div ref={head} role="slider" tabIndex={0} aria-label="Playhead" aria-valuemin={0} aria-valuemax={duration} aria-valuenow={0} onKeyDown={keys} className="pointer-events-none absolute top-0 bottom-0 left-11 z-10 w-0">
          <span className="absolute top-3 -left-1.5 size-3 rotate-45 rounded-[3px] bg-white" /><span className="absolute inset-y-4 -left-px w-0.5 bg-white" />
        </div>
      </div>
    </div>
  );
}
