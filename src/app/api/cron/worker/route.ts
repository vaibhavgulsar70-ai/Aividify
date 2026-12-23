import { NextResponse, type NextRequest } from "next/server";
import { requireEnv } from "@/lib/env";
import { safeEqual } from "@/lib/crypto";
import { runMaintenance, runWorker } from "@/lib/jobs/worker";

export const maxDuration = 300;

/** Call every minute with "Authorization: Bearer CRON_SECRET". Vercel Cron sends that header itself. */
export async function GET(request: NextRequest) {
  if (!safeEqual(request.headers.get("authorization") ?? "", `Bearer ${requireEnv("CRON_SECRET")}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const processed = await runWorker({ limit: 25 });
  if (request.nextUrl.searchParams.get("maintenance") !== "0") await runMaintenance();
  return NextResponse.json({ processed });
}
export const POST = GET;
