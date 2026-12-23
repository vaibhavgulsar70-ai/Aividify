import { z } from "zod";
import { ApiError, readJson, requireUuid, route } from "@/lib/http";
import { adminDb } from "@/lib/supabase/admin";
import { signedUrl } from "@/lib/media/storage";
import { inspectMedia } from "@/lib/media/inspect";
import { toVideoView } from "@/lib/jobs/service";

const schema = z.strictObject({ mime: z.enum(["video/mp4", "video/webm"]), title: z.string().trim().min(1).max(160), projectId: z.uuid() });

export const POST = route<{ id: string }>(async ({ request, profile, params }) => {
  const id = requireUuid(params.id);
  const { mime, title, projectId } = await readJson(request, schema);
  const db = adminDb();
  const { data: project } = await db.from("projects").select("id").eq("id", projectId).eq("user_id", profile.id).maybeSingle();
  if (!project) throw new ApiError(404, "NOT_FOUND", "Project not found.");
  const path = `${profile.id}/${id}.${mime === "video/mp4" ? "mp4" : "webm"}`;
  const url = await signedUrl("videos", path, 300).catch(() => null);
  const info = url ? await inspectMedia(url) : null;
  if (!info?.hasVideo) {
    await db.storage.from("videos").remove([path]);
    throw new ApiError(400, "EXPORT_REJECTED", "The exported file couldn't be read.");
  }
  const { data: files } = await db.storage.from("videos").list(profile.id, { search: id });
  const { data, error } = await db.from("videos").insert({
    user_id: profile.id, project_id: projectId, source: "export", title, path, mime, saved: true,
    size_bytes: files?.[0]?.metadata?.size ?? 0, width: info.width, height: info.height, duration_seconds: info.duration,
  }).select("*").single();
  if (error) throw new Error(error.message);
  return { video: toVideoView(data) };
});
