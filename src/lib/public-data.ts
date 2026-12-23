import "server-only";
import { createClient } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "@/lib/env";
import type { Plan } from "@/lib/types";

export interface ShowcaseItem {
  id: string;
  title: string;
  prompt: string;
  model_name: string;
  url: string;
}

/** Reads what any visitor may see. Returns nulls when the database is not connected, so the page still renders. */
export async function getPublicData(): Promise<{ plans: Plan[] | null; showcase: ShowcaseItem[] }> {
  if (!isSupabaseConfigured()) return { plans: null, showcase: [] };
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
  const [plans, showcase] = await Promise.all([
    db.from("plans").select("*").order("sort"),
    db.from("showcase_items").select("*").order("created_at", { ascending: false }).limit(6),
  ]);
  return {
    plans: plans.data as Plan[] | null,
    showcase: (showcase.data ?? []).map((s) => ({ ...s, url: db.storage.from("showcase").getPublicUrl(s.path).data.publicUrl })),
  };
}
