import { NextRequest, NextResponse } from "next/server";
import { withApiGuard } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";
import { CronExpressionParser } from "cron-parser";
import { isCronJobType } from "@/lib/cron-refresh";
import { ensureCronScheduler } from "@/lib/cron-scheduler";
import { APP_TIMEZONE } from "@/lib/timezone";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type RouteCtx = { params: Promise<{ jobType: string }> };

async function _PATCH(request: NextRequest, ctx: RouteCtx) {
  ensureCronScheduler();
  const { jobType } = await ctx.params;
  if (!isCronJobType(jobType)) {
    return NextResponse.json({ error: "Unknown job type" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const data: { enabled?: boolean; schedule?: string; nextRunAt?: Date | null } = {};
  if (body && typeof body === "object") {
    const b = body as Record<string, unknown>;
    if (typeof b.enabled === "boolean") data.enabled = b.enabled;
    if (typeof b.schedule === "string") {
      const sched = b.schedule.trim();
      try {
        const it = CronExpressionParser.parse(sched, {
          currentDate: new Date(),
          tz: APP_TIMEZONE,
        });
        data.schedule = sched;
        data.nextRunAt = it.next().toDate();
      } catch (err) {
        return NextResponse.json(
          {
            error: "Invalid cron expression",
            details: err instanceof Error ? err.message : String(err),
          },
          { status: 400 }
        );
      }
    }
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  // If enabled was changed (but schedule wasn't), still recompute next run.
  if (data.enabled !== undefined && data.schedule === undefined) {
    const current = await prisma.cronJob.findUnique({ where: { jobType } });
    if (current) {
      if (data.enabled) {
        try {
          const it = CronExpressionParser.parse(current.schedule, {
            currentDate: new Date(),
            tz: APP_TIMEZONE,
          });
          data.nextRunAt = it.next().toDate();
        } catch {
          data.nextRunAt = null;
        }
      } else {
        data.nextRunAt = null;
      }
    }
  }

  const updated = await prisma.cronJob.upsert({
    where: { jobType },
    update: data,
    create: {
      jobType,
      enabled: data.enabled ?? false,
      schedule: data.schedule ?? "0 3 * * *",
      nextRunAt: data.nextRunAt ?? null,
    },
  });

  return NextResponse.json({
    jobType: updated.jobType,
    enabled: updated.enabled,
    schedule: updated.schedule,
    nextRunAt: updated.nextRunAt?.toISOString() ?? null,
  });
}

export const PATCH = withApiGuard(_PATCH);
