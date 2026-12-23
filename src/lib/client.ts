import type { AssetKind, AssetView } from "./types";
import { kindOf, UPLOAD_RULES } from "./media/rules";

export class RequestError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

/** Calls our own API and throws an error whose message can be shown to the user. */
export async function api<T = { ok: true }>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? (options.body === undefined ? "GET" : "POST"),
      headers: options.body === undefined ? undefined : { "Content-Type": "application/json" },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new RequestError("OFFLINE", "You seem to be offline. Check your connection and try again.");
  }
  const data = await response.json().catch(() => null);
  if (response.ok) return data as T;
  throw new RequestError(data?.error?.code ?? "UNKNOWN", data?.error?.message ?? "Something went wrong. Please try again.");
}

/** Sends a file straight to storage with a one-time address, reporting real bytes sent. */
export function putFile(url: string, file: Blob, type: string, onProgress?: (share: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", type);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error("The upload was refused. Please try again.")));
    xhr.onerror = () => reject(new Error("The upload was interrupted. Check your connection and try again."));
    xhr.send(file);
  });
}

export async function uploadAsset(file: File, kind: AssetKind, onProgress?: (share: number) => void): Promise<AssetView> {
  if (kindOf(file.type) !== kind) throw new Error(`This file type isn't supported. Use ${UPLOAD_RULES[kind].hint}.`);
  if (file.size > UPLOAD_RULES[kind].maxBytes) throw new Error(`This file is too large. Use ${UPLOAD_RULES[kind].hint}.`);
  const { id, url } = await api<{ id: string; url: string }>("/api/uploads", { body: { kind, name: file.name.slice(0, 200), mime: file.type, size: file.size } });
  await putFile(url, file, file.type, onProgress);
  return (await api<{ asset: AssetView }>(`/api/uploads/${id}/complete`, { method: "POST" })).asset;
}

export const videoUrl = (id: string, download = false) => `/api/videos/${id}/file${download ? "?download=1" : ""}`;
export const assetUrl = (id: string) => `/api/assets/${id}/file`;
