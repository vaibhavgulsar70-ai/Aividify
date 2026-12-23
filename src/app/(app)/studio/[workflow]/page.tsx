import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Workspace } from "@/components/studio/workspace";
import { getAccount } from "@/lib/auth";
import { getCatalog } from "@/lib/generation/catalog";
import { listJobs } from "@/lib/jobs/service";
import { WORKFLOWS } from "@/lib/studio";

type Props = { params: Promise<{ workflow: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { workflow } = await params;
  return { title: WORKFLOWS.find((w) => w.id === workflow)?.title };
}

export default async function WorkspacePage({ params }: Props) {
  const { workflow } = await params;
  const match = WORKFLOWS.find((w) => w.id === workflow);
  if (!match) notFound();
  const { profile, plan, credits } = await getAccount();
  const [models, jobs] = await Promise.all([getCatalog(plan), listJobs(profile.id, { limit: 60 })]);
  return <Workspace key={match.id} workflow={match.id} models={models} plan={plan} credits={credits} initialJobs={jobs.filter((j) => j.workflow === match.id).slice(0, 12)} />;
}
