import type { Metadata } from "next";
import { NewTicket, TicketList, type Ticket } from "@/components/app/support";
import { PageHeader, Panel } from "@/components/ui";
import { requireProfile } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Help and support" };

const GUIDES = [
  ["Write a prompt that works", "Name the subject, what it does, where it is, and how the camera sees it. One action per shot works best. Style, camera and light chips add the technical words for you."],
  ["Why is a model marked unavailable?", "Its provider isn't connected, is paused, or your plan doesn't include it. The badge on the model says which. Nothing is charged for an unavailable model."],
  ["When do I pay credits?", "Credits are reserved when you press Generate and charged when the provider accepts the request. If the provider turns it away, the reservation is dropped. If it fails later for a technical reason, you get a refund."],
  ["Keep characters alike across scenes", "In Story to video, give each character a name and a fixed look, and use the same name in every scene. For the strongest match, add a reference image."],
  ["A generation is taking long", "Most shots take one to several minutes, and busy hours take longer. You can close the page. After an hour without an answer we stop and refund the credits."],
  ["Editing and exporting", "The editor renders on your own device, so keep the tab open while it exports. A recent version of Chrome, Edge or Safari works best."],
];

export default async function HelpPage({ searchParams }: { searchParams: Promise<{ topic?: string }> }) {
  const { topic } = await searchParams;
  const profile = await requireProfile();
  const { data } = await adminDb().from("support_tickets").select("id, subject, category, status, updated_at, support_messages (id, body, from_staff, created_at)").eq("user_id", profile.id).order("updated_at", { ascending: false }).limit(30);
  return (
    <>
      <PageHeader title="Help and support" />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <Panel>
            <h2 className="mb-2 text-xl font-semibold">Quick answers</h2>
            {GUIDES.map(([q, a]) => (
              <details key={q} className="group border-b border-line/60 last:border-0">
                <summary className="flex list-none justify-between gap-3 py-3.5 font-medium">{q}<span className="text-violet transition group-open:rotate-45" aria-hidden>+</span></summary>
                <p className="pb-4 text-soft">{a}</p>
              </details>
            ))}
          </Panel>
          <TicketList tickets={(data ?? []) as Ticket[]} />
        </div>
        <NewTicket topic={["billing", "generation", "account"].includes(topic ?? "") ? topic! : "general"} />
      </div>
    </>
  );
}
