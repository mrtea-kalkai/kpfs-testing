/**
 * In-process cron scheduler for the dashboard "Daten aktualisieren"
 * background work.
 *
 * Operates in two mutually-exclusive modes, controlled by the
 * `cron_settings.mode` singleton:
 *
 *   mode="individual" — each of the three CronJob rows runs on its own
 *                        schedule (when its `enabled` flag is set).
 *
 *   mode="combined"   — only the combined schedule on cron_settings ticks;
 *                        when fired, it runs all three jobs sequentially.
 *
 * A single setInterval ticks once per minute and asks cron-parser whether
 * each active schedule's next occurrence falls within the last tick
 * window. If so, the corresponding work is fired.
 */

import { CronExpressionParser } from "cron-parser";
import { prisma } from "@/lib/prisma";
import {
  CRON_JOB_TYPES,
  type CronJobType,
  runCronJob,
  runCombinedJob,
} from "@/lib/cron-refresh";
import { APP_TIMEZONE } from "@/lib/timezone";

const TICK_INTERVAL_MS = 60_000; // 1 minute

interface SchedulerState {
  timer: NodeJS.Timeout | null;
  lastTickAt: Date | null;
}

const globalForScheduler = globalThis as unknown as {
  __cronScheduler: SchedulerState | undefined;
};

function getState(): SchedulerState {
  if (!globalForScheduler.__cronScheduler) {
    globalForScheduler.__cronScheduler = { timer: null, lastTickAt: null };
  }
  return globalForScheduler.__cronScheduler;
}

function nextOccurrence(schedule: string, enabled: boolean): Date | null {
  if (!enabled) return null;
  try {
    // Interpret the cron expression in Swiss time (CET/CEST) — the returned
    // Date is still an absolute UTC instant.
    const it = CronExpressionParser.parse(schedule, {
      currentDate: new Date(),
      tz: APP_TIMEZONE,
    });
    return it.next().toDate();
  } catch {
    return null;
  }
}

async function recomputeIndividualNextRunAt(
  jobType: CronJobType,
  schedule: string,
  enabled: boolean
) {
  await prisma.cronJob.update({
    where: { jobType },
    data: { nextRunAt: nextOccurrence(schedule, enabled) },
  });
}

async function recomputeCombinedNextRunAt(schedule: string, enabled: boolean) {
  await prisma.cronSettings.upsert({
    where: { singleton: true },
    update: { combinedNextRunAt: nextOccurrence(schedule, enabled) },
    create: {
      singleton: true,
      combinedSchedule: schedule,
      combinedEnabled: enabled,
      combinedNextRunAt: nextOccurrence(schedule, enabled),
    },
  });
}

export async function recomputeAllNextRunAt() {
  const settings = await prisma.cronSettings.upsert({
    where: { singleton: true },
    update: {},
    create: { singleton: true },
  });

  // Only the active mode has a meaningful nextRunAt; clear the other.
  if (settings.mode === "individual") {
    const jobs = await prisma.cronJob.findMany();
    for (const j of jobs) {
      await recomputeIndividualNextRunAt(
        j.jobType as CronJobType,
        j.schedule,
        j.enabled
      );
    }
    await prisma.cronSettings.update({
      where: { singleton: true },
      data: { combinedNextRunAt: null },
    });
  } else {
    await recomputeCombinedNextRunAt(
      settings.combinedSchedule,
      settings.combinedEnabled
    );
    const jobs = await prisma.cronJob.findMany();
    for (const j of jobs) {
      await prisma.cronJob.update({
        where: { id: j.id },
        data: { nextRunAt: null },
      });
    }
  }
}

function isDueInWindow(schedule: string, prev: Date, now: Date): boolean {
  try {
    // The cron expression's hour/minute/etc. fields are interpreted in
    // Swiss time, but the time window (prev → now) is still bounded by
    // absolute UTC instants — so DST transitions are handled naturally.
    const it = CronExpressionParser.parse(schedule, {
      currentDate: prev,
      endDate: now,
      tz: APP_TIMEZONE,
    });
    try {
      it.next();
      return true;
    } catch {
      return false;
    }
  } catch {
    return false;
  }
}

async function tick() {
  const state = getState();
  const now = new Date();
  const prev = state.lastTickAt;
  state.lastTickAt = now;

  // First tick after boot: don't fire "missed" runs from the past — just
  // establish the watermark.
  if (!prev) return;

  let settings;
  try {
    settings = await prisma.cronSettings.findUnique({ where: { singleton: true } });
  } catch (err) {
    console.error("[cron] failed to read cron_settings:", err);
    return;
  }
  if (!settings) return;

  if (settings.mode === "combined") {
    if (!settings.combinedEnabled) return;
    if (!isDueInWindow(settings.combinedSchedule, prev, now)) return;
    const schedule = settings.combinedSchedule;
    runCombinedJob()
      .then(() => recomputeCombinedNextRunAt(schedule, true))
      .catch((err) => console.error("[cron] combined job failed:", err));
    return;
  }

  // mode = individual
  let jobs;
  try {
    jobs = await prisma.cronJob.findMany({ where: { enabled: true } });
  } catch (err) {
    console.error("[cron] failed to read cron_jobs:", err);
    return;
  }

  for (const job of jobs) {
    const jobType = job.jobType as CronJobType;
    if (!(CRON_JOB_TYPES as string[]).includes(jobType)) continue;
    if (!isDueInWindow(job.schedule, prev, now)) continue;

    // Fire and forget — runCronJob persists its own result.
    runCronJob(jobType)
      .then(() => recomputeIndividualNextRunAt(jobType, job.schedule, true))
      .catch((err) => console.error(`[cron] job ${jobType} failed:`, err));
  }
}

/**
 * Idempotently start the scheduler. Safe to call from every /api/cron/*
 * request handler.
 */
export function ensureCronScheduler() {
  const state = getState();
  if (state.timer) return;
  state.lastTickAt = null;
  state.timer = setInterval(() => {
    tick().catch((err) => console.error("[cron] tick error:", err));
  }, TICK_INTERVAL_MS);
  // Don't keep the process alive just for the scheduler.
  if (typeof state.timer.unref === "function") state.timer.unref();
}
