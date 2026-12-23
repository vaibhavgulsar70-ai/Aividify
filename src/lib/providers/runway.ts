import "server-only";
import { buildInput, endpointFor } from "./build-input";
import { callProvider } from "./http";
import type { ProviderAdapter } from "./types";

// https://docs.dev.runwayml.com/api. No webhooks: these jobs are polled.
const BASE = process.env.RUNWAY_BASE_URL ?? "https://api.dev.runwayml.com/v1";
const headers = (key: string) => ({ Authorization: `Bearer ${key}`, "X-Runway-Version": "2024-11-06" });

interface Task {
  id: string;
  status: "PENDING" | "THROTTLED" | "RUNNING" | "SUCCEEDED" | "FAILED" | "CANCELLED";
  progress?: number;
  output?: string[];
  failure?: string;
  failureCode?: string;
}

export const runway: ProviderAdapter = {
  id: "runway",
  origins: [new URL(BASE).origin],

  async submit(key, request) {
    const task = await callProvider<Task>(`${BASE}/${endpointFor(request)}`, { method: "POST", headers: headers(key), json: buildInput(request) });
    return { requestId: task.id, state: {} };
  },

  async status(key, { requestId }) {
    const task = await callProvider<Task>(`${BASE}/tasks/${encodeURIComponent(requestId)}`, { method: "GET", headers: headers(key) });
    if (task.status === "CANCELLED") return { state: "canceled" };
    if (task.status === "FAILED") {
      const code = task.failureCode ?? "provider_failed";
      return { state: "failed", code, message: task.failure || "The provider could not finish this video.", contentRejected: code.startsWith("SAFETY") };
    }
    if (task.status !== "SUCCEEDED") return { state: "running", progress: task.progress };
    if (task.output?.[0]) return { state: "succeeded", outputUrl: task.output[0] };
    return { state: "failed", code: "no_output", message: "The provider finished without returning a video.", contentRejected: false };
  },

  async cancel(key, { requestId }) {
    const url = `${BASE}/tasks/${encodeURIComponent(requestId)}`;
    const before = await callProvider<Task>(url, { method: "GET", headers: headers(key) });
    await callProvider(url, { method: "DELETE", headers: headers(key) }).catch(() => undefined);
    return before.status === "PENDING" || before.status === "THROTTLED";
  },

  async checkKey(key) {
    await callProvider(`${BASE}/organization`, { method: "GET", headers: headers(key) });
  },
};
