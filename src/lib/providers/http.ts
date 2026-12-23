import "server-only";
import { ProviderError } from "./types";

/** The request certainly never reached the provider, so sending it again cannot create a second job. */
const NEVER_SENT = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT"]);

function describe(body: unknown): string {
  if (typeof body === "string") return body;
  if (!body || typeof body !== "object") return "";
  const b = body as Record<string, unknown>;
  const detail = b.detail ?? b.error ?? b.message ?? b.title;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) return detail.map((d) => (d && typeof d === "object" && "msg" in d ? String(d.msg) : "")).filter(Boolean).join(" ");
  if (detail && typeof detail === "object") return describe(detail);
  return "";
}

export const looksLikeContentRejection = (text: string) =>
  /content[_ ]?(policy|moderation|checker)|safety|nsfw|sensitive|moderat|flagged/i.test(text);

export async function callProvider<T>(url: string, init: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init;
  let response: Response;
  try {
    response = await fetch(url, {
      ...rest,
      headers: { Accept: "application/json", ...(json === undefined ? {} : { "Content-Type": "application/json" }), ...rest.headers },
      body: json === undefined ? undefined : JSON.stringify(json),
      signal: AbortSignal.timeout(45_000),
      redirect: "error",
      cache: "no-store",
    });
  } catch (error) {
    const code = ((error as Error).cause as { code?: string } | undefined)?.code;
    const safe = init.method === "GET" || (code !== undefined && NEVER_SENT.has(code));
    throw new ProviderError("network", "The provider could not be reached.", { retryable: safe });
  }

  const text = await response.text();
  let body: unknown = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    // Some gateways answer errors in plain text.
  }
  if (response.ok) return body as T;

  const message = (describe(body) || `The provider answered with status ${response.status}.`).slice(0, 500);
  const { status } = response;
  if (status === 401 || status === 403) throw new ProviderError("auth", message, { status });
  if (status === 402) throw new ProviderError("provider_balance", message, { status });
  if (status === 429 || status === 502 || status === 503) throw new ProviderError("busy", message, { status, retryable: true });
  if (status >= 500) throw new ProviderError("provider_down", message, { status, retryable: init.method === "GET" });
  const contentRejected = looksLikeContentRejection(text);
  throw new ProviderError(contentRejected ? "content_rejected" : "rejected", message, { status, contentRejected });
}
