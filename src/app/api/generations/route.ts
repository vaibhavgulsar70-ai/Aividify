import { after } from "next/server";
import { rateLimit, readJson, route, ApiError, isUuid } from "@/lib/http";
import { createGeneration, generationSchema, listJobs } from "@/lib/jobs/service";
import { runWorker } from "@/lib/jobs/worker";
import { isActive } from "@/lib/types";

export const maxDuration = 300;

export const POST = route(async ({ request, profile }) => {
  await rateLimit(`generate:${profile.id}`, 20, 60);
  const jobs = await createGeneration(profile.id, await readJson(request, generationSchema));
  after(() => Promise.all(jobs.map((job) => runWorker({ jobId: job.id }))));
  return { jobs: await listJobs(profile.id, { ids: jobs.map((j) => j.id) }) };
});

export const GET = route(async ({ request, profile }) => {
  await rateLimit(`poll:${profile.id}`, 240, 60);
  const query = request.nextUrl.searchParams;
  const ids = query.get("ids")?.split(",").filter(Boolean);
  if (ids && (ids.length > 50 || !ids.every(isUuid))) throw new ApiError(400, "INVALID", "Invalid job ids.");
  const jobs = await listJobs(profile.id, { ids, active: query.get("active") === "1" });
  // An open tab also moves its own jobs forward, so progress doesn't wait for the next cron minute.
  const waiting = jobs.filter((j) => isActive(j.status));
  if (waiting.length) after(() => Promise.all(waiting.map((j) => runWorker({ jobId: j.id }))));
  return { jobs };
});
