import "server-only";
import { z } from "zod";
import { adminDb } from "@/lib/supabase/admin";
import { ApiError, dbError } from "@/lib/http";
import { ASPECTS, MODES, RESOLUTIONS, type Capabilities } from "@/lib/generation/schema";
import { billedSeconds, quote, settingsProblem } from "@/lib/generation/settings";
import { composePrompt } from "@/lib/generation/options";
import { ACTIVE_STATUSES, type Job, type JobView, type VideoView } from "@/lib/types";

const id = z.string().max(40).optional();

export const generationSchema = z.strictObject({
  workflow: z.enum(["text", "image", "video", "character", "cinematic", "social", "story", "ad"]),
  mode: z.enum(MODES),
  modelId: z.string().max(60),
  prompt: z.string().max(5000),
  presets: z.strictObject({ style: id, camera: id, light: id, shot: id, expression: id, platform: id, faithful: z.boolean().optional() }),
  settings: z.strictObject({
    aspect: z.enum(ASPECTS).optional(),
    resolution: z.union(RESOLUTIONS.map((r) => z.literal(r))),
    duration: z.number().int().positive().optional(),
    negativePrompt: z.string().max(500).optional(),
    seed: z.number().int().min(0).max(2147483000).optional(),
    audio: z.boolean().optional(),
    creativity: z.number().min(0).max(1).optional(),
    motion: z.number().min(0).max(1).optional(),
  }),
  count: z.number().int().min(1).max(4),
  inputAssetId: z.uuid().optional(),
  referenceAssetId: z.uuid().optional(),
  projectId: z.uuid().optional(),
  sceneId: z.uuid().optional(),
  /** Made once per click, so a double click or a network retry cannot charge twice. */
  idempotencyKey: z.uuid(),
});
export type GenerationInput = z.infer<typeof generationSchema>;

async function loadAsset(assetId: string | undefined, userId: string, kind: "image" | "video", label: string) {
  if (!assetId) throw new ApiError(400, "MISSING_FILE", `Upload ${label} first.`);
  const { data } = await adminDb().from("assets").select("id, kind, status, duration_seconds").eq("id", assetId).eq("user_id", userId).maybeSingle();
  if (!data || data.status !== "ready" || data.kind !== kind) throw new ApiError(400, "MISSING_FILE", `Upload ${label} first.`);
  return data;
}

