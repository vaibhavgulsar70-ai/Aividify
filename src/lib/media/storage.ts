import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { adminDb } from "@/lib/supabase/admin";

export const MAX_VIDEO_BYTES = 500 * 1024 * 1024;

export async function signedUrl(bucket: "assets" | "videos", path: string, seconds: number, download?: string) {
  const { data, error } = await adminDb().storage.from(bucket).createSignedUrl(path, seconds, download ? { download } : undefined);
  if (error) throw new Error(`Storage: ${error.message}`);
  return data.signedUrl;
}

function isPrivateAddress(ip: string): boolean {
  if (ip.includes(":")) {
    const v = ip.toLowerCase();
    const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    return mapped ? isPrivateAddress(mapped[1]) : v === "::1" || v === "::" || /^(f[cd]|fe[89ab]|::ffff:)/.test(v);
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
}

/** Refuses addresses that would make the server fetch from its own network. */
export async function assertPublicUrl(raw: string, trustedOrigins: string[] = []) {
  const url = new URL(raw);
  if (trustedOrigins.includes(url.origin)) return url;
  if (url.protocol !== "https:") throw new Error("Refused a non-https download address");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (addresses.some(isPrivateAddress)) throw new Error("Refused a private download address");
  return url;
}

/** Streams a finished video from the provider into private storage. */
export async function storeRemoteVideo(source: string, path: string, trustedOrigins: string[]) {
  let url = await assertPublicUrl(source, trustedOrigins);
  let response: Response;
  for (let hops = 0; ; hops++) {
    response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(240_000), cache: "no-store" });
    if (response.status < 300 || response.status >= 400) break;
    if (hops >= 3) throw new Error("Too many redirects");
    url = await assertPublicUrl(new URL(response.headers.get("location") ?? "", url).href, trustedOrigins);
  }
  if (!response.ok || !response.body) throw new Error(`Download failed with status ${response.status}`);
  if (Number(response.headers.get("content-length") ?? 0) > MAX_VIDEO_BYTES) throw new Error("The video is larger than 500 MB");

  let size = 0;
  const counted = response.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        size += chunk.byteLength;
        if (size > MAX_VIDEO_BYTES) controller.error(new Error("The video is larger than 500 MB"));
        else controller.enqueue(chunk);
      },
    }),
  );
  const type = response.headers.get("content-type")?.split(";")[0];
  const mime = type === "video/webm" || type === "video/quicktime" ? type : "video/mp4";
  const { error } = await adminDb().storage.from("videos").upload(path, counted, { contentType: mime, upsert: true, duplex: "half" });
  if (error) throw new Error(`Storage: ${error.message}`);
  return { mime, size };
}
