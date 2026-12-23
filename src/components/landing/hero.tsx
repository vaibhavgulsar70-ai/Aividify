"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import { ButtonLink } from "@/components/ui";
import { Chips } from "@/components/ui/controls";
import { composePrompt } from "@/lib/generation/options";
import { startScene, type LightLook, type Move, type SceneState } from "./scene";

const LIGHTS: { value: LightLook; label: string }[] = [
  { value: "neon", label: "Neon" },
  { value: "golden_hour", label: "Golden hour" },
  { value: "dramatic", label: "Dramatic" },
  { value: "natural", label: "Natural" },
];
const CAMERA: { value: Move; label: string }[] = [
  { value: "orbit", label: "Orbit" },
  { value: "zoom_in", label: "Zoom in" },
  { value: "pan", label: "Pan" },
  { value: "tilt", label: "Tilt" },
];
const IDEA = "A still mountain lake at the edge of the world";

export function Hero() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [scene, setScene] = useState<SceneState>({ light: "neon", move: "orbit" });
  const live = useRef(scene);
  useEffect(() => { live.current = scene; }, [scene]);
  useEffect(() => (canvas.current ? (startScene(canvas.current, live) ?? undefined) : undefined), []);

  return (
    <section className="relative isolate flex min-h-[min(100svh,60rem)] flex-col overflow-hidden bg-[linear-gradient(#05061a,#3b1a6b_60%,#0a0f24_61%)]">
      <canvas ref={canvas} className="absolute inset-0 -z-20 size-full" aria-hidden />
      <div className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgb(5_6_13/0.82),rgb(5_6_13/0.35)_55%,transparent_80%),linear-gradient(transparent_65%,var(--color-void))]" />

      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col justify-end px-5 pt-32 pb-8 sm:px-8">
        <h1 className="max-w-[15ch] animate-rise text-[clamp(2.6rem,6.6vw,5.4rem)] leading-[0.98] font-extrabold">Turn Your Imagination Into Stunning AI Videos.</h1>
        <p className="mt-6 max-w-[54ch] animate-rise text-lg text-[#d5dbf7] [animation-delay:80ms]">
          Create cinematic videos, animate images, transform ideas into stories, and bring your creativity to life with AI.
        </p>
        <div className="mt-8 flex animate-rise flex-wrap gap-3 [animation-delay:160ms]">
          <ButtonLink href="/register" variant="primary" size="lg">Start creating <ArrowRight className="size-5" /></ButtonLink>
          <ButtonLink href="#workflows" size="lg" className="bg-void/50 backdrop-blur">See what you can make</ButtonLink>
        </div>

        <div className="glass mt-12 grid gap-5 rounded-2xl p-5 backdrop-blur-xl lg:grid-cols-[1.3fr_1fr_1fr] lg:gap-8">
          <div className="min-w-0">
            <p className="mb-2 flex items-center gap-2 text-sm font-medium"><Sparkles className="size-4 text-violet" /> The prompt your settings write</p>
            <p className="text-[17px] leading-snug" aria-live="polite">{composePrompt({ prompt: IDEA, camera: scene.move, light: scene.light })}</p>
          </div>
          <div>
            <p className="mb-2 text-sm font-medium">Lighting</p>
            <Chips label="Lighting" options={LIGHTS} value={scene.light} onChange={(light) => light && setScene((s) => ({ ...s, light }))} />
          </div>
          <div>
            <p className="mb-2 text-sm font-medium">Camera</p>
            <Chips label="Camera" options={CAMERA} value={scene.move} onChange={(move) => move && setScene((s) => ({ ...s, move }))} />
          </div>
        </div>
        <p className="mt-3 text-[13px] text-[#b4bce0]">The landscape is an illustration your browser draws live to preview the controls. It is not AI-generated video.</p>
      </div>
    </section>
  );
}
