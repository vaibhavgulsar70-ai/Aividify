import type { Metadata } from "next";
import { ProjectList } from "@/components/app/project-list";
import { StoryStart } from "@/components/studio/story-start";
import { PageHeader, Panel } from "@/components/ui";
import { getAccount } from "@/lib/auth";
import { getCatalog } from "@/lib/generation/catalog";
import { assistantAvailable } from "@/lib/story/assistant";
import { adminDb } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Advertisement generator" };

export default async function StartPage() {
  const { profile, plan } = await getAccount();
  const [models, { data }] = await Promise.all([
    getCatalog(plan),
    adminDb().from("projects").select("id, name, updated_at").eq("user_id", profile.id).eq("kind", "ad").order("updated_at", { ascending: false }).limit(50),
  ]);
  const textModels = models.filter((m) => m.modes.includes("text_to_video"));
  return (
    <>
      <PageHeader title="Advertisement generator">Fill in a short brief. You get a shot list for your ad, ready to edit and generate.</PageHeader>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <StoryStart kind="ad" assistant={assistantAvailable()} defaultModel={(textModels.find((m) => m.available) ?? textModels[0])?.id ?? ""} />
        <Panel>
          <h2 className="mb-2 text-xl font-semibold">Your ads</h2>
          <ProjectList projects={(data ?? []).map((p) => ({ ...p, href: `/studio/story/${p.id}` }))} empty="Ads you start will be listed here." />
        </Panel>
      </div>
    </>
  );
}
