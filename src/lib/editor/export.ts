import {
  ALL_FORMATS, AudioBufferSink, AudioBufferSource, BlobSource, BufferTarget, CanvasSink, CanvasSource, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec,
  Input, Mp4OutputFormat, Output, QUALITY_HIGH, WebMOutputFormat, type WrappedCanvas,
} from "mediabunny";
import { clipLength, docDuration, outputSize, placeClips, type EditorDoc } from "./model";
import { sourceUrl } from "./player";
import { drawFrame, loadEditorFonts, type Picture } from "./render";

const RATE = 48_000;
/** Sound is mixed in pieces so that long timelines don't need the whole mix in memory. */
const PIECE = 20;

export const canExport = () => typeof VideoEncoder !== "undefined" && typeof AudioEncoder !== "undefined" && typeof OfflineAudioContext !== "undefined";

interface Sound {
  sink: AudioBufferSink;
  start: number;
  in: number;
  length: number;
  /** Points on the timeline and the level at each, joined by straight lines. */
  levels: [number, number][];
}

async function decode(sound: Sound, from: number, to: number) {
  const parts = [];
  for await (const part of sound.sink.buffers(from, to)) parts.push(part);
  if (!parts.length) return null;
  const { sampleRate, numberOfChannels } = parts[0].buffer;
  const origin = parts[0].timestamp;
  const last = parts.at(-1)!;
  const joined = new AudioBuffer({ sampleRate, numberOfChannels, length: Math.ceil((last.timestamp - origin) * sampleRate) + last.buffer.length });
  for (const { buffer, timestamp } of parts) {
    for (let c = 0; c < Math.min(numberOfChannels, buffer.numberOfChannels); c++) joined.copyToChannel(buffer.getChannelData(c), c, Math.round((timestamp - origin) * sampleRate));
  }
  return { buffer: joined, origin };
}

const levelAt = (levels: Sound["levels"], t: number) => {
  const next = levels.findIndex(([at]) => at > t);
  if (next < 0) return levels.at(-1)![1];
  if (next === 0) return levels[0][1];
  const [t0, v0] = levels[next - 1];
  const [t1, v1] = levels[next];
  return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
};

async function mix(sounds: Sound[], from: number, to: number) {
  const context = new OfflineAudioContext(2, Math.max(Math.round((to - from) * RATE), 1), RATE);
  for (const sound of sounds) {
    const begin = Math.max(sound.start, from);
    const end = Math.min(sound.start + sound.length, to);
    if (end <= begin) continue;
    const wanted = sound.in + begin - sound.start;
    const decoded = await decode(sound, wanted, sound.in + end - sound.start);
    if (!decoded) continue;
    const gain = context.createGain();
    gain.gain.setValueAtTime(levelAt(sound.levels, begin), begin - from);
    for (const [at, level] of sound.levels) if (at > begin && at < end) gain.gain.linearRampToValueAtTime(level, at - from);
    gain.gain.linearRampToValueAtTime(levelAt(sound.levels, end), end - from);
    const node = context.createBufferSource();
    node.buffer = decoded.buffer;
    node.connect(gain).connect(context.destination);
    const offset = wanted - decoded.origin;
    node.start(begin - from + Math.max(-offset, 0), Math.max(offset, 0), end - begin);
  }
  return context.startRendering();
}

