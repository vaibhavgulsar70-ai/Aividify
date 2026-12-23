import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StoryBoard } from "@/components/studio/story-board";
import { getAccount } from "@/lib/auth";
import { getCatalog } from "@/lib/generation/catalog";
import { isUuid } from "@/lib/http";
import { listJobs } from "@/lib/jobs/service";
import type { StoryData } from "@/lib/story/model";
import { adminDb } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Storyboard" };

export default async function StoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { profile, plan, credits } = await getAccount();
  const db = adminDb();
  const { data: project } = await db.from("projects").select("id, name, data").eq("id", id).eq("user_id", profile.id).neq("kind", "editor").maybeSingle();
  if (!project) notFound();
  const data = project.data as StoryData;
  const [{ data: scenes }, models, jobs, reference] = await Promise.all([
    db.from("project_scenes").select("id, title, narration, prompt, duration, job_id").eq("project_id", id).order("position"),
    getCatalog(plan),
    listJobs(profile.id, { projectId: id, limit: 200 }),
    data.referenceAssetId ? db.from("assets").select("id, kind, name, mime, width, height, duration:duration_seconds").eq("id", data.referenceAssetId).eq("user_id", profile.id).maybeSingle() : null,
  ]);
  return <StoryBoard projectId={id} initialName={project.name} initialData={data} initialScenes={scenes ?? []} initialReference={reference?.data ?? null} models={models} plan={plan} credits={credits} initialJobs={jobs} />;
}
