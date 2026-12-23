import { z } from "zod";
import { ApiError, readJson, requireUuid, route } from "@/lib/http";
import { adminDb } from "@/lib/supabase/admin";
import { toVideoView } from "@/lib/jobs/service";

const schema = z.strictObject({ title: z.string().trim().min(1).max(160).optional(), saved: z.boolean().optional() });

export const PATCH = route<{ id: string }>(async ({ request, profile, params }) => {
  const changes = await readJson(request, schema);
  const { data } = await adminDb().from("videos").update(changes).eq("id", requireUuid(params.id)).eq("user_id", profile.id).select("*").maybeSingle();
  if (!data) throw new ApiError(404, "NOT_FOUND", "Video not found.");
  return { video: toVideoView(data) };
});

export const DELETE = route<{ id: string }>(async ({ profile, params }) => {
  const db = adminDb();
  const { data } = await db.from("videos").delete().eq("id", requireUuid(params.id)).eq("user_id", profile.id).select("path").maybeSingle();
  if (!data) throw new ApiError(404, "NOT_FOUND", "Video not found.");
  await db.storage.from("videos").remove([data.path]);
});
