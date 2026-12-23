import { z } from "zod";
import { ASPECTS } from "@/lib/generation/schema";

/** The saved shape of an editor project. Times are seconds on the timeline unless they say "in"/"out". */
const id = z.string().min(1).max(60);
const time = z.number().min(0).max(7200);
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const source = z.strictObject({ type: z.enum(["video", "asset"]), id: z.uuid() });

export const TRANSITIONS = [
  { id: "none", label: "Cut" },
  { id: "dissolve", label: "Dissolve" },
  { id: "fade", label: "Fade through black" },
  { id: "slide", label: "Slide" },
  { id: "wipe", label: "Wipe" },
] as const;

export const clipSchema = z.strictObject({
  id,
  source,
  name: z.string().max(200),
  /** Trim points inside the source file. */
  in: time,
  out: time,
  length: time,
  volume: z.number().min(0).max(2),
  /** How this clip comes in after the previous one. It overlaps the previous clip by `duration`. */
  transition: z.strictObject({ type: z.enum(["none", "dissolve", "fade", "slide", "wipe"]), duration: z.number().min(0.1).max(3) }),
});
export const textSchema = z.strictObject({
  id, text: z.string().max(500), start: time, end: time,
  /** Center, as a share of the frame. */
  x: z.number().min(0).max(1), y: z.number().min(0).max(1),
  /** Height, as a share of the shorter side of the frame. */
  size: z.number().min(0.02).max(0.3),
  color, bold: z.boolean(), box: z.boolean(),
});
export const captionSchema = z.strictObject({ id, text: z.string().max(500), start: time, end: time });
export const audioSchema = z.strictObject({
  id, source, name: z.string().max(200), role: z.enum(["music", "voiceover"]),
  start: time, in: time, out: time, length: time,
  volume: z.number().min(0).max(2), fadeIn: z.number().min(0).max(10), fadeOut: z.number().min(0).max(10),
});
export const editorDocSchema = z.strictObject({
  aspect: z.enum(ASPECTS),
  clips: z.array(clipSchema).max(100),
  texts: z.array(textSchema).max(100),
  captions: z.array(captionSchema).max(1000),
  captionStyle: z.strictObject({ size: z.number().min(0.02).max(0.15), y: z.number().min(0).max(1), color, box: z.boolean() }),
  audio: z.array(audioSchema).max(30),
  export: z.strictObject({ resolution: z.union([z.literal(480), z.literal(720), z.literal(1080), z.literal(2160)]), fps: z.union([z.literal(24), z.literal(30), z.literal(60)]) }),
});

export type EditorDoc = z.infer<typeof editorDocSchema>;
export type Clip = z.infer<typeof clipSchema>;
export type TextItem = z.infer<typeof textSchema>;
export type Caption = z.infer<typeof captionSchema>;
export type AudioItem = z.infer<typeof audioSchema>;

export const emptyDoc = (aspect: EditorDoc["aspect"] = "16:9"): EditorDoc => ({
  aspect, clips: [], texts: [], captions: [],
  captionStyle: { size: 0.05, y: 0.86, color: "#ffffff", box: true },
  audio: [], export: { resolution: 1080, fps: 30 },
});

export const clipLength = (c: Clip) => Math.max(c.out - c.in, 0);

export interface PlacedClip {
  clip: Clip;
  start: number;
  end: number;
  /** Length of the overlap with the previous clip. Zero for a cut. */
  overlap: number;
}

/** Lays clips end to end, letting transitions overlap by at most half of either clip. */
export function placeClips(clips: Clip[]): PlacedClip[] {
  let cursor = 0;
  return clips.map((clip, i) => {
    const length = clipLength(clip);
    const previous = clips[i - 1];
    const overlap = previous && clip.transition.type !== "none" ? Math.min(clip.transition.duration, length / 2, clipLength(previous) / 2) : 0;
    const start = Math.max(cursor - overlap, 0);
    cursor = start + length;
    return { clip, start, end: cursor, overlap };
  });
}

export function docDuration(doc: EditorDoc) {
  return placeClips(doc.clips).at(-1)?.end ?? 0;
}

/** Splits the clip under `at`. Returns the same document when the cut would leave a sliver. */
export function splitClip(doc: EditorDoc, at: number, newId: string): EditorDoc {
  const index = placeClips(doc.clips).findIndex((p) => at > p.start + 0.1 && at < p.end - 0.1);
  if (index < 0) return doc;
  const { clip, start } = placeClips(doc.clips)[index];
  const cut = clip.in + (at - start);
  const right: Clip = { ...clip, id: newId, in: cut, transition: { type: "none", duration: 0.5 } };
  return { ...doc, clips: [...doc.clips.slice(0, index), { ...clip, out: cut }, right, ...doc.clips.slice(index + 1)] };
}

export function outputSize(aspect: EditorDoc["aspect"], resolution: number) {
  const [w, h] = aspect.split(":").map(Number);
  const even = (n: number) => Math.round(n / 2) * 2;
  return w >= h ? { width: even((resolution * w) / h), height: resolution } : { width: resolution, height: even((resolution * h) / w) };
}

const stamp = /(?:(\d+):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})/;
const seconds = (text: string) => {
  const m = stamp.exec(text);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, "0")) / 1000 : null;
};

/** Reads SRT and WebVTT files. */
export function parseCaptions(file: string, makeId: () => string): Caption[] {
  return file.replace(/\r/g, "").split(/\n{2,}/).flatMap((block) => {
    const lines = block.split("\n");
    const at = lines.findIndex((l) => l.includes("-->"));
    if (at < 0) return [];
    const [start, end] = lines[at].split("-->").map(seconds);
    const text = lines.slice(at + 1).join("\n").replace(/<[^>]+>/g, "").trim();
    return start === null || end === null || end <= start || !text ? [] : [{ id: makeId(), text: text.slice(0, 500), start, end }];
  });
}

export function toSrt(captions: Caption[]) {
  const format = (t: number) => {
    const ms = Math.round(t * 1000);
    const pad = (n: number, l = 2) => String(n).padStart(l, "0");
    return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
  };
  return [...captions].sort((a, b) => a.start - b.start).map((c, i) => `${i + 1}\n${format(c.start)} --> ${format(c.end)}\n${c.text}\n`).join("\n");
}
