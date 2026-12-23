import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApiError, rateLimit, readJson, route } from "@/lib/http";
import { adminDb } from "@/lib/supabase/admin";
import { MAX_VIDEO_BYTES } from "@/lib/media/storage";

const schema = z.strictObject({ mime: z.enum(["video/mp4", "video/webm"]), size: z.number().int().positive() });

/** The editor renders in the browser, then uploads the result here to keep it in My Creations. */
export const POST = route(async ({ request, profile }) => {
  await rateLimit(`export:${profile.id}`, 20, 3600);
  const { mime, size } = await readJson(request, schema);
  if (size > MAX_VIDEO_BYTES) throw new ApiError(413, "FILE_SIZE", "This export is larger than 500 MB. Lower the resolution or download it instead.");
  const id = randomUUID();
  const { data, error } = await adminDb().storage.from("videos").createSignedUploadUrl(`${profile.id}/${id}.${mime === "video/mp4" ? "mp4" : "webm"}`);
  if (error) throw new Error(error.message);
  return { id, url: data.signedUrl };
});
