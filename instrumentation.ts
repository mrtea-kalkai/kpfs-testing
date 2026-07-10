/**
 * Boots in-process background work once per Node server lifetime.
 *
 * Currently only starts the cron scheduler for the three dashboard
 * "Daten aktualisieren" jobs configured under /administration/devtools.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { ensureCronScheduler } = await import("@/lib/cron-scheduler");
  ensureCronScheduler();
}
