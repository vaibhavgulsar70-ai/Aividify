"use client";
import { useState } from "react";

interface Day {
  day: string;
  succeeded: number;
  failed: number;
}
const label = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** Generations per day, finished stacked under failed. */
export function DailyChart({ data }: { data: Day[] }) {
  const [active, setActive] = useState<number | null>(null);
  const top = Math.max(...data.map((d) => d.succeeded + d.failed), 4);
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((s) => top / s <= 4) ?? 10000;
  const max = Math.ceil(top / step) * step;
  const shown = active === null ? null : data[active];
  return (
    <figure>
      <figcaption className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Generations per day</h2>
        <span className="flex gap-4 text-sm text-soft"><span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-blue" />Finished</span><span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[#f04e66]" />Failed</span></span>
      </figcaption>
      <div className="relative ml-9 h-52" onPointerLeave={() => setActive(null)}>
        {Array.from({ length: max / step + 1 }, (_, i) => (
          <div key={i} className="absolute inset-x-0 border-t border-line/60" style={{ bottom: `${((i * step) / max) * 100}%` }}><span className="absolute -top-2.5 -left-9 w-7 text-right text-xs text-faint tabular-nums">{i * step}</span></div>
        ))}
        <div className="absolute inset-0 flex">
          {data.map((d, i) => (
            <button key={d.day} type="button" aria-label={`${label(d.day)}: ${d.succeeded} finished, ${d.failed} failed`} onPointerEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)} className="flex h-full flex-1 flex-col items-center justify-end gap-0.5 rounded hover:bg-white/4">
              {d.failed > 0 && <span className="w-1/2 max-w-6 rounded-t bg-[#f04e66]" style={{ height: `${(d.failed / max) * 100}%` }} />}
              {d.succeeded > 0 && <span className={`w-1/2 max-w-6 bg-blue ${d.failed ? "" : "rounded-t"}`} style={{ height: `${(d.succeeded / max) * 100}%` }} />}
            </button>
          ))}
        </div>
        {shown && (
          <div role="status" className="pointer-events-none absolute top-0 z-10 rounded-lg border border-line bg-navy px-3 py-2 text-sm whitespace-nowrap shadow-xl" style={active! < data.length / 2 ? { left: `${((active! + 1) / data.length) * 100}%` } : { right: `${(1 - active! / data.length) * 100}%` }}>
            <p className="font-medium">{label(shown.day)}</p><p className="text-soft">{shown.succeeded} finished</p><p className="text-soft">{shown.failed} failed</p>
          </div>
        )}
      </div>
      <div className="mt-2 ml-9 flex text-xs text-faint">{data.map((d, i) => <span key={d.day} className="flex-1 text-center whitespace-nowrap">{i % 3 === 0 ? label(d.day) : ""}</span>)}</div>
      <details className="mt-3 text-sm text-soft"><summary>Show as a table</summary>
        <table className="mt-2 w-full max-w-sm text-left tabular-nums"><thead className="text-faint"><tr><th className="font-normal">Day</th><th className="text-right font-normal">Finished</th><th className="text-right font-normal">Failed</th></tr></thead><tbody>{data.map((d) => <tr key={d.day}><td>{label(d.day)}</td><td className="text-right">{d.succeeded}</td><td className="text-right">{d.failed}</td></tr>)}</tbody></table>
      </details>
    </figure>
  );
}
