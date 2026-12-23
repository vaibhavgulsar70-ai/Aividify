import { assetUrl, videoUrl } from "@/lib/client";
import { docDuration, placeClips, type AudioItem, type Clip, type EditorDoc, type PlacedClip } from "./model";
import { clipGain, drawFrame, loadEditorFonts } from "./render";

export const sourceUrl = (source: Clip["source"]) => (source.type === "video" ? videoUrl(source.id) : assetUrl(source.id));

interface Media {
  el: HTMLMediaElement;
  failed: boolean;
}

/** Live preview: keeps media elements in step with one clock and paints them to a canvas. */
export class Player {
  time = 0;
  playing = false;
  waiting = false;
  onChange: () => void = () => undefined;
  private doc: EditorDoc;
  private placed: PlacedClip[];
  private media = new Map<string, Media>();
  private ctx: CanvasRenderingContext2D;
  private frame = 0;
  private last = 0;
  private dirty = true;

  constructor(private canvas: HTMLCanvasElement, doc: EditorDoc) {
    this.ctx = canvas.getContext("2d")!;
    this.doc = doc;
    this.placed = placeClips(doc.clips);
    loadEditorFonts().then(() => { this.dirty = true; });
    this.frame = requestAnimationFrame(this.tick);
  }

  get duration() {
    return docDuration(this.doc);
  }

  setDoc(doc: EditorDoc) {
    this.doc = doc;
    this.placed = placeClips(doc.clips);
    const live = new Set([...doc.clips, ...doc.audio].map((m) => m.id));
    for (const id of this.media.keys()) if (!live.has(id)) this.drop(id);
    if (this.time > this.duration) this.time = this.duration;
    this.dirty = true;
    this.onChange();
  }

  seek(time: number) {
    this.time = Math.min(Math.max(time, 0), this.duration);
    this.dirty = true;
    this.onChange();
  }

  play() {
    if (!this.duration) return;
    if (this.time >= this.duration - 0.05) this.time = 0;
    this.playing = true;
    this.onChange();
  }

  pause() {
    this.playing = false;
    this.waiting = false;
    for (const { el } of this.media.values()) el.pause();
    this.dirty = true;
    this.onChange();
  }

  failed(id: string) {
    return this.media.get(id)?.failed ?? false;
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    for (const id of [...this.media.keys()]) this.drop(id);
  }

  private drop(id: string) {
    const el = this.media.get(id)?.el;
    this.media.delete(id);
    el?.pause();
    el?.removeAttribute("src");
    el?.load();
  }

  private load(item: Clip | AudioItem, kind: "video" | "audio") {
    let media = this.media.get(item.id);
    if (!media) {
      const el = document.createElement(kind);
      el.preload = "auto";
      if (el instanceof HTMLVideoElement) el.playsInline = true;
      const created: Media = { el, failed: false };
      const redraw = () => { this.dirty = true; };
      el.onseeked = redraw;
      el.onloadeddata = redraw;
      el.onerror = () => { created.failed = true; this.dirty = true; this.onChange(); };
      el.src = sourceUrl(item.source);
      this.media.set(item.id, created);
      media = created;
    }
    return media;
  }

  /** Moves one element to where the timeline says it should be. Returns false while it isn't ready. */
  private sync({ el, failed }: Media, at: number, volume: number) {
    if (failed) return true;
    el.volume = Math.min(Math.max(volume, 0), 1);
    const off = Math.abs(el.currentTime - at);
    if (this.playing) {
      if (off > 0.3 && !el.seeking) el.currentTime = at;
      if (el.paused && !el.ended && !this.waiting) el.play().catch(() => undefined);
    } else {
      if (!el.paused) el.pause();
      if (off > 0.02 && !el.seeking) el.currentTime = at;
    }
    return el.readyState >= 3 && !el.seeking;
  }

  private tick = (now: number) => {
    this.frame = requestAnimationFrame(this.tick);
    const step = Math.min((now - this.last) / 1000, 0.25);
    this.last = now;
    const { time } = this;

    let ready = true;
    this.placed.forEach((p, i) => {
      if (time >= p.start && time < p.end) {
        ready = this.sync(this.load(p.clip, "video"), p.clip.in + time - p.start, clipGain(this.placed, i, time)) && ready;
      } else if (p.start > time && p.start - time < 5) {
        const media = this.load(p.clip, "video");
        media.el.pause();
        if (!media.failed && media.el.readyState > 0 && !media.el.seeking && Math.abs(media.el.currentTime - p.clip.in) > 0.05) media.el.currentTime = p.clip.in;
      } else if (this.media.has(p.clip.id)) {
        // Far from the playhead: free the decoder, or browsers run out of them on long timelines.
        if (p.end < time - 5 || p.start > time + 15) { if (!this.media.get(p.clip.id)!.failed) this.drop(p.clip.id); } else this.media.get(p.clip.id)!.el.pause();
      }
    });
    for (const a of this.doc.audio) {
      const media = this.load(a, "audio");
      const local = time - a.start;
      const length = a.out - a.in;
      if (local >= 0 && local < length && time < this.duration) {
        const gain = a.volume * Math.min(a.fadeIn ? local / a.fadeIn : 1, a.fadeOut ? (length - local) / a.fadeOut : 1, 1);
        ready = this.sync(media, a.in + local, gain) && ready;
      } else media.el.pause();
    }

    if (this.playing) {
      if (this.waiting !== !ready) {
        this.waiting = !ready;
        if (this.waiting) for (const { el } of this.media.values()) el.pause();
        this.onChange();
      }
      if (ready) {
        this.time = Math.min(time + step, this.duration);
        this.onChange();
        if (this.time >= this.duration) this.pause();
      }
      this.dirty = true;
    }
    if (this.dirty) {
      this.dirty = false;
      this.paint();
    }
  };

  private paint() {
    const { width, height } = this.canvas;
    // On the very last instant show the last frame instead of black.
    const at = Math.min(this.time, Math.max(this.duration - 0.001, 0));
    drawFrame(this.ctx, width, height, this.doc, this.placed, at, (clip) => {
      const el = this.media.get(clip.id)?.el as HTMLVideoElement | undefined;
      return el && el.readyState >= 2 ? { image: el, width: el.videoWidth, height: el.videoHeight } : undefined;
    });
  }
}
