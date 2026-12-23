import { z } from "zod";

export const characterSchema = z.strictObject({ name: z.string().max(60), look: z.string().max(400) });
export type Character = z.infer<typeof characterSchema>;

export const adBriefSchema = z.strictObject({
  type: z.enum(["showcase", "brand", "social"]),
  product: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(1000),
  audience: z.string().max(200),
  tone: z.string().max(60),
  callToAction: z.string().max(80),
});
export type AdBrief = z.infer<typeof adBriefSchema>;

/** Stored in projects.data for story and ad projects. */
export const storyDataSchema = z.strictObject({
  script: z.string().max(20000),
  characters: z.array(characterSchema).max(6),
  style: z.string().max(40),
  light: z.string().max(40),
  aspect: z.enum(["16:9", "9:16", "1:1"]),
  resolution: z.number().int(),
  modelId: z.string().max(60),
  referenceAssetId: z.uuid().nullable(),
  brief: adBriefSchema.nullable(),
});
export type StoryData = z.infer<typeof storyDataSchema>;

export const sceneSchema = z.strictObject({
  id: z.uuid(),
  title: z.string().max(160),
  narration: z.string().max(1500),
  prompt: z.string().max(3000),
  duration: z.number().int().min(1).max(60),
});
export type Scene = z.infer<typeof sceneSchema> & { job_id?: string | null };
export type SceneDraft = Omit<Scene, "id" | "job_id">;

/** Repeats the look of every character a scene mentions, which is what keeps them alike between shots. */
export function scenePrompt(scene: Pick<Scene, "prompt">, characters: Character[]) {
  const text = scene.prompt.trim().replace(/[\s.]+$/, "");
  const present = characters.filter((c) => c.name.trim() && c.look.trim() && text.toLowerCase().includes(c.name.trim().toLowerCase()));
  return [text, ...present.map((c) => `${c.name.trim()} is ${c.look.trim().replace(/[\s.]+$/, "")}`)].join(". ");
}
