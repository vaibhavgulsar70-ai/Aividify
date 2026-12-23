import { z } from "zod";
import { rateLimit, readJson, route } from "@/lib/http";
import { adminDb } from "@/lib/supabase/admin";

const schema = z.strictObject({
  subject: z.string().trim().min(3).max(160),
  category: z.enum(["general", "billing", "generation", "account"]),
  body: z.string().trim().min(1).max(5000),
});

export const POST = route(async ({ request, profile }) => {
  await rateLimit(`support:${profile.id}`, 5, 3600);
  const { subject, category, body } = await readJson(request, schema);
  const db = adminDb();
  const { data, error } = await db.from("support_tickets").insert({ user_id: profile.id, subject, category }).select("id").single();
  if (error) throw new Error(error.message);
  const message = await db.from("support_messages").insert({ ticket_id: data.id, author_id: profile.id, body });
  if (message.error) throw new Error(message.error.message);
  return { id: data.id };
});
