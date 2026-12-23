import { z } from "zod";
import { rateLimit, readJson, route } from "@/lib/http";
import { adminDb } from "@/lib/supabase/admin";
import { ASPECTS } from "@/lib/generation/schema";
import { emptyDoc } from "@/lib/editor/model";
import { storyDataSchema } from "@/lib/story/model";

const name = z.string().trim().min(1).max(160);
const schema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("editor"), name, aspect: z.enum(ASPECTS).default("16:9") }),
  z.strictObject({ kind: z.literal("story"), name, data: storyDataSchema }),
  z.strictObject({ kind: z.literal("ad"), name, data: storyDataSchema }),
]);

export const POST = route(async ({ request, profile }) => {
  await rateLimit(`project:${profile.id}`, 40, 3600);
  const body = await readJson(request, schema);
  const data = body.kind === "editor" ? emptyDoc(body.aspect) : body.data;
  const { data: project, error } = await adminDb().from("projects").insert({ user_id: profile.id, kind: body.kind, name: body.name, data }).select("id").single();
  if (error) throw new Error(error.message);
  return { id: project.id };
});
