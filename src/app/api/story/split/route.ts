import { z } from "zod";
import { ApiError, rateLimit, readJson, route } from "@/lib/http";
import { adScenes, splitStory } from "@/lib/story/split";
import { assistantAvailable, directAd, directStory } from "@/lib/story/assistant";
import { adBriefSchema } from "@/lib/story/model";

export const maxDuration = 300;

const schema = z.strictObject({
  script: z.string().trim().min(1).max(20000).optional(),
  brief: adBriefSchema.optional(),
  seconds: z.number().int().min(1).max(30),
  assistant: z.boolean(),
});

export const POST = route(async ({ request, profile }) => {
  const { script, brief, seconds, assistant } = await readJson(request, schema);
  if (!script && !brief) throw new ApiError(400, "INVALID", "Add your story first.");
  await rateLimit(`split:${profile.id}`, 30, 300);
  if (!assistant) return { characters: [], scenes: brief ? adScenes(brief, seconds) : splitStory(script!, seconds) };
  if (!assistantAvailable()) throw new ApiError(503, "ASSISTANT_OFF", "The script assistant isn't connected. Use the built-in splitter.");
  await rateLimit(`assistant:${profile.id}`, 20, 86400);
  return brief ? directAd(brief, seconds) : directStory(script!, seconds);
});
