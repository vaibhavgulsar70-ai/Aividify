import { describe, expect, it } from "vitest";
import { buildInput } from "@/lib/providers/build-input";
import { capabilitiesSchema, requestMapSchema, type Capabilities, type ModelView } from "@/lib/generation/schema";
import { durationOptions, fitSettings, quote, settingsProblem } from "@/lib/generation/settings";
import { composePrompt } from "@/lib/generation/options";
import { adminDb } from "@/lib/supabase/admin";

const { data } = await adminDb().from("ai_models").select("*");
const models = Object.fromEntries(data!.map((m) => [m.id, m]));
const input = (id: string, settings: object, extra: object = {}) =>
  buildInput({ map: models[id].request_map, prompt: "a fox", settings: settings as never, ...extra });

describe("seeded catalogue", () => {
  it("has valid capabilities, request maps and prices", () => {
    expect(data!.length).toBeGreaterThan(10);
    for (const m of data!) {
      const caps = capabilitiesSchema.parse(m.capabilities);
      const map = requestMapSchema.parse(m.request_map);
      for (const mode of m.modes) expect(map.endpoints[mode as "character"], `${m.id} ${mode}`).toBeTruthy();
      for (const r of caps.resolutions) expect(m.credits_per_second[r], `${m.id} ${r}`).toBeGreaterThan(0);
      if (caps.negative_prompt) expect(map.fields.negative_prompt).toBeTruthy();
      if (caps.seed) expect(map.fields.seed).toBeTruthy();
      if (caps.audio) expect(map.fields.audio).toBeTruthy();
      if (caps.creativity) expect(map.creativity).toBeTruthy();
      if (caps.motion) expect(map.motion).toBeTruthy();
    }
  });
});

describe("provider request bodies", () => {
  it("formats Veo durations and 4K", () => {
    expect(input("veo-3.1", { aspect: "9:16", resolution: 2160, duration: 8, audio: false, seed: 0 })).toEqual({
      prompt: "a fox", aspect_ratio: "9:16", resolution: "4k", duration: "8s", generate_audio: false, seed: 0,
    });
  });
  it("inverts creativity into Kling's cfg_scale", () => {
    expect(input("kling-2.5-turbo", { aspect: "1:1", resolution: 1080, duration: 5, creativity: 0.75 })).toMatchObject({ cfg_scale: 0.25, duration: "5" });
  });
  it("turns an aspect ratio into Runway pixels", () => {
    expect(input("runway-gen4.5", { aspect: "9:16", resolution: 720, duration: 6 })).toEqual({ model: "gen4.5", promptText: "a fox", ratio: "720:1280", duration: 6 });
  });
  it("nests Act-Two inputs", () => {
    expect(input("runway-act-two", { aspect: "16:9", resolution: 720, motion: 1 }, { prompt: "", imageUrl: "https://i", videoUrl: "https://v" })).toEqual({
      model: "act_two", character: { type: "image", uri: "https://i" }, reference: { type: "video", uri: "https://v" }, bodyControl: true, ratio: "1280:720", expressionIntensity: 5,
    });
  });
});

describe("settings", () => {
  const caps: Capabilities = { durations: { values: [4, 6, 8] }, aspect_ratios: { text_to_video: ["16:9"] }, resolutions: [720, 1080], prompt_max: 100 };
  it("rejects what a model does not support", () => {
    const ok = { aspect: "16:9", resolution: 720, duration: 6 } as const;
    expect(settingsProblem(caps, "text_to_video", ok)).toBeNull();
    expect(settingsProblem(caps, "text_to_video", { ...ok, duration: 5 })).toMatch(/duration/);
    expect(settingsProblem(caps, "text_to_video", { ...ok, aspect: "4:5" })).toMatch(/4:5/);
    expect(settingsProblem(caps, "text_to_video", { ...ok, seed: 1 })).toMatch(/seed/);
    expect(settingsProblem(caps, "text_to_video", { ...ok, resolution: 2160 })).toMatch(/2160/);
  });
  it("fits earlier choices to a new model and plan", () => {
    const model = { capabilities: caps } as ModelView;
    expect(fitSettings(model, "text_to_video", { aspect: "9:16", duration: 7, resolution: 1080, seed: 4 }, { max_duration: 6, max_resolution: 720 }))
      .toMatchObject({ aspect: "16:9", duration: 6, resolution: 720, seed: undefined });
    expect(durationOptions(caps, 6)).toEqual([4, 6]);
  });
  it("quotes by the second, rounding a source video up", () => {
    expect(quote(caps, { "720": 12 }, { resolution: 720, duration: 5 })).toBe(60);
    expect(quote({ resolutions: [720], prompt_max: 1, minimum_seconds: 2 }, { "720": 28 }, { resolution: 720 }, 1)).toBe(56);
    expect(quote({ resolutions: [720], prompt_max: 1 }, { "720": 28 }, { resolution: 720 }, 4.4)).toBe(140);
    expect(quote(caps, {}, { resolution: 720, duration: 5 })).toBeNull();
  });
  it("adds presets to the prompt", () => {
    expect(composePrompt({ prompt: "A fox runs.", camera: "orbit", light: "neon" })).toBe("A fox runs. Camera orbits around the subject. Neon lighting with colored reflections.");
    expect(composePrompt({ prompt: "" })).toBe("");
  });
});