/** Renders the timeline to a video file on this device. Throws an AbortError when `signal` fires. */
export async function exportVideo(doc: EditorDoc, onProgress: (share: number, step: string) => void, signal: AbortSignal): Promise<Blob> {
  if (!canExport()) throw new Error("This browser can't export video. Use a recent version of Chrome, Edge or Safari.");
  const duration = docDuration(doc);
  if (!duration) throw new Error("Add a clip first.");
  const { width, height } = outputSize(doc.aspect, doc.export.resolution);
  const { fps } = doc.export;
  const placed = placeClips(doc.clips);
  await loadEditorFonts();

  onProgress(0, "Loading your clips");
  const inputs = new Map<string, Input>();
  const sources = [...doc.clips, ...doc.audio];
  for (const [i, item] of sources.entries()) {
    if (inputs.has(item.source.id)) continue;
    const response = await fetch(sourceUrl(item.source), { signal, cache: "no-store" }).catch((error) => { signal.throwIfAborted(); throw new Error(`“${item.name}” couldn't be downloaded. ${(error as Error).message}`); });
    if (!response.ok) throw new Error(`“${item.name}” is missing. Remove it from the timeline and export again.`);
    inputs.set(item.source.id, new Input({ source: new BlobSource(await response.blob()), formats: ALL_FORMATS }));
    onProgress((0.15 * (i + 1)) / sources.length, "Loading your clips");
  }

  try {
    const mp4 = await getFirstEncodableVideoCodec(["avc"], { width, height });
    const videoCodec = mp4 ?? (await getFirstEncodableVideoCodec(["vp9", "vp8"], { width, height }));
    const audioCodec = await getFirstEncodableAudioCodec(mp4 ? ["aac", "opus"] : ["opus"], { numberOfChannels: 2, sampleRate: RATE });
    if (!videoCodec) throw new Error(`This device can't encode video at ${width} × ${height}. Choose a lower resolution.`);

    const sounds: Sound[] = [];
    for (const [i, p] of placed.entries()) {
      const track = await inputs.get(p.clip.source.id)!.getPrimaryAudioTrack();
      if (!track || !p.clip.volume || !(await track.canDecode())) continue;
      const { volume } = p.clip;
      const next = placed[i + 1]?.overlap ?? 0;
      sounds.push({ sink: new AudioBufferSink(track), start: p.start, in: p.clip.in, length: clipLength(p.clip), levels: [
        [p.start, p.overlap ? 0 : volume], [p.start + p.overlap + 1e-4, volume], [p.end - next, volume], [p.end + 1e-4, next ? 0 : volume],
      ] });
    }
    for (const a of doc.audio) {
      const track = await inputs.get(a.source.id)!.getPrimaryAudioTrack();
      if (!track || !(await track.canDecode())) throw new Error(`“${a.name}” uses a sound format this browser can't read.`);
      const length = a.out - a.in;
      const fadeIn = Math.min(a.fadeIn, length / 2);
      const fadeOut = Math.min(a.fadeOut, length / 2);
      sounds.push({ sink: new AudioBufferSink(track), start: a.start, in: a.in, length, levels: [
        [a.start, fadeIn ? 0 : a.volume], [a.start + fadeIn + 1e-4, a.volume], [a.start + length - fadeOut, a.volume], [a.start + length + 1e-4, fadeOut ? 0 : a.volume],
      ] });
    }
    if (sounds.length && !audioCodec) throw new Error("This browser can't encode sound. Use a recent version of Chrome or Edge, or remove the audio.");

    const output = new Output({ format: mp4 ? new Mp4OutputFormat() : new WebMOutputFormat(), target: new BufferTarget() });
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d", { alpha: false })!;
    const video = new CanvasSource(canvas, { codec: videoCodec, bitrate: QUALITY_HIGH });
    output.addVideoTrack(video, { frameRate: fps });
    const audio = sounds.length ? new AudioBufferSource({ codec: audioCodec!, bitrate: 192_000 }) : null;
    if (audio) output.addAudioTrack(audio);
    await output.start();

    const readers = new Map<string, { frames: AsyncGenerator<WrappedCanvas>; current: WrappedCanvas | null; next: WrappedCanvas | null }>();
    try {
      const total = Math.max(Math.round(duration * fps), 1);
      let mixed = 0;
      for (let n = 0; n < total; n++) {
        signal.throwIfAborted();
        const time = n / fps;
        if (audio && mixed < duration && time >= mixed) {
          const end = Math.min(mixed + PIECE, duration);
          await audio.add(await mix(sounds, mixed, end));
          mixed = end;
        }
        const pictures = new Map<string, Picture>();
        for (const { clip, start, end } of placed) {
          if (time < start || time >= end) {
            if (time >= end && readers.has(clip.id)) { await readers.get(clip.id)!.frames.return(undefined); readers.delete(clip.id); }
            continue;
          }
          let reader = readers.get(clip.id);
          if (!reader) {
            const track = await inputs.get(clip.source.id)!.getPrimaryVideoTrack();
            if (!track || !(await track.canDecode())) throw new Error(`“${clip.name}” uses a video format this browser can't read.`);
            const first = await track.getFirstTimestamp();
            const frames = new CanvasSink(track, { poolSize: 3 }).canvases(Math.max(clip.in, first), clip.out + 1 / fps) as AsyncGenerator<WrappedCanvas>;
            reader = { frames, current: null, next: (await frames.next()).value ?? null };
            readers.set(clip.id, reader);
          }
          const at = clip.in + time - start + 1e-4;
          while (reader.next && (!reader.current || reader.next.timestamp <= at)) {
            reader.current = reader.next;
            reader.next = (await reader.frames.next()).value ?? null;
          }
          if (reader.current) pictures.set(clip.id, { image: reader.current.canvas, width: reader.current.canvas.width, height: reader.current.canvas.height });
        }
        drawFrame(ctx, width, height, doc, placed, time, (clip) => pictures.get(clip.id));
        await video.add(time, 1 / fps);
        if (n % 5 === 0) onProgress(0.15 + (0.83 * n) / total, "Rendering");
      }
      onProgress(0.98, "Finishing the file");
      await output.finalize();
    } catch (error) {
      if (output.state !== "finalized") await output.cancel().catch(() => undefined);
      throw error;
    } finally {
      for (const reader of readers.values()) await reader.frames.return(undefined).catch(() => undefined);
    }
    return new Blob([output.target.buffer!], { type: mp4 ? "video/mp4" : "video/webm" });
  } finally {
    for (const input of inputs.values()) input.dispose();
  }
}
