import { NextResponse } from "next/server";
import { ApiError, requireUuid, route } from "@/lib/http";
import { adminDb } from "@/lib/supabase/admin";
import { signedUrl } from "@/lib/media/storage";

export const GET = route<{ id: string }>(async ({ profile, params }) => {
  const { data } = await adminDb().from("assets").select("path").eq("id", requireUuid(params.id)).eq("user_id", profile.id).eq("status", "ready").maybeSingle();
  if (!data) throw new ApiError(404, "NOT_FOUND", "File not found.");
  return NextResponse.redirect(await signedUrl("assets", data.path, 3600), { headers: { "Cache-Control": "private, max-age=1800" } });
});
