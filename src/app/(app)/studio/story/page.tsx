import type { Metadata } from "next";
import { ProjectList } from "@/components/app/project-list";
import { StoryStart } from "@/components/studio/story-start";
import { PageHeader, Panel } from "@/components/ui";
import { getAccount } from "@/lib/auth";
import { getCatalog } from "@/lib/generation/catalog";
import { assistantAvailable } from "@/lib/story/assistant";
import { adminDb } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Story to video" };

export default async function StartPage() {
  const { profile, plan } = await getAccount();
  const [models, { data }] = await Promise.all([
    getCatalog(plan),
    adminDb().from("projects").select("id, name, updated_at").eq("user_id", profile.id).eq("kind", "story").order("updated_at", { ascending: false }).limit(50),
  ]);
  const textModels = models.filter((m) => m.modes.includes("text_to_video"));
  return (
    <>
      <PageHeader title="Story to video">Paste a story or script. You get a list of scenes to edit, generate one by one, and join in the editor.</PageHeader>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <StoryStart kind="story" assistant={assistantAvailable()} defaultModel={(textModels.find((m) => m.available) ?? textModels[0])?.id ?? ""} />
        <Panel>
          <h2 className="mb-2 text-xl font-semibold">Your stories</h2>
          <ProjectList projects={(data ?? []).map((p) => ({ ...p, href: `/studio/story/${p.id}` }))} empty="Stories you start will be listed here." />
        </Panel>
      </div>
    </>
  );
}
