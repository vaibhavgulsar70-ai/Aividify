import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApiError, dbError, route } from "@/lib/http";
import { adminDb } from "@/lib/supabase/admin";
import { encryptSecret } from "@/lib/crypto";
import { getAdapter, getProviderKey, logProviderError } from "@/lib/providers";
import { ProviderError } from "@/lib/providers/types";
import { capabilitiesSchema, creditsSchema, MODES, requestMapSchema } from "@/lib/generation/schema";
import type { Profile } from "@/lib/types";

export const maxDuration = 60;

function check(error: { message: string } | null) {
  if (error) throw dbError(error);
}

function action<S extends z.ZodType>(schema: S, run: (input: z.infer<S>, admin: Profile) => Promise<object | void>) {
  return async (body: unknown, admin: Profile) => {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new ApiError(400, "INVALID", `${issue.path.join(".") || "Input"}: ${issue.message}`);
    }
    return run(parsed.data, admin);
  };
}

const slug = z.string().regex(/^[a-z0-9._-]{2,60}$/, "Use lowercase letters, numbers, dots and dashes.");

const settings: Record<string, z.ZodType> = {
  generation_enabled: z.boolean(),
  signups_enabled: z.boolean(),
  refund_content_rejections: z.boolean(),
  job_timeout_minutes: z.number().int().min(5).max(720),
  announcement: z.string().max(300),
  credit_packs: z.array(z.strictObject({ id: slug, credits: z.number().int().positive(), price_cents: z.number().int().min(50) })).max(8),
};

