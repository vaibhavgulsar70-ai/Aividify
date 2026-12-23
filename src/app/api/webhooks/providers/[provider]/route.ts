import { after, NextResponse, type NextRequest } from "next/server";
import { isUuid } from "@/lib/http";
import { adminDb } from "@/lib/supabase/admin";
import { getAdapter, getProviderKey } from "@/lib/providers";
import { runWorker } from "@/lib/jobs/worker";

export const maxDuration = 300;

/**
 * A webhook is only a nudge: after the signature check we ask the provider's API for the real
 * status. A forged or replayed payload therefore cannot complete, fail or refund a job.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const jobId = request.nextUrl.searchParams.get("job") ?? "";
  const adapter = getAdapter(provider);
  if (!adapter?.verifyWebhook || !isUuid(jobId)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await request.text();
  const eventId = await adapter.verifyWebhook(await getProviderKey(provider), request.headers, body);
  if (!eventId) return NextResponse.json({ error: "Invalid signature" }, { status: 401 });

  const db = adminDb();
  const { error } = await db.from("webhook_events").insert({ source: provider, event_id: `${eventId}:${jobId}` });
  if (error?.code === "23505") return NextResponse.json({ received: true });
  await db.from("generation_jobs").update({ next_run_at: new Date().toISOString() }).eq("id", jobId).eq("provider_id", provider).eq("status", "processing");
  after(() => runWorker({ jobId }));
  return NextResponse.json({ received: true });
}
