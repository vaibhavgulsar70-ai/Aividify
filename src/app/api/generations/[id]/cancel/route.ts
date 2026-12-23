import { ApiError, requireUuid, route } from "@/lib/http";
import { cancelJob } from "@/lib/jobs/worker";
import { listJobs } from "@/lib/jobs/service";

export const POST = route<{ id: string }>(async ({ profile, params }) => {
  const result = await cancelJob(requireUuid(params.id), profile.id);
  if (result === "busy") throw new ApiError(409, "BUSY", "This generation is changing state right now. Try again in a few seconds.");
  if (result === "refused") throw new ApiError(502, "NOT_CANCELED", "The provider didn't accept the cancellation. The generation is still running.");
  return { jobs: await listJobs(profile.id, { ids: [params.id] }) };
});
