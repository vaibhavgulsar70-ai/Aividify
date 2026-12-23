// Runs the job queue on your own server: npm run worker
// On Vercel or with pg_cron you don't need this. See docs/DEPLOYMENT.md.
const { APP_URL = "http://localhost:3000", CRON_SECRET } = process.env;
if (!CRON_SECRET) throw new Error("CRON_SECRET is missing. See .env.example.");
let ticks = 0;
for (;;) {
  try {
    const maintenance = ticks++ % 60 === 0 ? "1" : "0";
    const response = await fetch(`${APP_URL}/api/cron/worker?maintenance=${maintenance}`, { headers: { Authorization: `Bearer ${CRON_SECRET}` } });
    if (!response.ok) console.error("Worker tick failed:", response.status);
  } catch (error) {
    console.error("App not reachable:", error.message);
  }
  await new Promise((resolve) => setTimeout(resolve, 5000));
}
