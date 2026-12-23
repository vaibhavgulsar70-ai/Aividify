import type { JobStatus, Mode } from "./types";

export const WORKFLOWS = [
  { id: "text", href: "/studio/text", label: "Text to video", title: "Text to video", intro: "Describe a shot and pick a model to make it." },
  { id: "image", href: "/studio/image", label: "Image to video", title: "Image to video", intro: "Animate a photo or artwork while keeping its subject." },
  { id: "video", href: "/studio/video", label: "Video to video", title: "Video to video", intro: "Give your footage a new look and keep its motion." },
  { id: "character", href: "/studio/character", label: "Characters", title: "Character animation", intro: "Make a cartoon, anime, 3D or realistic character move and act." },
  { id: "cinematic", href: "/studio/cinematic", label: "Cinematic", title: "Cinematic shots", intro: "Direct a single shot: framing, movement and light." },
  { id: "social", href: "/studio/social", label: "Social", title: "Social media video", intro: "Start from the platform, and the frame follows." },
] as const;
export type WorkflowId = (typeof WORKFLOWS)[number]["id"];

export const BUILDERS = [
  { href: "/studio/story", label: "Story to video" },
  { href: "/studio/ads", label: "Advertisements" },
] as const;

export const STATUS: Record<JobStatus, { label: string; detail: string; tone: "neutral" | "violet" | "blue" | "good" | "warn" | "bad" }> = {
  queued: { label: "Queued", detail: "Waiting to be sent to the provider", tone: "neutral" },
  submitting: { label: "Sending", detail: "Sending your request to the provider", tone: "blue" },
  processing: { label: "Generating", detail: "The provider is making your video", tone: "violet" },
  finalizing: { label: "Saving", detail: "Moving the finished video to your private storage", tone: "blue" },
  succeeded: { label: "Ready", detail: "", tone: "good" },
  failed: { label: "Failed", detail: "", tone: "bad" },
  canceled: { label: "Canceled", detail: "", tone: "neutral" },
};

export const MODE_LABEL: Record<Mode, string> = {
  text_to_video: "Text to video",
  image_to_video: "Image to video",
  video_to_video: "Video to video",
  character: "Character performance",
};
