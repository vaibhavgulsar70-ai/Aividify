import "server-only";
import { createHash, createPublicKey, verify } from "node:crypto";
import { buildInput, endpointFor } from "./build-input";
import { callProvider, looksLikeContentRejection } from "./http";
import { ProviderError, type ProviderAdapter, type RequestRef } from "./types";

// https://fal.ai/docs/documentation/model-apis/inference/queue
const BASE = process.env.FAL_BASE_URL ?? "https://queue.fal.run";
const JWKS = process.env.FAL_JWKS_URL ?? "https://rest.fal.ai/.well-known/jwks.json";
const headers = (key: string) => ({ Authorization: `Key ${key}` });

/** Status and result addresses use only the owner and app, not the full endpoint. */
const requestUrl = ({ requestId, state }: RequestRef) =>
  `${BASE}/${String(state.endpoint).split("/").slice(0, 2).join("/")}/requests/${encodeURIComponent(requestId)}`;

let jwks: { keys: { x: string }[]; fetchedAt: number } | undefined;
async function publicKeys() {
  if (!jwks || Date.now() - jwks.fetchedAt > 12 * 3600_000) {
    const { keys } = await callProvider<{ keys: { x: string }[] }>(JWKS, { method: "GET" });
    jwks = { keys, fetchedAt: Date.now() };
  }
  return jwks.keys;
}

interface FalStatus {
  status: "IN_QUEUE" | "IN_PROGRESS" | "COMPLETED";
  queue_position?: number;
  error?: string;
  error_type?: string;
}

const failure = (code: string, message: string) =>
  ({ state: "failed", code, message, contentRejected: looksLikeContentRejection(`${code} ${message}`) }) as const;

export const fal: ProviderAdapter = {
  id: "fal",
  origins: [new URL(BASE).origin],

  async submit(key, request) {
    const endpoint = endpointFor(request);
    const query = request.webhookUrl ? `?fal_webhook=${encodeURIComponent(request.webhookUrl)}` : "";
    const result = await callProvider<{ request_id: string }>(`${BASE}/${endpoint}${query}`, {
      method: "POST",
      headers: headers(key),
      json: buildInput(request),
    });
    return { requestId: result.request_id, state: { endpoint } };
  },

  async status(key, ref) {
    const status = await callProvider<FalStatus>(`${requestUrl(ref)}/status`, { method: "GET", headers: headers(key) });
    if (status.status !== "COMPLETED") return { state: "running", queuePosition: status.queue_position };
    if (status.error) return failure(status.error_type ?? "provider_failed", status.error);
    try {
      const result = await callProvider<{ video?: { url?: string } }>(requestUrl(ref), { method: "GET", headers: headers(key) });
      if (result.video?.url) return { state: "succeeded", outputUrl: result.video.url };
      return failure("no_output", "The provider finished without returning a video.");
    } catch (error) {
      // A failed request answers its result address with the validation or safety error.
      if (error instanceof ProviderError && !error.options.retryable && error.code !== "auth") return failure(error.code, error.message);
      throw error;
    }
  },

  async cancel(key, ref) {
    const before = await callProvider<FalStatus>(`${requestUrl(ref)}/status`, { method: "GET", headers: headers(key) });
    await callProvider(`${requestUrl(ref)}/cancel`, { method: "PUT", headers: headers(key) }).catch(() => undefined);
    return before.status === "IN_QUEUE";
  },

  async checkKey(key) {
    // fal has no account endpoint, so ask for a request that cannot exist: only a bad key gets 401 or 403.
    try {
      await callProvider(`${BASE}/fal-ai/veo3.1/requests/00000000-0000-0000-0000-000000000000/status`, { method: "GET", headers: headers(key) });
    } catch (error) {
      if (error instanceof ProviderError && ["auth", "network", "busy", "provider_down"].includes(error.code)) throw error;
    }
  },

  async verifyWebhook(_key, h, rawBody) {
    const [id, user, timestamp, signature] = ["request-id", "user-id", "timestamp", "signature"].map((n) => h.get(`x-fal-webhook-${n}`));
    if (!id || !user || !timestamp || !signature) return null;
    if (!(Math.abs(Date.now() / 1000 - Number(timestamp)) <= 300)) return null;
    const message = Buffer.from([id, user, timestamp, createHash("sha256").update(rawBody).digest("hex")].join("\n"));
    const valid = (await publicKeys()).some(({ x }) => {
      const publicKey = createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x }, format: "jwk" });
      return verify(null, message, publicKey, Buffer.from(signature, "hex"));
    });
    return valid ? id : null;
  },
};