const actions = {
  "user-update": action(
    z.strictObject({ id: z.uuid(), role: z.enum(["user", "admin"]).optional(), suspended: z.boolean().optional() }),
    async ({ id, ...changes }, admin) => {
      if (id === admin.id) throw new ApiError(400, "SELF", "You can't change your own role or suspend yourself.");
      check((await adminDb().from("profiles").update(changes).eq("id", id)).error);
    },
  ),
  "user-plan": action(z.strictObject({ id: z.uuid(), plan: slug }), async ({ id, plan }) => {
    const db = adminDb();
    const { data: sub } = await db.from("subscriptions").select("source").eq("user_id", id).single();
    if (sub?.source === "stripe") throw new ApiError(409, "STRIPE_MANAGED", "This user pays through Stripe. Change or cancel the subscription there first.");
    check((await db.from("subscriptions").update({ plan_id: plan, source: plan === "free" ? "free" : "manual", status: "active" }).eq("user_id", id)).error);
  }),
  "user-credits": action(
    z.strictObject({ id: z.uuid(), amount: z.number().int().min(-1_000_000).max(1_000_000).refine((n) => n !== 0, "Enter an amount."), reason: z.string().trim().min(3).max(200), key: z.uuid() }),
    async ({ id, amount, reason, key }, admin) => {
      const { error } = await adminDb().rpc("apply_credits", { p_user: id, p_type: "adjustment", p_amount: amount, p_description: reason, p_key: `admin:${key}`, p_actor: admin.id });
      if (error?.message === "INSUFFICIENT_CREDITS") throw new ApiError(409, "INSUFFICIENT_CREDITS", "The user doesn't have that many free credits to remove.");
      check(error);
    },
  ),
  "plan-save": action(
    z.strictObject({
      id: slug, name: z.string().trim().min(1).max(60), tagline: z.string().max(120), price_cents: z.number().int().min(0), monthly_credits: z.number().int().min(0),
      daily_generations: z.number().int().positive(), max_concurrent_jobs: z.number().int().positive(), max_resolution: z.union([z.literal(480), z.literal(720), z.literal(1080), z.literal(2160)]),
      max_duration: z.number().int().positive(), model_ids: z.array(slug).nullable(), features: z.array(z.string().max(100)).max(12),
      stripe_price_id: z.string().regex(/^price_\w+$/, "A Stripe price id starts with price_").nullable(), contact_sales: z.boolean(), is_active: z.boolean(),
    }),
    async ({ id, ...plan }) => {
      if (id === "free" && !plan.is_active) throw new ApiError(400, "FREE_REQUIRED", "The free plan must stay active: new accounts start on it.");
      check((await adminDb().from("plans").update(plan).eq("id", id)).error);
    },
  ),
  "provider-key": action(z.strictObject({ id: slug, key: z.string().trim().min(8).max(500).nullable() }), async ({ id, key }) => {
    if (!getAdapter(id)) throw new ApiError(404, "NOT_FOUND", "Unknown provider.");
    check((await adminDb().from("ai_providers").update({
      key_ciphertext: key && encryptSecret(key, `provider:${id}`), key_last4: key && key.slice(-4), key_updated_at: new Date().toISOString(),
      last_check_at: null, last_check_ok: null, last_check_error: null,
    }).eq("id", id)).error);
  }),
  "provider-toggle": action(z.strictObject({ id: slug, enabled: z.boolean() }), async ({ id, enabled }) => {
    check((await adminDb().from("ai_providers").update({ enabled }).eq("id", id)).error);
  }),
  "provider-test": action(z.strictObject({ id: slug }), async ({ id }) => {
    const key = await getProviderKey(id);
    if (!key) throw new ApiError(409, "NO_KEY", "Add an API key first.");
    let problem: string | null = null;
    try {
      await getAdapter(id)!.checkKey(key);
    } catch (error) {
      problem = error instanceof ProviderError && error.code === "auth" ? "The provider rejected this key." : `The check failed: ${(error as Error).message}`;
      await logProviderError({ provider_id: id, stage: "check", code: error instanceof ProviderError ? error.code : "internal", message: (error as Error).message });
    }
    await adminDb().from("ai_providers").update({ last_check_at: new Date().toISOString(), last_check_ok: !problem, last_check_error: problem }).eq("id", id);
    return { ok: !problem, message: problem ?? "The key works." };
  }),
  "model-toggle": action(z.strictObject({ id: slug, enabled: z.boolean() }), async ({ id, enabled }) => {
    check((await adminDb().from("ai_models").update({ enabled }).eq("id", id)).error);
  }),
  "model-save": action(
    z.strictObject({
      id: slug, provider_id: slug, name: z.string().trim().min(1).max(80), description: z.string().max(300), modes: z.array(z.enum(MODES)).min(1),
      capabilities: capabilitiesSchema, request_map: requestMapSchema, credits_per_second: creditsSchema,
    }),
    async (model) => {
      if (!getAdapter(model.provider_id)) throw new ApiError(400, "INVALID", "Unknown provider.");
      const noEndpoint = model.modes.find((m) => !model.request_map.endpoints[m]);
      if (noEndpoint) throw new ApiError(400, "INVALID", `request_map.endpoints is missing ${noEndpoint}.`);
      const noPrice = model.capabilities.resolutions.find((r) => !model.credits_per_second[String(r)]);
      if (noPrice) throw new ApiError(400, "INVALID", `credits_per_second is missing a price for ${noPrice}p.`);
      check((await adminDb().from("ai_models").upsert(model)).error);
    },
  ),
  "ticket-reply": action(z.strictObject({ id: z.uuid(), body: z.string().trim().min(1).max(5000) }), async ({ id, body }, admin) => {
    const db = adminDb();
    check((await db.from("support_messages").insert({ ticket_id: id, author_id: admin.id, from_staff: true, body })).error);
    check((await db.from("support_tickets").update({ status: "answered" }).eq("id", id)).error);
  }),
  "ticket-status": action(z.strictObject({ id: z.uuid(), status: z.enum(["open", "answered", "closed"]) }), async ({ id, status }) => {
    check((await adminDb().from("support_tickets").update({ status }).eq("id", id)).error);
  }),
  "setting-save": action(z.strictObject({ key: z.string(), value: z.unknown() }), async ({ key, value }) => {
    const parsed = settings[key]?.safeParse(value);
    if (!parsed?.success) throw new ApiError(400, "INVALID", "That value isn't valid for this setting.");
    check((await adminDb().from("platform_settings").upsert({ key, value: parsed.data })).error);
  }),
  // Copies one of the admin's own videos to the public bucket. Other users' videos are never publishable.
  "showcase-add": action(z.strictObject({ videoId: z.uuid(), title: z.string().trim().min(1).max(100) }), async ({ videoId, title }, admin) => {
    const db = adminDb();
    const { data: video } = await db.from("videos").select("path, mime, source, generation_jobs (params, ai_models (name))").eq("id", videoId).eq("user_id", admin.id).maybeSingle();
    if (!video) throw new ApiError(404, "NOT_FOUND", "Choose one of your own videos.");
    const job = video.generation_jobs as unknown as { params: { user_prompt?: string }; ai_models: { name: string } } | null;
    if (video.source !== "generated" || !job) throw new ApiError(400, "INVALID", "Only videos made by a connected model can be shown as examples.");
    const path = `${randomUUID()}.${video.mime === "video/webm" ? "webm" : "mp4"}`;
    check((await db.storage.from("videos").copy(video.path, path, { destinationBucket: "showcase" })).error);
    check((await db.from("showcase_items").insert({ title, prompt: job.params.user_prompt ?? "", model_name: job.ai_models.name, path })).error);
  }),
  "showcase-remove": action(z.strictObject({ id: z.uuid() }), async ({ id }) => {
    const db = adminDb();
    const { data } = await db.from("showcase_items").delete().eq("id", id).select("path").maybeSingle();
    if (data) await db.storage.from("showcase").remove([data.path]);
  }),
};

export const POST = route<{ action: string }>(
  async ({ request, profile, params }) => {
    if (!Object.hasOwn(actions, params.action)) throw new ApiError(404, "NOT_FOUND", "Not found.");
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const result = await actions[params.action as keyof typeof actions](body, profile);
    // Never write a provider key to the log.
    const detail = params.action === "provider-key" ? { id: body?.id, removed: body?.key === null } : body;
    await adminDb().from("audit_log").insert({ actor_id: profile.id, action: params.action, target: String(body?.id ?? body?.key ?? body?.videoId ?? ""), detail });
    return result ?? { ok: true };
  },
  { admin: true },
);
