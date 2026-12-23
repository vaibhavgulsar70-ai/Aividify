import { z } from "zod";
import { ApiError, rateLimit, readJson, requireUuid, route } from "@/lib/http";
import { adminDb } from "@/lib/supabase/admin";

/** Reply to your own ticket, which reopens it. */
export const POST = route<{ id: string }>(async ({ request, profile, params }) => {
  await rateLimit(`support-reply:${profile.id}`, 20, 3600);
  const { body } = await readJson(request, z.strictObject({ body: z.string().trim().min(1).max(5000) }));
  const db = adminDb();
  const { data } = await db.from("support_tickets").update({ status: "open" }).eq("id", requireUuid(params.id)).eq("user_id", profile.id).select("id").maybeSingle();
  if (!data) throw new ApiError(404, "NOT_FOUND", "Ticket not found.");
  const { error } = await db.from("support_messages").insert({ ticket_id: data.id, author_id: profile.id, body });
  if (error) throw new Error(error.message);
});
