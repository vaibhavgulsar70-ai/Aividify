import { z } from "zod";
import { ApiError, readJson, requireUuid, route } from "@/lib/http";
import { adminDb } from "@/lib/supabase/admin";
import { editorDocSchema } from "@/lib/editor/model";
import { storyDataSchema } from "@/lib/story/model";

const schema = z.strictObject({ name: z.string().trim().min(1).max(160).optional(), data: z.unknown().optional() });

export const PATCH = route<{ id: string }>(async ({ request, profile, params }) => {
  const body = await readJson(request, schema);
  const db = adminDb();
  const { data: project } = await db.from("projects").select("id, kind").eq("id", requireUuid(params.id)).eq("user_id", profile.id).maybeSingle();
  if (!project) throw new ApiError(404, "NOT_FOUND", "Project not found.");
  const changes: { name?: string; data?: unknown } = {};
  if (body.name) changes.name = body.name;
  if (body.data !== undefined) {
    const parsed = (project.kind === "editor" ? editorDocSchema : storyDataSchema).safeParse(body.data);
    if (!parsed.success) throw new ApiError(400, "INVALID", "This project contains something we can't save.");
    changes.data = parsed.data;
  }
  const { error } = await db.from("projects").update(changes).eq("id", project.id);
  if (error) throw new Error(error.message);
});

/** Removes the project only. Videos made in it stay in My Creations. */
export const DELETE = route<{ id: string }>(async ({ profile, params }) => {
  const { data } = await adminDb().from("projects").delete().eq("id", requireUuid(params.id)).eq("user_id", profile.id).select("id").maybeSingle();
  if (!data) throw new ApiError(404, "NOT_FOUND", "Project not found.");
});
