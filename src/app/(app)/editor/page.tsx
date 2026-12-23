import type { Metadata } from "next";
import { ProjectList } from "@/components/app/project-list";
import { NewEdit } from "@/components/editor/new-edit";
import { PageHeader, Panel } from "@/components/ui";
import { requireProfile } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Video editor" };

export default async function EditorHome() {
  const profile = await requireProfile();
  const { data } = await adminDb().from("projects").select("id, name, updated_at, aspect:data->>aspect").eq("user_id", profile.id).eq("kind", "editor").order("updated_at", { ascending: false }).limit(60);
  return (
    <>
      <PageHeader title="Video editor">Join shots, trim them, and add text, captions, music and voice. Exports are rendered on your device and cost no credits.</PageHeader>
      <div className="grid items-start gap-5 lg:grid-cols-[1fr_1.5fr]">
        <NewEdit />
        <Panel><h2 className="mb-2 text-xl font-semibold">Your edits</h2><ProjectList projects={(data ?? []).map((p) => ({ id: p.id, name: p.name, updated_at: p.updated_at, detail: p.aspect as string, href: `/editor/${p.id}` }))} empty="Edits you start will be listed here." /></Panel>
      </div>
    </>
  );
}
