import "server-only";
import { createHmac } from "node:crypto";
import { safeEqual } from "@/lib/crypto";
import { buildInput, endpointFor } from "./build-input";
import { callProvider, looksLikeContentRejection } from "./http";
import type { ProviderAdapter } from "./types";

// https://replicate.com/docs/reference/http
const BASE = process.env.REPLICATE_BASE_URL ?? "https://api.replicate.com/v1";
const headers = (key: string) => ({ Authorization: `Bearer ${key}` });

interface Prediction {
  id: string;
  status: "starting" | "processing" | "succeeded" | "failed" | "canceled";
  output: string | string[] | null;
  error: string | null;
}

const signingSecrets = new Map<string, string>();

export const replicate: ProviderAdapter = {
  id: "replicate",
  origins: [new URL(BASE).origin],

  async submit(key, request) {
    const prediction = await callProvider<Prediction>(`${BASE}/models/${endpointFor(request)}/predictions`, {
      method: "POST",
      headers: headers(key),
      json: {
        input: buildInput(request),
        ...(request.webhookUrl ? { webhook: request.webhookUrl, webhook_events_filter: ["completed"] } : {}),
      },
    });
    return { requestId: prediction.id, state: {} };
  },

  async status(key, { requestId }) {
    const p = await callProvider<Prediction>(`${BASE}/predictions/${encodeURIComponent(requestId)}`, { method: "GET", headers: headers(key) });
    if (p.status === "canceled") return { state: "canceled" };
    if (p.status === "failed") {
      const message = p.error || "The provider could not finish this video.";
      return { state: "failed", code: "provider_failed", message, contentRejected: looksLikeContentRejection(message) };
    }
    if (p.status !== "succeeded") return { state: "running" };
    const outputUrl = Array.isArray(p.output) ? p.output[0] : p.output;
    if (outputUrl) return { state: "succeeded", outputUrl };
    return { state: "failed", code: "no_output", message: "The provider finished without returning a video.", contentRejected: false };
  },

  async cancel(key, { requestId }) {
    const url = `${BASE}/predictions/${encodeURIComponent(requestId)}`;
    const before = await callProvider<Prediction>(url, { method: "GET", headers: headers(key) });
    await callProvider(`${url}/cancel`, { method: "POST", headers: headers(key) }).catch(() => undefined);
    return before.status === "starting";
  },

  async checkKey(key) {
    await callProvider(`${BASE}/account`, { method: "GET", headers: headers(key) });
  },

  async verifyWebhook(key, h, rawBody) {
    const [id, timestamp, signatures] = ["id", "timestamp", "signature"].map((n) => h.get(`webhook-${n}`));
    if (!key || !id || !timestamp || !signatures) return null;
    if (!(Math.abs(Date.now() / 1000 - Number(timestamp)) <= 300)) return null;
    let secret = signingSecrets.get(key);
    if (!secret) {
      secret = (await callProvider<{ key: string }>(`${BASE}/webhooks/default/secret`, { method: "GET", headers: headers(key) })).key;
      signingSecrets.set(key, secret);
    }
    const expected = createHmac("sha256", Buffer.from(secret.replace(/^whsec_/, ""), "base64"))
      .update(`${id}.${timestamp}.${rawBody}`)
      .digest("base64");
    return signatures.split(" ").some((s) => safeEqual(s.replace(/^v\d+,/, ""), expected)) ? id : null;
  },
};
