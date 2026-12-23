import type { Metadata } from "next";
import { Clapperboard, Film, Image as ImageIcon, Megaphone, PersonStanding, ScissorsLineDashed, ScrollText, Smartphone, Type } from "lucide-react";
import Link from "next/link";
import { JobList } from "@/components/app/job-list";
import { ButtonLink, PageHeader, Panel } from "@/components/ui";
import { getAccount } from "@/lib/auth";
import { date, number } from "@/lib/format";
import { getCatalog } from "@/lib/generation/catalog";
import { listJobs } from "@/lib/jobs/service";
import { adminDb } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Dashboard" };

const START = [
  { href: "/studio/text", label: "Text to video", icon: Type }, { href: "/studio/image", label: "Image to video", icon: ImageIcon },
  { href: "/studio/video", label: "Video to video", icon: Film }, { href: "/studio/character", label: "Character", icon: PersonStanding },
  { href: "/studio/story", label: "Story", icon: ScrollText }, { href: "/studio/ads", label: "Advert", icon: Megaphone },
  { href: "/studio/cinematic", label: "Cinematic", icon: Clapperboard }, { href: "/studio/social", label: "Social", icon: Smartphone },
];

export default async function DashboardPage() {
  const { profile, plan, credits, held, subscription } = await getAccount();
  const db = adminDb();
  const [jobs, models, { count: videos }, { data: projects }] = await Promise.all([
    listJobs(profile.id, { limit: 8 }), getCatalog(plan),
    db.from("videos").select("id", { count: "exact", head: true }).eq("user_id", profile.id),
    db.from("projects").select("id, name, kind, updated_at").eq("user_id", profile.id).order("updated_at", { ascending: false }).limit(5),
  ]);
  const ready = models.filter((m) => m.available).length;

  return (
    <>
      <PageHeader title={`Hello${profile.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}`} action={<ButtonLink href="/creations">Open My creations</ButtonLink>}>
        {ready ? `${ready} of ${models.length} models are ready to use on your plan.` : "No AI model is connected yet, so generation is off. Everything else works."}
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
        {START.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className="glass flex min-h-28 flex-col justify-between rounded-2xl p-4 transition hover:-translate-y-0.5 hover:border-violet/50">
            <Icon className="size-6 text-violet" strokeWidth={1.6} /><span className="font-semibold">{label}</span>
          </Link>
        ))}
      </div>

      <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel>
          <div className="mb-4 flex items-center justify-between"><h2 className="text-xl font-semibold">Latest generations</h2><Link href="/creations?view=history" className="text-[15px] text-[#b99bff] hover:underline">Full history</Link></div>
          <JobList initial={jobs} models={Object.fromEntries(models.map((m) => [m.id, m.name]))} />
        </Panel>
        <div className="space-y-5">
          <Panel>
            <h2 className="text-xl font-semibold">{plan.name} plan</h2>
            <p className="mt-3 font-display text-5xl font-bold tabular-nums">{number(credits)}</p>
            <p className="text-soft">credits to spend{held ? `, plus ${number(held)} reserved` : ""}</p>
            <dl className="mt-4 space-y-1.5 text-[15px]">
              <div className="flex justify-between"><dt className="text-soft">{subscription.cancel_at_period_end ? "Ends" : "Next credits"}</dt><dd>{date(subscription.current_period_end)}</dd></div>
              <div className="flex justify-between"><dt className="text-soft">Videos in your library</dt><dd>{number(videos ?? 0)}</dd></div>
            </dl>
            <div className="mt-5 flex gap-2"><ButtonLink href="/pricing" variant="primary" className="flex-1">Change plan</ButtonLink><ButtonLink href="/credits" className="flex-1">Credits</ButtonLink></div>
          </Panel>
          <Panel>
            <h2 className="mb-2 text-xl font-semibold">Recent projects</h2>
            {projects?.length ? projects.map((p) => (
              <Link key={p.id} href={p.kind === "editor" ? `/editor/${p.id}` : `/studio/story/${p.id}`} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-raised/60">
                {p.kind === "editor" ? <ScissorsLineDashed className="size-5 text-blue" /> : p.kind === "ad" ? <Megaphone className="size-5 text-violet" /> : <ScrollText className="size-5 text-violet" />}
                <span className="min-w-0 flex-1 truncate">{p.name}</span><span className="text-sm text-faint">{date(p.updated_at)}</span>
              </Link>
            )) : <p className="text-soft">Stories, ads and edits you start will show up here.</p>}
          </Panel>
        </div>
      </div>
    </>
  );
}
