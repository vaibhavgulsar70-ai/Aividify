import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Editor } from "@/components/editor/editor";
import { requireProfile } from "@/lib/auth";
import { editorDocSchema } from "@/lib/editor/model";
import { isUuid } from "@/lib/http";
import { toVideoView } from "@/lib/jobs/service";
import { adminDb } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Edit video" };

export default async function EditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const profile = await requireProfile();
  const db = adminDb();
  const [{ data: project }, { data: videos }, { data: uploads }] = await Promise.all([
    db.from("projects").select("name, data").eq("id", id).eq("user_id", profile.id).eq("kind", "editor").maybeSingle(),
    db.from("videos").select("*").eq("user_id", profile.id).order("created_at", { ascending: false }).limit(60),
    db.from("assets").select("id, kind, name, mime, width, height, duration:duration_seconds").eq("user_id", profile.id).eq("status", "ready").in("kind", ["video", "audio"]).order("created_at", { ascending: false }).limit(60),
  ]);
  if (!project) notFound();
  return <Editor projectId={id} initialName={project.name} initialDoc={editorDocSchema.parse(project.data)} videos={(videos ?? []).map(toVideoView)} initialUploads={uploads ?? []} />;
}
