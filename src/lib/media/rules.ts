import type { AssetKind } from "@/lib/types";

const MB = 1024 * 1024;

export const UPLOAD_RULES: Record<AssetKind, { types: Record<string, string>; maxBytes: number; hint: string }> = {
  image: { types: { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" }, maxBytes: 15 * MB, hint: "PNG, JPG or WebP, up to 15 MB" },
  video: { types: { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" }, maxBytes: 200 * MB, hint: "MP4, MOV or WebM, up to 200 MB" },
  audio: {
    types: { "audio/mpeg": "mp3", "audio/wav": "wav", "audio/x-wav": "wav", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/ogg": "ogg" },
    maxBytes: 50 * MB,
    hint: "MP3, WAV, M4A or OGG, up to 50 MB",
  },
};

export function kindOf(mime: string): AssetKind | null {
  return (Object.keys(UPLOAD_RULES) as AssetKind[]).find((kind) => mime in UPLOAD_RULES[kind].types) ?? null;
}

/** Reads the real file type from its first bytes. The name and declared type can lie. */
export function sniff(bytes: Uint8Array): string | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes[0] === 0x89 && ascii(1, 4) === "PNG") return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (ascii(0, 4) === "RIFF") return ascii(8, 12) === "WEBP" ? "image/webp" : ascii(8, 12) === "WAVE" ? "audio/wav" : null;
  if (ascii(4, 8) === "ftyp") {
    const brand = ascii(8, 12);
    return brand.startsWith("M4A") ? "audio/mp4" : brand === "qt  " ? "video/quicktime" : "video/mp4";
  }
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return "video/webm";
  if (ascii(0, 4) === "OggS") return "audio/ogg";
  if (ascii(0, 3) === "ID3" || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) return "audio/mpeg";
  return null;
}

/** True when the bytes match the declared type, allowing for containers that share a signature. */
export function matches(declared: string, actual: string | null) {
  if (!actual) return false;
  const family = (m: string) =>
    ["video/mp4", "video/quicktime", "audio/mp4", "audio/x-m4a"].includes(m) ? "isobmff" : m === "audio/x-wav" ? "audio/wav" : m;
  return family(declared) === family(actual);
}
