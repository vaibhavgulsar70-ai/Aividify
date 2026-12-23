import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import type { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { adminDb } from "@/lib/supabase/admin";
import { env, isSupabaseConfigured } from "@/lib/env";
import type { Profile } from "@/lib/types";

/** An error whose message is safe and useful to show to the user. */
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

const DB_ERRORS: Record<string, [number, string]> = {
  INSUFFICIENT_CREDITS: [402, "You don't have enough credits for this. Lower the duration or resolution, or add credits."],
  ACCOUNT_SUSPENDED: [403, "This account is suspended. Contact support for help."],
  GENERATION_PAUSED: [503, "Generation is paused for maintenance. Please try again later."],
  MODEL_UNAVAILABLE: [409, "This model is not available right now. Pick another model."],
  MODE_UNSUPPORTED: [400, "This model doesn't support that workflow."],
  PLAN_MODEL: [403, "Your plan doesn't include this model."],
  PLAN_RESOLUTION: [403, "Your plan doesn't include this resolution."],
  PLAN_DURATION: [403, "Your plan doesn't allow videos this long."],
  PLAN_CONCURRENCY: [429, "You have reached your plan's limit of generations at once. Wait for one to finish."],
  PLAN_DAILY_LIMIT: [429, "You have reached your plan's daily generation limit."],
  INVALID_REQUEST: [400, "That request isn't valid."],
};

/** Turns a failed database call into an ApiError. Unknown failures stay private and are logged. */
export function dbError(error: { message: string }): Error {
  const known = DB_ERRORS[error.message];
  return known ? new ApiError(known[0], error.message, known[1]) : new Error(`Database: ${error.message}`);
}

function errorResponse(error: unknown) {
  if (error instanceof ApiError) {
    return NextResponse.json({ error: { code: error.code, message: error.message } }, { status: error.status });
  }
  console.error("[api]", error);
  return NextResponse.json(
    { error: { code: "INTERNAL", message: "Something went wrong on our side. Please try again." } },
    { status: 500 },
  );
}

/** Browsers send Origin on every write. A mismatch means another site is making the call. */
function assertSameOrigin(request: NextRequest) {
  if (request.method === "GET" || request.method === "HEAD") return;
  const origin = request.headers.get("origin");
  if (!origin) throw new ApiError(403, "BAD_ORIGIN", "This request was blocked.");
  const host = request.headers.get("host");
  if (new URL(origin).host !== host && origin !== new URL(env.appUrl).origin) {
    throw new ApiError(403, "BAD_ORIGIN", "This request was blocked.");
  }
}

export interface Context<P> {
  request: NextRequest;
  profile: Profile;
  params: P;
}

type Handler<P> = (ctx: Context<P>) => Promise<Response | object | void>;

/** Wraps a route handler with sign-in, suspension, origin and error handling. */
export function route<P = Record<string, never>>(handler: Handler<P>, options: { admin?: boolean } = {}) {
  return async (request: NextRequest, { params }: { params: Promise<P> }) => {
    try {
      if (!isSupabaseConfigured()) throw new ApiError(503, "NOT_CONFIGURED", "The database isn't connected yet.");
      assertSameOrigin(request);
      const supabase = await createClient();
      const { data } = await supabase.auth.getUser();
      if (!data.user) throw new ApiError(401, "SIGNED_OUT", "Please sign in again.");
      const { data: profile } = await adminDb().from("profiles").select("*").eq("id", data.user.id).maybeSingle();
      if (!profile) throw new ApiError(401, "SIGNED_OUT", "Please sign in again.");
      if (profile.suspended) throw new ApiError(403, "ACCOUNT_SUSPENDED", DB_ERRORS.ACCOUNT_SUSPENDED[1]);
      if (options.admin && profile.role !== "admin") throw new ApiError(404, "NOT_FOUND", "Not found.");
      const result = await handler({ request, profile: profile as Profile, params: await params });
      return result instanceof Response ? result : NextResponse.json(result ?? { ok: true });
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export async function readJson<S extends z.ZodType>(request: NextRequest, schema: S): Promise<z.infer<S>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError(400, "BAD_JSON", "The request body isn't valid JSON.");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ApiError(400, "INVALID", issue.path.length ? `${issue.path.join(".")}: ${issue.message}` : issue.message);
  }
  return parsed.data;
}

export async function rateLimit(key: string, limit: number, windowSeconds: number) {
  const { data, error } = await adminDb().rpc("hit_rate_limit", { p_key: key, p_limit: limit, p_window: windowSeconds });
  if (error) throw dbError(error);
  if (!data) throw new ApiError(429, "RATE_LIMITED", "Too many requests. Please wait a moment and try again.");
}

export const isUuid = (value: string) => /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);

export function requireUuid(value: string) {
  if (!isUuid(value)) throw new ApiError(404, "NOT_FOUND", "Not found.");
  return value;
}
