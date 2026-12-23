import "server-only";
import { ALL_FORMATS, Input, UrlSource } from "mediabunny";

export interface MediaInfo {
  duration: number;
  width: number | null;
  height: number | null;
  hasVideo: boolean;
  hasAudio: boolean;
}

/** Parses the container over range requests, without downloading or decoding the whole file. */
export async function inspectMedia(url: string): Promise<MediaInfo | null> {
  const input = new Input({ formats: ALL_FORMATS, source: new UrlSource(url, { getRetryDelay: (n) => (n < 2 ? 0.5 : null) }) });
  try {
    if (!(await input.canRead())) return null;
    const [video, audio, duration] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack(), input.computeDuration()]);
    return {
      duration: Math.round(duration * 1000) / 1000,
      width: video ? await video.getDisplayWidth() : null,
      height: video ? await video.getDisplayHeight() : null,
      hasVideo: Boolean(video),
      hasAudio: Boolean(audio),
    };
  } catch {
    return null;
  } finally {
    input.dispose();
  }
}
