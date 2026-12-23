import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApiError, rateLimit, readJson, route } from "@/lib/http";
import { adminDb } from "@/lib/supabase/admin";
import { UPLOAD_RULES } from "@/lib/media/rules";

const schema = z.strictObject({
  kind: z.enum(["image", "video", "audio"]),
  name: z.string().min(1).max(200),
  mime: z.string().max(60),
  size: z.number().int().positive(),
});

/** Step 1: check the claim and hand out a one-time upload address for a path the server chose. */
export const POST = route(async ({ request, profile }) => {
  await rateLimit(`upload:${profile.id}`, 30, 300);
  const { kind, name, mime, size } = await readJson(request, schema);
  const rules = UPLOAD_RULES[kind];
  const extension = rules.types[mime];
  if (!extension) throw new ApiError(415, "FILE_TYPE", `This file type isn't supported. Use ${rules.hint}.`);
  if (size > rules.maxBytes) throw new ApiError(413, "FILE_SIZE", `This file is too large. Use ${rules.hint}.`);

  const id = randomUUID();
  const path = `${profile.id}/${id}.${extension}`;
  const db = adminDb();
  const { error } = await db.from("assets").insert({ id, user_id: profile.id, kind, name, path, mime, size_bytes: size });
  if (error) throw new Error(error.message);
  const signed = await db.storage.from("assets").createSignedUploadUrl(path);
  if (signed.error) throw new Error(signed.error.message);
  return { id, url: signed.data.signedUrl };
});
