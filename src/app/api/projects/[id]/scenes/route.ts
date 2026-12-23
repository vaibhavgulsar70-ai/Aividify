import { z } from "zod";
import { ApiError, readJson, requireUuid, route } from "@/lib/http";
import { adminDb } from "@/lib/supabase/admin";
import { sceneSchema } from "@/lib/story/model";

/** Saves the whole ordered scene list. */
export const PUT = route<{ id: string }>(async ({ request, profile, params }) => {
  const { scenes } = await readJson(request, z.strictObject({ scenes: z.array(sceneSchema).max(40) }));
  const db = adminDb();
  const projectId = requireUuid(params.id);
  const { data: project } = await db.from("projects").select("id").eq("id", projectId).eq("user_id", profile.id).neq("kind", "editor").maybeSingle();
  if (!project) throw new ApiError(404, "NOT_FOUND", "Project not found.");

  const ids = scenes.map((s) => s.id);
  if (new Set(ids).size !== ids.length) throw new ApiError(400, "INVALID", "Two scenes share an id.");
  if (ids.length) {
    // Ids come from the browser: make sure none of them belongs to another project.
    const { count } = await db.from("project_scenes").select("id", { count: "exact", head: true }).in("id", ids).neq("project_id", projectId);
    if (count) throw new ApiError(400, "INVALID", "A scene belongs to another project.");
  }
  const { data: existing } = await db.from("project_scenes").select("id").eq("project_id", projectId);
  const gone = (existing ?? []).map((s) => s.id).filter((sceneId) => !ids.includes(sceneId));
  if (gone.length) await db.from("project_scenes").delete().in("id", gone);
  if (!scenes.length) return;
  const { error } = await db.from("project_scenes").upsert(scenes.map((s, position) => ({ ...s, position, project_id: projectId, user_id: profile.id })));
  if (error) throw new Error(error.message);
});
