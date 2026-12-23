"use client";
import clsx from "clsx";
import { FileVideo, Image as ImageIcon, Music, Trash2, Upload } from "lucide-react";
import { useId, useState, type DragEvent } from "react";
import { Button } from "@/components/ui";
import { assetUrl, uploadAsset } from "@/lib/client";
import { clock } from "@/lib/format";
import { UPLOAD_RULES } from "@/lib/media/rules";
import type { AssetKind, AssetView } from "@/lib/types";

const icons = { image: ImageIcon, video: FileVideo, audio: Music };

export function UploadBox({ kind, label, value, onChange, hint }: { kind: AssetKind; label: string; value: AssetView | null; onChange: (asset: AssetView | null) => void; hint?: string }) {
  const id = useId();
  const [share, setShare] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const Icon = icons[kind];

  const send = async (file?: File) => {
    if (!file) return;
    setError(null);
    setShare(0);
    try {
      onChange(await uploadAsset(file, kind, setShare));
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setShare(null);
    }
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (share === null) send(e.dataTransfer.files[0]);
  };

  return (
    <div>
      <p className="mb-1.5 text-sm font-medium">{label}</p>
      {value ? (
        <div className="relative overflow-hidden rounded-xl border border-line bg-void">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {kind === "image" && <img src={assetUrl(value.id)} alt={value.name} className="max-h-56 w-full object-contain" />}
          {kind === "video" && <video src={assetUrl(value.id)} className="max-h-56 w-full" controls muted playsInline preload="metadata" />}
          <div className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
            <span className="truncate text-soft">{value.name}{value.duration ? ` · ${clock(value.duration)}` : ""}</span>
            <Button size="icon" variant="ghost" aria-label={`Remove ${value.name}`} onClick={() => onChange(null)}><Trash2 className="size-4" /></Button>
          </div>
        </div>
      ) : (
        <label htmlFor={id} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}
          className={clsx("flex min-h-28 flex-col items-center justify-center gap-1 rounded-xl border border-dashed px-4 py-5 text-center transition focus-within:border-violet", over ? "border-violet bg-violet/10" : "border-line bg-void/40 hover:border-[#4a569a]")}>
          {share === null ? (
            <>
              <Icon className="size-6 text-violet" strokeWidth={1.6} />
              <span className="text-[15px]">Drop a file here or <span className="text-[#b99bff]">browse</span></span>
              <span className="text-sm text-faint">{hint ?? UPLOAD_RULES[kind].hint}</span>
            </>
          ) : (
            <span className="w-full max-w-52" role="status">
              <span className="mb-2 flex items-center justify-center gap-2 text-[15px]"><Upload className="size-4" />{share < 1 ? `Uploading ${Math.round(share * 100)}%` : "Checking the file"}</span>
              <span className="block h-1.5 overflow-hidden rounded-full bg-line"><span className="accent-fill block h-full" style={{ width: `${share * 100}%` }} /></span>
            </span>
          )}
          <input id={id} type="file" className="sr-only" accept={Object.keys(UPLOAD_RULES[kind].types).join(",")} disabled={share !== null} onChange={(e) => { send(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      )}
      {error && <p role="alert" className="mt-1.5 text-sm text-bad">{error}</p>}
    </div>
  );
}
