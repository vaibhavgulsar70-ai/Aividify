/** Creative presets. They are written into the prompt, so they work with every model that takes one. */
export interface Preset {
  id: string;
  label: string;
  prompt: string;
}

const preset = (id: string, label: string, prompt: string): Preset => ({ id, label, prompt });

export const STYLES = [
  preset("realistic", "Realistic", "photorealistic, natural detail, true-to-life textures"),
  preset("cinematic", "Cinematic", "cinematic film look, shallow depth of field, rich color grading"),
  preset("anime", "Anime", "anime style, clean line work, expressive cel shading"),
  preset("cartoon", "Cartoon", "cartoon animation style, bold shapes, playful motion"),
  preset("3d", "3D", "high-quality 3D animation render, soft global illumination"),
  preset("fantasy", "Fantasy", "epic fantasy art direction, magical atmosphere"),
  preset("documentary", "Documentary", "documentary footage, observational handheld realism"),
  preset("commercial", "Commercial", "polished commercial look, crisp product-grade lighting"),
  preset("artistic", "Artistic", "painterly art direction, visible brush texture"),
];

export const CAMERAS = [
  preset("zoom_in", "Zoom in", "slow zoom in"),
  preset("zoom_out", "Zoom out", "slow zoom out revealing the scene"),
  preset("pan", "Pan", "smooth horizontal pan"),
  preset("tilt", "Tilt", "smooth vertical tilt"),
  preset("tracking", "Tracking", "tracking shot following the subject"),
  preset("orbit", "Orbit", "camera orbits around the subject"),
];

export const LIGHTS = [
  preset("natural", "Natural", "soft natural light"),
  preset("studio", "Studio", "controlled studio lighting"),
  preset("dramatic", "Dramatic", "dramatic high-contrast lighting with deep shadows"),
  preset("neon", "Neon", "neon lighting with colored reflections"),
  preset("golden_hour", "Golden hour", "warm golden hour sunlight, long shadows"),
];

export const SHOTS = [
  preset("drone", "Drone", "aerial drone shot sweeping over the scene"),
  preset("wide", "Wide shot", "wide establishing shot"),
  preset("close_up", "Close-up", "intimate close-up shot"),
  preset("slow_motion", "Slow motion", "slow motion, fluid high-frame-rate movement"),
  preset("low_angle", "Low angle", "low-angle hero shot"),
  preset("pov", "Point of view", "first-person point of view shot"),
];

export const EXPRESSIONS = [
  preset("talking", "Talking", "the character talks naturally with matching lip and head movement"),
  preset("smiling", "Smiling", "the character breaks into a warm smile"),
  preset("walking", "Walking", "the character walks forward with natural body movement"),
  preset("waving", "Waving", "the character waves at the viewer"),
  preset("dancing", "Dancing", "the character dances with energetic full-body movement"),
  preset("surprised", "Surprised", "the character reacts with surprise"),
];

export interface Platform {
  id: string;
  label: string;
  aspect: "9:16" | "16:9";
  note: string;
  prompt: string;
}
const vertical = "vertical social video, strong visual hook in the first second, subject centered with clear space for captions";
export const PLATFORMS: Platform[] = [
  { id: "youtube_shorts", label: "YouTube Shorts", aspect: "9:16", note: "Vertical 9:16", prompt: vertical },
  { id: "instagram_reels", label: "Instagram Reels", aspect: "9:16", note: "Vertical 9:16", prompt: vertical },
  { id: "tiktok", label: "TikTok", aspect: "9:16", note: "Vertical 9:16", prompt: vertical },
  { id: "facebook_reels", label: "Facebook Reels", aspect: "9:16", note: "Vertical 9:16", prompt: vertical },
  { id: "youtube_long", label: "YouTube long video", aspect: "16:9", note: "Widescreen 16:9. Generate shots here, then join them in the editor.", prompt: "widescreen online video shot, clear composition" },
];

export const FAITHFUL = "keep the subject's identity, face, clothing and proportions exactly as in the source image";

export interface PromptParts {
  prompt: string;
  style?: string;
  camera?: string;
  light?: string;
  shot?: string;
  expression?: string;
  platform?: string;
  faithful?: boolean;
}

const find = (list: { id: string; prompt: string }[], id?: string) => list.find((p) => p.id === id)?.prompt;

/** Builds the exact prompt that is sent to the model. The user can see it before generating. */
export function composePrompt(parts: PromptParts) {
  const user = parts.prompt.trim().replace(/[\s.]+$/, "");
  const extras = [
    find(EXPRESSIONS, parts.expression),
    find(SHOTS, parts.shot),
    find(CAMERAS, parts.camera),
    find(LIGHTS, parts.light),
    find(STYLES, parts.style),
    find(PLATFORMS, parts.platform),
    parts.faithful ? FAITHFUL : undefined,
  ].filter(Boolean) as string[];
  const tail = extras.map((e) => e[0].toUpperCase() + e.slice(1)).join(". ");
  return [user, tail].filter(Boolean).join(". ") + (user || tail ? "." : "");
}
