import "server-only";
import { resolutionLabel } from "@/lib/format";
import { adminDb } from "@/lib/supabase/admin";
import type { Plan } from "@/lib/types";
import type { ModelView } from "./schema";

/** Models a user may see, each with an honest availability flag. */
export async function getCatalog(plan: Plan): Promise<ModelView[]> {
  const { data, error } = await adminDb()
    .from("ai_models")
    .select("id, name, description, modes, capabilities, credits_per_second, ai_providers (name, enabled, key_last4)")
    .eq("enabled", true)
    .order("sort");
  if (error) throw new Error(error.message);
  return data.map((m) => {
    const provider = m.ai_providers as unknown as { name: string; enabled: boolean; key_last4: string | null };
    const reason = !provider.key_last4
      ? "Not connected yet"
      : !provider.enabled
        ? "Temporarily unavailable"
        : plan.model_ids && !plan.model_ids.includes(m.id)
          ? `Not in the ${plan.name} plan`
          : Math.min(...m.capabilities.resolutions) > plan.max_resolution
            ? `Needs a plan with ${resolutionLabel(Math.min(...m.capabilities.resolutions))}`
            : null;
    return {
      id: m.id, name: m.name, description: m.description, provider: provider.name, modes: m.modes,
      capabilities: m.capabilities, credits: m.credits_per_second, available: !reason, reason,
    };
  });
}
