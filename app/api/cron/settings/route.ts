import { NextRequest, NextResponse } from "next/server";
import { withApiGuard } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";
import { CronExpressionParser } from "cron-parser";
import {
  ensureCronScheduler,
  recomputeAllNextRunAt,
} from "@/lib/cron-scheduler";
import { APP_TIMEZONE } from "@/lib/timezone";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * PATCH /api/cron/settings — update the mode (combined | individual) and/or
 * the combined-mode schedule + enabled flag. Toggling the mode does NOT
 * destroy the configuration of the other mode; the scheduler simply
 * ignores it while inactive.
 */
async function _PATCH(request: NextRequest) {
  ensureCronScheduler();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const data: {
    mode?: "combined" | "individual";
    combinedSchedule?: string;
    combinedEnabled?: boolean;
  } = {};

  if (body && typeof body === "object") {
    const b = body as Record<string, unknown>;
    if (b.mode === "combined" || b.mode === "individual") {
      data.mode = b.mode;
    }
    if (typeof b.combinedEnabled === "boolean") {
      data.combinedEnabled = b.combinedEnabled;
    }
    if (typeof b.combinedSchedule === "string") {
      const sched = b.combinedSchedule.trim();
      try {
        CronExpressionParser.parse(sched, {
          currentDate: new Date(),
          tz: APP_TIMEZONE,
        });
      } catch (err) {
        return NextResponse.json(
          {
            error: "Invalid cron expression",
            details: err instanceof Error ? err.message : String(err),
          },
          { status: 400 }
        );
      }
      data.combinedSchedule = sched;
    }
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  await prisma.cronSettings.upsert({
    where: { singleton: true },
    update: data,
    create: { singleton: true, ...data },
  });

  // Mode / schedule changes can move the nextRunAt watermark on either
  // the combined row or the per-job rows — recompute everything.
  await recomputeAllNextRunAt();

  const settings = await prisma.cronSettings.findUnique({
    where: { singleton: true },
  });

  return NextResponse.json({
    mode: settings!.mode,
    combinedEnabled: settings!.combinedEnabled,
    combinedSchedule: settings!.combinedSchedule,
    combinedNextRunAt: settings!.combinedNextRunAt?.toISOString() ?? null,
  });
}

export const PATCH = withApiGuard(_PATCH);
