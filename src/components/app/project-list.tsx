"use client";
import { Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui";
import { Confirm } from "@/components/ui/controls";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/client";
import { date } from "@/lib/format";

export interface ProjectRow {
  id: string;
  name: string;
  updated_at: string;
  href: string;
  detail?: string;
}

export function ProjectList({ projects, empty }: { projects: ProjectRow[]; empty: string }) {
  const router = useRouter();
  const [target, setTarget] = useState<ProjectRow | null>(null);
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    setBusy(true);
    try {
      await api(`/api/projects/${target!.id}`, { method: "DELETE" });
      setTarget(null);
      router.refresh();
    } catch (error) {
      toast.error(error);
    }
    setBusy(false);
  };
  if (!projects.length) return <p className="text-soft">{empty}</p>;
  return (
    <>
      <ul className="divide-y divide-line/70">
        {projects.map((p) => (
          <li key={p.id} className="flex items-center gap-2">
            <Link href={p.href} className="min-w-0 flex-1 rounded-lg px-1 py-3 hover:bg-raised/40">
              <span className="block truncate font-medium">{p.name}</span>
              <span className="text-sm text-faint">{p.detail ? `${p.detail}, ` : ""}edited {date(p.updated_at)}</span>
            </Link>
            <Button size="icon" variant="ghost" aria-label={`Delete ${p.name}`} onClick={() => setTarget(p)}><Trash2 className="size-4" /></Button>
          </li>
        ))}
      </ul>
      <Confirm open={Boolean(target)} onClose={() => setTarget(null)} onConfirm={remove} busy={busy} title={`Delete “${target?.name}”?`} action="Delete project">
        This can&apos;t be undone. Videos made in this project stay in My creations.
      </Confirm>
    </>
  );
}
