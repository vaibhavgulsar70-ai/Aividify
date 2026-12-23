"use client";
import { ArrowDown, ArrowUp, Plus, ScissorsLineDashed, Sparkles, Trash2, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { SAVE_LABEL, useAutosave } from "@/components/app/use-autosave";
import { Badge, Button, Field, Notice, Panel } from "@/components/ui";
import { Chips, Confirm } from "@/components/ui/controls";
import { toast } from "@/components/ui/toast";
import { api, videoUrl } from "@/lib/client";
import { resolutionLabel } from "@/lib/format";
import { composePrompt, LIGHTS, STYLES } from "@/lib/generation/options";
import type { ModelView } from "@/lib/generation/schema";
import { aspectOptions, durationOptions, fitSettings, quote } from "@/lib/generation/settings";
import { scenePrompt, type Character, type Scene, type StoryData } from "@/lib/story/model";
import { isActive, type AssetView, type JobView, type Mode } from "@/lib/types";
import { Progress } from "./job-view";
import { ModelPicker } from "./model-picker";
import { UploadBox } from "./upload-box";
import { useJobs } from "./use-jobs";

export function StoryBoard({ projectId, initialName, initialData, initialScenes, initialReference, models, plan, credits, initialJobs }: {
  projectId: string; initialName: string; initialData: StoryData; initialScenes: Scene[]; initialReference: AssetView | null; models: ModelView[];
  plan: { name: string; max_duration: number; max_resolution: number; max_concurrent_jobs: number }; credits: number; initialJobs: JobView[];
}) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [data, setData] = useState(initialData);
  const [scenes, setScenes] = useState(initialScenes);
  const [reference, setReference] = useState(initialReference);
  const [jobOf, setJobOf] = useState<Record<string, string>>(() => Object.fromEntries(initialScenes.flatMap((s) => (s.job_id ? [[s.id, s.job_id]] : []))));
  const [queue, setQueue] = useState<string[]>([]);
  const [removing, setRemoving] = useState<string | null>(null);
  const [assembling, setAssembling] = useState(false);
  const { jobs, merge } = useJobs(initialJobs);
  const starting = useRef(false);

  const project = useMemo(() => ({ name: name.trim() || "Untitled story", data }), [name, data]);
  const projectSave = useAutosave(project, (body) => api(`/api/projects/${projectId}`, { method: "PATCH", body }));
  const sceneSave = useAutosave(scenes, (list) => api(`/api/projects/${projectId}/scenes`, { method: "PUT", body: { scenes: list.map(({ id, title, narration, prompt, duration }) => ({ id, title, narration, prompt, duration })) } }));
  const saveState = [projectSave.state, sceneSave.state].find((s) => s !== "saved") ?? "saved";

  const mode: Mode = reference ? "image_to_video" : "text_to_video";
  const usable = models.filter((m) => m.modes.includes(mode));
  const model = usable.find((m) => m.id === data.modelId) ?? usable.find((m) => m.available) ?? usable[0];
  const set = (patch: Partial<StoryData>) => setData((d) => ({ ...d, ...patch }));
  const setScene = (id: string, patch: Partial<Scene>) => setScenes((list) => list.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const move = (index: number, by: number) => setScenes((list) => {
    const next = [...list];
    const [scene] = next.splice(index, 1);
    next.splice(index + by, 0, scene);
    return next;
  });
  const setCharacter = (index: number, patch: Partial<Character>) => set({ characters: data.characters.map((c, i) => (i === index ? { ...c, ...patch } : c)) });

  const settingsFor = (scene: Scene) => fitSettings(model, mode, { aspect: data.aspect, resolution: data.resolution as 720, duration: scene.duration }, plan);
  const costOf = (scene: Scene) => (model ? (quote(model.capabilities, model.credits, settingsFor(scene)) ?? 0) : 0);
  const jobFor = (scene: Scene) => jobs.find((j) => j.id === jobOf[scene.id]);
  const waiting = scenes.filter((s) => s.prompt.trim() && !jobFor(s)?.video && !(jobFor(s) && isActive(jobFor(s)!.status)) && !queue.includes(s.id));
  const waitingCost = waiting.reduce((sum, s) => sum + costOf(s), 0);
  const finished = scenes.filter((s) => jobFor(s)?.video).length;
  const active = jobs.filter((j) => isActive(j.status)).length;

  const generate = async (scene: Scene) => {
    await Promise.all([projectSave.flush(), sceneSave.flush()]);
    const { jobs: created } = await api<{ jobs: JobView[] }>("/api/generations", {
      body: {
        workflow: data.brief ? "ad" : "story", mode, modelId: model.id, prompt: scenePrompt(scene, data.characters),
        presets: { style: data.style || undefined, light: data.light || undefined, faithful: mode === "image_to_video" }, settings: settingsFor(scene), count: 1,
        inputAssetId: reference?.id, projectId, sceneId: scene.id, idempotencyKey: crypto.randomUUID(),
      },
    });
    merge(created);
    setJobOf((map) => ({ ...map, [scene.id]: created[0].id }));
  };

  // Starts queued scenes as the plan's simultaneous limit allows.
  useEffect(() => {
    const next = scenes.find((s) => s.id === queue[0]);
    if (!queue.length || starting.current || active >= plan.max_concurrent_jobs) return;
    starting.current = true;
    Promise.resolve()
      .then(() => next && generate(next))
      .then(() => { starting.current = false; setQueue((q) => q.slice(1)); })
      .catch((error) => { starting.current = false; setQueue([]); toast.error(error); });
  });

  const assemble = async () => {
    setAssembling(true);
    try {
      await sceneSave.flush();
      const { id } = await api<{ id: string }>(`/api/projects/${projectId}/assemble`, { method: "POST" });
      router.push(`/editor/${id}`);
    } catch (error) {
      toast.error(error);
      setAssembling(false);
    }
  };

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-center gap-3">
        <input aria-label="Project name" value={name} maxLength={160} onChange={(e) => setName(e.target.value)} className="min-w-0 flex-1 basis-60 rounded-lg border border-transparent bg-transparent px-2 py-1 font-display text-3xl font-bold hover:border-line focus:border-violet" />
        <span role="status" className="text-sm text-faint">{SAVE_LABEL[saveState]}</span>
        <Button busy={assembling} disabled={!finished} onClick={assemble}><ScissorsLineDashed className="size-4" />Open {finished || ""} finished in the editor</Button>
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,23rem)_minmax(0,1fr)]">
        <Panel className="space-y-6 lg:sticky lg:top-6">
          <ModelPicker models={models} mode={mode} value={model} onChange={(modelId) => set({ modelId })} />
          {model && (
            <>
              {aspectOptions(model.capabilities, mode).length > 0 ? (
                <div><p className="mb-1.5 text-sm font-medium">Aspect ratio</p>
                  <Chips<StoryData["aspect"]> label="Aspect ratio" value={settingsFor(scenes[0] ?? { duration: 5 } as Scene).aspect as StoryData["aspect"]} onChange={(aspect) => aspect && set({ aspect })}
                    options={aspectOptions(model.capabilities, mode).map((a) => ({ value: a as StoryData["aspect"], label: a }))} /></div>
              ) : <p className="text-sm text-faint">The frame follows your reference image.</p>}
              <div><p className="mb-1.5 text-sm font-medium">Resolution</p>
                <Chips label="Resolution" value={settingsFor(scenes[0] ?? { duration: 5 } as Scene).resolution as number} onChange={(resolution) => resolution && set({ resolution })}
                  options={model.capabilities.resolutions.map((r) => ({ value: r as number, label: resolutionLabel(r), disabled: r > plan.max_resolution }))} /></div>
            </>
          )}
          <div><p className="mb-1.5 text-sm font-medium">Style for every scene</p><Chips label="Style" clearable options={STYLES.map((s) => ({ value: s.id, label: s.label }))} value={data.style || undefined} onChange={(style) => set({ style: style ?? "" })} /></div>
          <div><p className="mb-1.5 text-sm font-medium">Lighting for every scene</p><Chips label="Lighting" clearable options={LIGHTS.map((s) => ({ value: s.id, label: s.label }))} value={data.light || undefined} onChange={(light) => set({ light: light ?? "" })} /></div>
          <div>
            <p className="text-sm font-medium">{data.brief ? "Product and people" : "Characters"}</p>
            <p className="mb-2 text-sm text-faint">When a scene names one, their look is added to its prompt so they stay alike.</p>
            <div className="space-y-3">
              {data.characters.map((c, i) => (
                <div key={i} className="rounded-xl border border-line bg-void/40 p-3">
                  <div className="mb-2 flex gap-2">
                    <input aria-label="Name" className="field py-1.5" placeholder="Mira" maxLength={60} value={c.name} onChange={(e) => setCharacter(i, { name: e.target.value })} />
                    <Button size="icon" variant="ghost" aria-label={`Remove ${c.name || "character"}`} onClick={() => set({ characters: data.characters.filter((_, n) => n !== i) })}><Trash2 className="size-4" /></Button>
                  </div>
                  <textarea aria-label="Look" className="field text-[15px]" rows={2} maxLength={400} placeholder="a tall sailor in her fifties, silver braid, red wool coat" value={c.look} onChange={(e) => setCharacter(i, { look: e.target.value })} />
                </div>
              ))}
              {data.characters.length < 6 && <Button size="sm" onClick={() => set({ characters: [...data.characters, { name: "", look: "" }] })}><UserPlus className="size-4" />Add</Button>}
            </div>
          </div>
          <UploadBox kind="image" label="Reference image (optional)" hint="Every scene starts from this picture" value={reference} onChange={(asset) => { setReference(asset); set({ referenceAssetId: asset?.id ?? null }); }} />
        </Panel>

        <div className="space-y-4">
          {model && !model.available && <Notice tone="warn"><strong className="font-semibold">{model.name} can&apos;t be used right now.</strong> {model.reason}. You can still prepare your scenes.</Notice>}
          <div className="glass flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-4">
            <p>{scenes.length} {scenes.length === 1 ? "scene" : "scenes"}, {finished} finished{queue.length ? `, ${queue.length} waiting for a free slot` : ""}</p>
            {queue.length ? <Button onClick={() => setQueue([])}>Stop queue</Button> : (
              <Button variant="primary" disabled={!model?.available || !waiting.length || waitingCost > credits} onClick={() => setQueue(waiting.map((s) => s.id))}>
                <Sparkles className="size-4" />Generate {waiting.length || "all"} {waiting.length === 1 ? "scene" : "scenes"} <span className="font-normal text-white/80">{waitingCost} credits</span>
              </Button>
            )}
          </div>
          {model?.available && waitingCost > credits && <Notice tone="warn">All remaining scenes need {waitingCost} credits and you have {credits}. Generate them one at a time, or lower the resolution.</Notice>}

          {scenes.map((scene, i) => {
            const job = jobFor(scene);
            const busy = queue.includes(scene.id) || Boolean(job && isActive(job.status));
            const durations = model ? durationOptions(model.capabilities, plan.max_duration) : [];
            return (
              <Panel key={scene.id} aria-label={`Scene ${i + 1}`} className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
                <div className="space-y-4">
                  <div className="flex items-center gap-1">
                    <span className="mr-2 font-display text-lg font-bold text-violet tabular-nums">{i + 1}</span>
                    <input aria-label="Scene title" className="field flex-1 py-1.5 font-semibold" maxLength={160} value={scene.title} onChange={(e) => setScene(scene.id, { title: e.target.value })} />
                    <Button size="icon" variant="ghost" aria-label="Move scene up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="size-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label="Move scene down" disabled={i === scenes.length - 1} onClick={() => move(i, 1)}><ArrowDown className="size-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label="Delete scene" disabled={busy} onClick={() => setRemoving(scene.id)}><Trash2 className="size-4" /></Button>
                  </div>
                  <Field label="What the camera sees" htmlFor={`p-${scene.id}`}>
                    <textarea id={`p-${scene.id}`} rows={4} maxLength={3000} className="field" value={scene.prompt} onChange={(e) => setScene(scene.id, { prompt: e.target.value })} />
                  </Field>
                  <Field label={data.brief && i === scenes.length - 1 ? "Call to action (text on screen)" : "Narration (becomes captions)"} htmlFor={`n-${scene.id}`}>
                    <textarea id={`n-${scene.id}`} rows={2} maxLength={1500} className="field" value={scene.narration} onChange={(e) => setScene(scene.id, { narration: e.target.value })} />
                  </Field>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 text-sm">Length
                      <select className="field w-auto py-1.5" value={model ? settingsFor(scene).duration : scene.duration} onChange={(e) => setScene(scene.id, { duration: Number(e.target.value) })}>
                        {(durations.length ? durations : [scene.duration]).map((d) => <option key={d} value={d}>{d} s</option>)}
                      </select>
                    </label>
                    <Button className="ml-auto" disabled={!model?.available || busy || !scene.prompt.trim()} onClick={() => setQueue((q) => [...q, scene.id])}>
                      <Sparkles className="size-4" />{job?.video ? "Regenerate" : "Generate"} <span className="text-faint">{costOf(scene)} credits</span>
                    </Button>
                  </div>
                  {data.characters.some((c) => c.name) && scene.prompt && (
                    <details className="text-sm text-faint"><summary>Prompt sent to the model</summary><p className="mt-1.5 rounded-lg bg-void/60 p-3 text-soft">{composePrompt({ prompt: scenePrompt(scene, data.characters), style: data.style, light: data.light, faithful: mode === "image_to_video" })}</p></details>
                  )}
                </div>
                <div className="grid min-h-44 place-items-center self-start rounded-xl bg-void p-3">
                  {job?.video ? <video src={videoUrl(job.video.id)} controls playsInline preload="metadata" className="max-h-72 w-full rounded-lg" aria-label={`Scene ${i + 1} video`} />
                    : job && isActive(job.status) ? <Progress job={job} />
                    : queue.includes(scene.id) ? <Badge>Waiting for a free slot</Badge>
                    : job ? <p className="px-3 text-center text-[15px] text-soft"><span className="font-semibold text-bad">{job.status === "failed" ? "Failed. " : "Canceled. "}</span>{job.error}</p>
                    : <p className="text-[15px] text-faint">Not generated yet</p>}
                </div>
              </Panel>
            );
          })}
          {scenes.length < 40 && <Button className="w-full" onClick={() => setScenes((l) => [...l, { id: crypto.randomUUID(), title: `Scene ${l.length + 1}`, narration: "", prompt: "", duration: 5 }])}><Plus className="size-4" />Add a scene</Button>}
        </div>
      </div>
      <Confirm open={Boolean(removing)} onClose={() => setRemoving(null)} title="Delete this scene?" action="Delete scene" onConfirm={() => { setScenes((l) => l.filter((s) => s.id !== removing)); setRemoving(null); }}>
        Its text is removed from the story. A video already generated for it stays in My creations.
      </Confirm>
    </div>
  );
}