export async function createGeneration(userId: string, input: GenerationInput): Promise<Job[]> {
  const db = adminDb();
  const { data: model } = await db
    .from("ai_models")
    .select("capabilities, credits_per_second, modes, ai_providers (enabled, key_last4)")
    .eq("id", input.modelId)
    .eq("enabled", true)
    .maybeSingle();
  const provider = model?.ai_providers as unknown as { enabled: boolean; key_last4: string | null } | undefined;
  if (!model || !provider?.enabled || !provider.key_last4) {
    throw new ApiError(409, "MODEL_UNAVAILABLE", "This model isn't connected right now. Pick another model.");
  }
  if (!model.modes.includes(input.mode)) throw new ApiError(400, "MODE_UNSUPPORTED", "This model doesn't support that workflow.");
  const caps = model.capabilities as Capabilities;

  let sourceSeconds: number | undefined;
  if (input.mode === "image_to_video") await loadAsset(input.inputAssetId, userId, "image", "an image");
  if (input.mode === "video_to_video") {
    sourceSeconds = Number((await loadAsset(input.inputAssetId, userId, "video", "a video")).duration_seconds);
  }
  if (input.mode === "character") {
    await loadAsset(input.inputAssetId, userId, "image", "a character image");
    sourceSeconds = Number((await loadAsset(input.referenceAssetId, userId, "video", "a performance video")).duration_seconds);
  }
  const problem = settingsProblem(caps, input.mode, input.settings, sourceSeconds);
  if (problem) throw new ApiError(400, "UNSUPPORTED_SETTING", problem);

  let prompt = "";
  if (caps.prompt_max > 0) {
    if (!input.prompt.trim()) throw new ApiError(400, "MISSING_PROMPT", "Describe the video you want.");
    prompt = composePrompt({ prompt: input.prompt, ...input.presets });
    if (prompt.length > caps.prompt_max) {
      throw new ApiError(400, "PROMPT_TOO_LONG", `This model accepts ${caps.prompt_max} characters. With your presets the prompt has ${prompt.length}.`);
    }
  }
  const cost = quote(caps, model.credits_per_second, input.settings, sourceSeconds);
  if (cost === null) throw new ApiError(409, "NO_PRICE", "This resolution has no price yet. Pick another one.");

  if (input.projectId) {
    const { data } = await db.from("projects").select("id").eq("id", input.projectId).eq("user_id", userId).maybeSingle();
    if (!data) throw new ApiError(404, "NOT_FOUND", "Project not found.");
  }
  if (input.sceneId) {
    const { data } = await db.from("project_scenes").select("id").eq("id", input.sceneId).eq("user_id", userId).eq("project_id", input.projectId ?? "").maybeSingle();
    if (!data) throw new ApiError(404, "NOT_FOUND", "Scene not found.");
  }

  const { data: jobs, error } = await db.rpc("create_generation_jobs", {
    p_user: userId, p_count: input.count, p_cost_each: cost, p_duration: billedSeconds(caps, input.settings, sourceSeconds),
    p_resolution: input.settings.resolution, p_workflow: input.workflow, p_mode: input.mode, p_model: input.modelId, p_prompt: prompt,
    p_params: { user_prompt: input.prompt.trim(), presets: input.presets, settings: input.settings },
    p_idempotency_key: input.idempotencyKey, p_project: input.projectId ?? null, p_scene: input.sceneId ?? null,
    p_input_asset: input.inputAssetId ?? null, p_reference_asset: input.referenceAssetId ?? null,
  });
  if (error) throw dbError(error);
  if (input.sceneId) await db.from("project_scenes").update({ job_id: jobs[0].id }).eq("id", input.sceneId);
  return jobs as Job[];
}

export function toVideoView(v: Record<string, unknown>): VideoView {
  const job = v.generation_jobs as { model_id?: string } | null | undefined;
  return {
    id: v.id as string, title: v.title as string, saved: v.saved as boolean, source: v.source as VideoView["source"], mime: v.mime as string,
    width: v.width as number | null, height: v.height as number | null, duration: v.duration_seconds === null ? null : Number(v.duration_seconds),
    createdAt: v.created_at as string, modelId: job?.model_id ?? null,
  };
}

const JOB_COLUMNS = "*, videos (*)";

function toJobView(j: Job & { videos: unknown }): JobView {
  const video = Array.isArray(j.videos) ? j.videos[0] : j.videos;
  const { settings, presets } = j.params;
  return {
    id: j.id, batchId: j.batch_id, sceneId: j.scene_id, projectId: j.project_id, workflow: j.workflow, mode: j.mode, modelId: j.model_id,
    prompt: String(j.params.user_prompt ?? j.prompt), params: { settings, presets }, inputAssetId: j.input_asset_id, referenceAssetId: j.reference_asset_id,
    status: j.status, progress: j.progress === null ? null : Number(j.progress), queuePosition: (j.provider_state.queuePosition as number | undefined) ?? null,
    credits: j.credits_cost, creditState: j.credit_state, error: j.error_message, createdAt: j.created_at, acceptedAt: j.accepted_at, finishedAt: j.finished_at,
    video: video ? toVideoView(video) : null,
  };
}

export async function listJobs(userId: string, filter: { ids?: string[]; projectId?: string; active?: boolean; limit?: number; before?: string } = {}) {
  let query = adminDb().from("generation_jobs").select(JOB_COLUMNS).eq("user_id", userId).order("created_at", { ascending: false }).limit(filter.limit ?? 24);
  if (filter.ids) query = query.in("id", filter.ids);
  if (filter.projectId) query = query.eq("project_id", filter.projectId);
  if (filter.active) query = query.in("status", ACTIVE_STATUSES);
  if (filter.before) query = query.lt("created_at", filter.before);
  const { data, error } = await query;
  if (error) throw dbError(error);
  return (data as (Job & { videos: unknown })[]).map(toJobView);
}
