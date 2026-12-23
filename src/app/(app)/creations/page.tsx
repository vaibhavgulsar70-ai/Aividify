import type { Metadata } from "next";
import clsx from "clsx";
import Link from "next/link";
import { JobList } from "@/components/app/job-list";
import { Library } from "@/components/app/library";
import { ButtonLink, PageHeader, Panel } from "@/components/ui";
import { requireProfile } from "@/lib/auth";
import { listJobs, toVideoView } from "@/lib/jobs/service";
import { adminDb } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "My creations" };

const VIEWS = [["all", "All videos"], ["saved", "Saved"], ["history", "Generation history"]] as const;
const PAGE = 24;

export default async function CreationsPage({ searchParams }: { searchParams: Promise<{ view?: string; before?: string }> }) {
  const { view: asked, before } = await searchParams;
  const view = VIEWS.find(([id]) => id === asked)?.[0] ?? "all";
  const cursor = before && !Number.isNaN(Date.parse(before)) ? before : undefined;
  const profile = await requireProfile();
  const db = adminDb();
  const { data: modelRows } = await db.from("ai_models").select("id, name");
  const models = Object.fromEntries((modelRows ?? []).map((m) => [m.id, m.name]));

  let content;
  let last: string | undefined;
  if (view === "history") {
    const jobs = await listJobs(profile.id, { limit: PAGE, before: cursor });
    if (jobs.length === PAGE) last = jobs.at(-1)!.createdAt;
    content = <Panel><JobList key={cursor} initial={jobs} models={models} /></Panel>;
  } else {
    let query = db.from("videos").select("*, generation_jobs (model_id)").eq("user_id", profile.id).order("created_at", { ascending: false }).limit(PAGE);
    if (view === "saved") query = query.eq("saved", true);
    if (cursor) query = query.lt("created_at", cursor);
    const videos = ((await query).data ?? []).map(toVideoView);
    if (videos.length === PAGE) last = videos.at(-1)!.createdAt;
    content = <Library key={`${view}${cursor}`} initial={videos} models={models} savedOnly={view === "saved"} />;
  }
  return (
    <>
      <PageHeader title="My creations" action={<ButtonLink href="/studio/text" variant="primary">New video</ButtonLink>}>Only you can see these.</PageHeader>
      <nav aria-label="Library views" className="mb-6 flex gap-1 overflow-x-auto border-b border-line/70">
        {VIEWS.map(([id, label]) => (
          <Link key={id} href={`/creations?view=${id}`} aria-current={id === view ? "page" : undefined} className={clsx("shrink-0 border-b-2 px-3.5 pt-1 pb-2.5", id === view ? "border-violet font-semibold" : "border-transparent text-soft hover:text-ink")}>{label}</Link>
        ))}
      </nav>
      {content}
      {(last || cursor) && (
        <div className="mt-6 flex justify-center gap-2">
          {cursor && <ButtonLink href={`/creations?view=${view}`}>Back to newest</ButtonLink>}
          {last && <ButtonLink href={`/creations?view=${view}&before=${encodeURIComponent(last)}`}>Older</ButtonLink>}
        </div>
      )}
    </>
  );
}
