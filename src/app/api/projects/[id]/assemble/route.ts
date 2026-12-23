import { randomUUID } from "node:crypto";
import { ApiError, requireUuid, route } from "@/lib/http";
import { adminDb } from "@/lib/supabase/admin";
import { emptyDoc, placeClips, type Clip } from "@/lib/editor/model";
import type { StoryData } from "@/lib/story/model";

/** Puts a story's finished scenes on an editor timeline, with the narration as captions. */
export const POST = route<{ id: string }>(async ({ profile, params }) => {
  const db = adminDb();
  const projectId = requireUuid(params.id);
  const { data: project } = await db.from("projects").select("name, data").eq("id", projectId).eq("user_id", profile.id).neq("kind", "editor").maybeSingle();
  if (!project) throw new ApiError(404, "NOT_FOUND", "Project not found.");
  const { data: scenes } = await db.from("project_scenes")
    .select("title, narration, job:generation_jobs!project_scenes_job_id_fkey (videos (id, duration_seconds))").eq("project_id", projectId).order("position");

  const story = project.data as StoryData;
  const doc = emptyDoc(story.aspect);
  const narrations: string[] = [];
  for (const scene of scenes ?? []) {
    const job = scene.job as unknown as { videos: { id: string; duration_seconds: number } | { id: string; duration_seconds: number }[] | null } | null;
    const video = Array.isArray(job?.videos) ? job.videos[0] : job?.videos;
    if (!video) continue;
    const length = Number(video.duration_seconds);
    doc.clips.push({
      id: randomUUID(), source: { type: "video", id: video.id }, name: scene.title || "Scene", in: 0, out: length, length, volume: 1,
      transition: { type: doc.clips.length ? "dissolve" : "none", duration: 0.5 },
    } satisfies Clip);
    narrations.push(scene.narration.trim());
  }
  if (!doc.clips.length) throw new ApiError(409, "NO_SCENES", "Generate at least one scene first.");

  const placed = placeClips(doc.clips);
  placed.forEach(({ start, end }, i) => {
    const text = narrations[i].slice(0, 500);
    const isCallToAction = story.brief && i === placed.length - 1;
    if (!text) return;
    if (isCallToAction) doc.texts.push({ id: randomUUID(), text, start, end, x: 0.5, y: 0.8, size: 0.09, color: "#ffffff", bold: true, box: false });
    else doc.captions.push({ id: randomUUID(), text, start, end: placed[i + 1]?.start ?? end });
  });
  const { data: created, error } = await db.from("projects").insert({ user_id: profile.id, kind: "editor", name: project.name, data: doc }).select("id").single();
  if (error) throw new Error(error.message);
  return { id: created.id };
});
