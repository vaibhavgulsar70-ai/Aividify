import { NextResponse } from "next/server";
import { ApiError, requireUuid, route } from "@/lib/http";
import { adminDb } from "@/lib/supabase/admin";
import { signedUrl } from "@/lib/media/storage";

/** Private files: the owner gets a link that expires in an hour. */
export const GET = route<{ id: string }>(async ({ request, profile, params }) => {
  const { data } = await adminDb().from("videos").select("path, title, mime").eq("id", requireUuid(params.id)).eq("user_id", profile.id).maybeSingle();
  if (!data) throw new ApiError(404, "NOT_FOUND", "Video not found.");
  const extension = data.mime === "video/webm" ? "webm" : data.mime === "video/quicktime" ? "mov" : "mp4";
  const name = `${data.title.replace(/[^\p{L}\p{N} _-]+/gu, "").trim().slice(0, 60) || "aividify"}.${extension}`;
  const download = request.nextUrl.searchParams.has("download") ? name : undefined;
  return NextResponse.redirect(await signedUrl("videos", data.path, 3600, download), {
    headers: { "Cache-Control": download ? "no-store" : "private, max-age=1800" },
  });
});
