export type Mode = "text_to_video" | "image_to_video" | "video_to_video" | "character";
export type JobStatus = "queued" | "submitting" | "processing" | "finalizing" | "succeeded" | "failed" | "canceled";
export type AssetKind = "image" | "video" | "audio";
export type AspectRatio = "9:16" | "16:9" | "1:1" | "4:5";
export type Resolution = 480 | 720 | 1080 | 2160;

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  company: string;
  role: "user" | "admin";
  suspended: boolean;
  created_at: string;
}

export interface Plan {
  id: string;
  name: string;
  tagline: string;
  price_cents: number;
  currency: string;
  monthly_credits: number;
  daily_generations: number;
  max_concurrent_jobs: number;
  max_resolution: number;
  max_duration: number;
  model_ids: string[] | null;
  features: string[];
  stripe_price_id: string | null;
  contact_sales: boolean;
  is_active: boolean;
  sort: number;
}

export interface Subscription {
  id: string;
  user_id: string;
  plan_id: string;
  status: string;
  source: "free" | "stripe" | "manual";
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  current_period_end: string;
  cancel_at_period_end: boolean;
}

export interface Job {
  id: string;
  user_id: string;
  project_id: string | null;
  scene_id: string | null;
  batch_id: string;
  workflow: string;
  mode: Mode;
  provider_id: string;
  model_id: string;
  prompt: string;
  params: Record<string, unknown>;
  input_asset_id: string | null;
  reference_asset_id: string | null;
  status: JobStatus;
  provider_request_id: string | null;
  provider_state: Record<string, unknown>;
  progress: number | null;
  credits_cost: number;
  credit_state: "held" | "charged" | "released" | "refunded";
  attempts: number;
  lock_token: string;
  error_code: string | null;
  error_message: string | null;
  created_at: string;
  accepted_at: string | null;
  finished_at: string | null;
}

/** What the browser is allowed to know about a job. */
export interface JobView {
  id: string;
  batchId: string;
  sceneId: string | null;
  projectId: string | null;
  workflow: string;
  mode: Mode;
  modelId: string;
  prompt: string;
  params: Record<string, unknown>;
  inputAssetId: string | null;
  referenceAssetId: string | null;
  status: JobStatus;
  progress: number | null;
  queuePosition: number | null;
  credits: number;
  creditState: Job["credit_state"];
  error: string | null;
  createdAt: string;
  acceptedAt: string | null;
  finishedAt: string | null;
  video: VideoView | null;
}

export interface VideoView {
  id: string;
  title: string;
  saved: boolean;
  source: "generated" | "export";
  mime: string;
  width: number | null;
  height: number | null;
  duration: number | null;
  createdAt: string;
  modelId?: string | null;
}

export interface AssetView {
  id: string;
  kind: AssetKind;
  name: string;
  mime: string;
  width: number | null;
  height: number | null;
  duration: number | null;
}

export const ACTIVE_STATUSES: JobStatus[] = ["queued", "submitting", "processing", "finalizing"];
export const isActive = (status: JobStatus) => ACTIVE_STATUSES.includes(status);
