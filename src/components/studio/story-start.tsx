"use client";
import { ScrollText, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Field, Notice, Panel } from "@/components/ui";
import { Chips } from "@/components/ui/controls";
import { api } from "@/lib/client";
import { STYLES } from "@/lib/generation/options";
import type { AdBrief, Character, SceneDraft, StoryData } from "@/lib/story/model";

const TYPES: { value: AdBrief["type"]; label: string }[] = [
  { value: "showcase", label: "Product showcase" }, { value: "brand", label: "Brand film" }, { value: "social", label: "Social media ad" },
];

/** First step for stories and ads: turn a script or a brief into editable scenes. */
export function StoryStart({ kind, assistant, defaultModel }: { kind: "story" | "ad"; assistant: boolean; defaultModel: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [script, setScript] = useState("");
  const [brief, setBrief] = useState<AdBrief>({ type: "showcase", product: "", description: "", audience: "", tone: "", callToAction: "" });
  const [style, setStyle] = useState<string | undefined>(kind === "ad" ? "commercial" : "cinematic");
  const [aspect, setAspect] = useState<StoryData["aspect"]>("16:9");
  const [seconds, setSeconds] = useState(5);
  const [method, setMethod] = useState<"assistant" | "builtin">(assistant ? "assistant" : "builtin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setB = (patch: Partial<AdBrief>) => setBrief((b) => ({ ...b, ...patch }));
  const ready = kind === "story" ? script.trim().length > 0 : brief.product.trim() && brief.description.trim();

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const plan = await api<{ characters: Character[]; scenes: SceneDraft[] }>("/api/story/split", {
        body: { ...(kind === "story" ? { script } : { brief }), seconds, assistant: method === "assistant" },
      });
      if (!plan.scenes.length) throw new Error("We couldn't find any scenes in that text.");
      const data: StoryData = { script, characters: plan.characters, style: style ?? "", light: "", aspect, resolution: 720, modelId: defaultModel, referenceAssetId: null, brief: kind === "ad" ? brief : null };
      const { id } = await api<{ id: string }>("/api/projects", { body: { kind, name: (name || (kind === "ad" ? `${brief.product} ad` : "Untitled story")).slice(0, 160), data } });
      await api(`/api/projects/${id}/scenes`, { method: "PUT", body: { scenes: plan.scenes.map((s) => ({ ...s, id: crypto.randomUUID() })) } });
      router.push(`/studio/story/${id}`);
    } catch (problem) {
      setError((problem as Error).message);
      setBusy(false);
    }
  };

  return (
    <Panel className="space-y-6">
      <Field label="Project name" htmlFor="name"><input id="name" className="field" maxLength={160} value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === "ad" ? "Spring launch" : "The lighthouse keeper"} /></Field>
      {kind === "story" ? (
        <Field label="Your story or script" htmlFor="script" aside={`${script.length} / 20000`} hint="Headings like “Scene 1” and blank lines start new scenes.">
          <textarea id="script" rows={12} maxLength={20000} className="field text-base leading-relaxed" value={script} onChange={(e) => setScript(e.target.value)}
            placeholder={"Scene 1: The harbor\nA fishing boat drifts in through the fog.\n\nScene 2: The pier\nMira lifts her lantern and calls out."} />
        </Field>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="sm:col-span-2"><p className="mb-1.5 text-sm font-medium">Kind of ad</p><Chips label="Kind of ad" options={TYPES} value={brief.type} onChange={(type) => type && setB({ type })} /></div>
          <Field label="Product or business" htmlFor="product"><input id="product" className="field" maxLength={120} value={brief.product} onChange={(e) => setB({ product: e.target.value })} placeholder="Solis insulated bottle" /></Field>
          <Field label="Call to action" htmlFor="cta" hint="Shown as text in the last scene."><input id="cta" className="field" maxLength={80} value={brief.callToAction} onChange={(e) => setB({ callToAction: e.target.value })} placeholder="Order today" /></Field>
          <div className="sm:col-span-2">
            <Field label="What makes it worth buying?" htmlFor="description"><textarea id="description" rows={4} maxLength={1000} className="field" value={brief.description} onChange={(e) => setB({ description: e.target.value })} placeholder="Keeps drinks cold for a full day, fits a bike cage, made from recycled steel" /></Field>
          </div>
          <Field label="Audience" htmlFor="audience"><input id="audience" className="field" maxLength={200} value={brief.audience} onChange={(e) => setB({ audience: e.target.value })} placeholder="a cyclist in their thirties" /></Field>
          <Field label="Tone" htmlFor="tone"><input id="tone" className="field" maxLength={60} value={brief.tone} onChange={(e) => setB({ tone: e.target.value })} placeholder="energetic" /></Field>
        </div>
      )}
      <div className="grid gap-5 sm:grid-cols-2">
        <div><p className="mb-1.5 text-sm font-medium">Frame</p><Chips<StoryData["aspect"]> label="Frame" options={["16:9", "9:16", "1:1"].map((a) => ({ value: a as StoryData["aspect"], label: a }))} value={aspect} onChange={(a) => a && setAspect(a)} /></div>
        <div><p className="mb-1.5 text-sm font-medium">Scene length</p><Chips label="Scene length" options={[4, 5, 8, 10].map((s) => ({ value: s, label: `${s} s` }))} value={seconds} onChange={(s) => s && setSeconds(s)} /></div>
        <div className="sm:col-span-2"><p className="mb-1.5 text-sm font-medium">Style</p><Chips label="Style" clearable options={STYLES.map((s) => ({ value: s.id, label: s.label }))} value={style} onChange={setStyle} /></div>
        <div className="sm:col-span-2">
          <p className="mb-1.5 text-sm font-medium">{kind === "ad" ? "Who writes the scenes?" : "How should it be split?"}</p>
          <Chips label="Method" value={method} onChange={(m) => m && setMethod(m)} options={[
            { value: "builtin", label: kind === "ad" ? "Built-in ad templates" : "Built-in splitter" },
            { value: "assistant", label: "Claude script assistant", disabled: !assistant, title: assistant ? undefined : "Needs an Anthropic API key" },
          ]} />
          <p className="mt-1.5 text-sm text-faint">
            {method === "assistant" ? "Writes a camera-ready prompt for each scene and a fixed look for each recurring character."
              : `Works without any outside service. ${kind === "ad" ? "Fills a proven shot structure with your brief." : "Uses your own sentences as prompts."}${assistant ? "" : " The Claude assistant isn't connected."}`}
          </p>
        </div>
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      <Button variant="primary" size="lg" busy={busy} disabled={!ready} onClick={start}>{!busy && (method === "assistant" ? <Sparkles className="size-5" /> : <ScrollText className="size-5" />)}{busy && method === "assistant" ? "Writing scenes, about a minute" : "Create scenes"}</Button>
      <p className="text-sm text-faint">Creating scenes is free. You choose which ones to generate next.</p>
    </Panel>
  );
}
