import { z } from "zod";
import { ApiError, rateLimit, readJson, route } from "@/lib/http";
import { adminDb } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { stripe } from "@/lib/billing/stripe";

export const PATCH = route(async ({ request, profile }) => {
  const changes = await readJson(request, z.strictObject({ full_name: z.string().trim().max(120), company: z.string().trim().max(120) }));
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update(changes).eq("id", profile.id);
  if (error) throw new Error(error.message);
});

/** Permanently deletes the account and every file in it, after the password is entered again. */
export const DELETE = route(async ({ request, profile }) => {
  await rateLimit(`delete-account:${profile.id}`, 5, 3600);
  const { password } = await readJson(request, z.strictObject({ password: z.string().min(1).max(200) }));
  const supabase = await createClient();
  const { error: wrong } = await supabase.auth.signInWithPassword({ email: profile.email, password });
  if (wrong) throw new ApiError(403, "WRONG_PASSWORD", "That password isn't right.");
  const db = adminDb();
  const { count } = await db.from("generation_jobs").select("id", { count: "exact", head: true }).eq("user_id", profile.id).in("status", ["queued", "submitting", "processing", "finalizing"]);
  if (count) throw new ApiError(409, "ACTIVE_JOBS", "Wait for your running generations to finish, or cancel them, before deleting the account.");
  const { data: sub } = await db.from("subscriptions").select("stripe_subscription_id").eq("user_id", profile.id).single();
  if (sub?.stripe_subscription_id) await stripe().subscriptions.cancel(sub.stripe_subscription_id);
  for (const [bucket, table] of [["assets", "assets"], ["videos", "videos"]] as const) {
    for (;;) {
      const { data } = await db.from(table).select("id, path").eq("user_id", profile.id).limit(500);
      if (!data?.length) break;
      const removed = await db.storage.from(bucket).remove(data.map((f) => f.path));
      if (removed.error) throw new Error(removed.error.message);
      const { error } = await db.from(table).delete().in("id", data.map((f) => f.id));
      if (error) throw new Error(error.message);
    }
  }
  const { error } = await db.auth.admin.deleteUser(profile.id);
  if (error) throw new Error(error.message);
  await supabase.auth.signOut();
});
