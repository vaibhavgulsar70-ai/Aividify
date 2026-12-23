import { ApiError, requireUuid, route } from "@/lib/http";
import { adminDb } from "@/lib/supabase/admin";
import { signedUrl } from "@/lib/media/storage";
import { matches, sniff, UPLOAD_RULES } from "@/lib/media/rules";
import { inspectMedia } from "@/lib/media/inspect";
import type { AssetKind, AssetView } from "@/lib/types";

export const maxDuration = 60;

/** Step 2: look at the bytes that actually arrived. Anything unexpected is deleted. */
export const POST = route<{ id: string }>(async ({ profile, params }) => {
  const db = adminDb();
  const { data: asset } = await db.from("assets").select("*").eq("id", requireUuid(params.id)).eq("user_id", profile.id).maybeSingle();
  if (!asset) throw new ApiError(404, "NOT_FOUND", "Upload not found.");

  const reject = async (message: string): Promise<never> => {
    await db.storage.from("assets").remove([asset.path]);
    await db.from("assets").delete().eq("id", asset.id);
    throw new ApiError(415, "FILE_REJECTED", message);
  };

  const url = await signedUrl("assets", asset.path, 300).catch(() => null);
  if (!url) throw new ApiError(409, "NOT_UPLOADED", "The file hasn't finished uploading.");
  const head = await fetch(url, { headers: { Range: "bytes=0-63" }, cache: "no-store" });
  if (!head.ok) throw new ApiError(409, "NOT_UPLOADED", "The file hasn't finished uploading.");
  const size = Number(head.headers.get("content-range")?.split("/")[1] ?? head.headers.get("content-length") ?? 0);
  const bytes = new Uint8Array(await head.arrayBuffer());
  const kind = asset.kind as AssetKind;
  if (!size || size > UPLOAD_RULES[kind].maxBytes) await reject(`This file is too large. Use ${UPLOAD_RULES[kind].hint}.`);
  if (!matches(asset.mime, sniff(bytes))) await reject("The file's contents don't match its type.");

  let info: Pick<AssetView, "width" | "height" | "duration"> = { width: null, height: null, duration: null };
  if (kind !== "image") {
    const media = await inspectMedia(url);
    if (!media || (kind === "video" ? !media.hasVideo : !media.hasAudio)) await reject(`We couldn't read any ${kind} in this file.`);
    info = { width: media!.width, height: media!.height, duration: media!.duration };
  }
  const { error } = await db.from("assets")
    .update({ status: "ready", size_bytes: size, width: info.width, height: info.height, duration_seconds: info.duration }).eq("id", asset.id);
  if (error) throw new Error(error.message);
  return { asset: { id: asset.id, kind, name: asset.name, mime: asset.mime, ...info } satisfies AssetView };
});
