import { NextResponse } from "next/server";
import { withApiGuard } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";
import { CronExpressionParser } from "cron-parser";
import {
  CRON_JOB_TYPES,
  CRON_JOB_LABELS,
  CRON_JOB_DESCRIPTIONS,
  type CronJobType,
} from "@/lib/cron-refresh";
import {
  ensureCronScheduler,
  recomputeAllNextRunAt,
} from "@/lib/cron-scheduler";
import { APP_TIMEZONE } from "@/lib/timezone";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface CronJobView {
  jobType: CronJobType;
  label: string;
  description: string;
  enabled: boolean;
  schedule: string;
  scheduleValid: boolean;
  scheduleError?: string;
  lastRunAt: string | null;
  lastRunStatus: "success" | "error" | "running" | null;
  lastRunMessage: string | null;
  lastRunDurationMs: number | null;
  nextRunAt: string | null;
}

interface CombinedView {
  enabled: boolean;
  schedule: string;
  scheduleValid: boolean;
  scheduleError?: string;
  lastRunAt: string | null;
  lastRunStatus: "success" | "error" | "running" | null;
  lastRunMessage: string | null;
  lastRunDurationMs: number | null;
  nextRunAt: string | null;
}

interface JobsResponse {
  mode: "combined" | "individual";
  jobs: CronJobView[];
  combined: CombinedView;
}

function describeSchedule(schedule: string): {
  valid: boolean;
  error?: string;
} {
  try {
    CronExpressionParser.parse(schedule, {
      currentDate: new Date(),
      tz: APP_TIMEZONE,
    });
    return { valid: true };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function _GET() {
  ensureCronScheduler();

  // Make sure a row exists for each known job type so the UI can render
  // all three cards even before the user touches anything.
  for (const jobType of CRON_JOB_TYPES) {
    await prisma.cronJob.upsert({
      where: { jobType },
      update: {},
      create: { jobType, enabled: false, schedule: "0 3 * * *" },
    });
  }
  await prisma.cronSettings.upsert({
    where: { singleton: true },
    update: {},
    create: { singleton: true },
  });

  await recomputeAllNextRunAt();

  const [rows, settings] = await Promise.all([
    prisma.cronJob.findMany({
      where: { jobType: { in: CRON_JOB_TYPES as unknown as string[] } },
    }),
    prisma.cronSettings.findUnique({ where: { singleton: true } }),
  ]);

  const byType = new Map(rows.map((r) => [r.jobType, r]));

  const jobs: CronJobView[] = CRON_JOB_TYPES.map((jobType) => {
    const row = byType.get(jobType)!;
    const desc = describeSchedule(row.schedule);
    return {
      jobType,
      label: CRON_JOB_LABELS[jobType],
      description: CRON_JOB_DESCRIPTIONS[jobType],
      enabled: row.enabled,
      schedule: row.schedule,
      scheduleValid: desc.valid,
      scheduleError: desc.error,
      lastRunAt: row.lastRunAt ? row.lastRunAt.toISOString() : null,
      lastRunStatus: row.lastRunStatus,
      lastRunMessage: row.lastRunMessage,
      lastRunDurationMs: row.lastRunDurationMs,
      nextRunAt: row.nextRunAt ? row.nextRunAt.toISOString() : null,
    };
  });

  const combinedDesc = describeSchedule(settings!.combinedSchedule);
  const combined: CombinedView = {
    enabled: settings!.combinedEnabled,
    schedule: settings!.combinedSchedule,
    scheduleValid: combinedDesc.valid,
    scheduleError: combinedDesc.error,
    lastRunAt: settings!.combinedLastRunAt
      ? settings!.combinedLastRunAt.toISOString()
      : null,
    lastRunStatus: settings!.combinedLastRunStatus,
    lastRunMessage: settings!.combinedLastRunMessage,
    lastRunDurationMs: settings!.combinedLastRunDurationMs,
    nextRunAt: settings!.combinedNextRunAt
      ? settings!.combinedNextRunAt.toISOString()
      : null,
  };

  const response: JobsResponse = {
    mode: settings!.mode,
    jobs,
    combined,
  };

  return NextResponse.json(response);
}

export const GET = withApiGuard(_GET);
