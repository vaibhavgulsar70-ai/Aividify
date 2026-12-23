import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { adminDb } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/env";
import type { Plan, Profile, Subscription } from "@/lib/types";

/** Verifies the session with Supabase Auth, then loads the profile (and role) from the database. */
export const getProfile = cache(async (): Promise<Profile | null> => {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", data.user.id).maybeSingle();
  return profile as Profile | null;
});

export async function requireProfile() {
  const profile = await getProfile();
  if (!profile) redirect("/login");
  return profile;
}

/** Non-admins get a 404, so the page does not reveal that it exists. */
export async function requireAdminPage() {
  const profile = await requireProfile();
  if (profile.role !== "admin" || profile.suspended) notFound();
  return profile;
}

export interface Account {
  profile: Profile;
  subscription: Subscription;
  /** The plan whose limits apply right now. */
  plan: Plan;
  credits: number;
  held: number;
}

export const getAccount = cache(async (): Promise<Account> => {
  const profile = await requireProfile();
  const db = adminDb();
  await db.rpc("refill_due_subscriptions", { p_user: profile.id });
  const [{ data: subscription }, { data: credits }] = await Promise.all([
    db.from("subscriptions").select("*").eq("user_id", profile.id).single(),
    db.from("credit_accounts").select("balance, held").eq("user_id", profile.id).single(),
  ]);
  const live = ["active", "trialing", "past_due"].includes(subscription!.status);
  const { data: plan } = await db.from("plans").select("*").eq("id", live ? subscription!.plan_id : "free").single();
  return {
    profile,
    subscription: subscription as Subscription,
    plan: plan as Plan,
    credits: credits!.balance - credits!.held,
    held: credits!.held,
  };
});
