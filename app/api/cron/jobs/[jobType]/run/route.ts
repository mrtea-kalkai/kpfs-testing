import { NextRequest, NextResponse } from "next/server";
import { withApiGuard } from "@/lib/api-guard";
import { runCronJob, isCronJobType } from "@/lib/cron-refresh";
import { ensureCronScheduler } from "@/lib/cron-scheduler";

export const dynamic = "force-dynamic";
export const revalidate = 0;
// "Daten aktualisieren" jobs can iterate over hundreds of projects /
// epics, each fetching paginated report data — give the route enough
// budget to finish.
export const maxDuration = 300;

type RouteCtx = { params: Promise<{ jobType: string }> };

async function _POST(_request: NextRequest, ctx: RouteCtx) {
  ensureCronScheduler();
  const { jobType } = await ctx.params;
  if (!isCronJobType(jobType)) {
    return NextResponse.json({ error: "Unknown job type" }, { status: 404 });
  }
  try {
    const result = await runCronJob(jobType);
    return NextResponse.json({
      success: result.success,
      message: result.message,
      processed: result.processed,
      succeeded: result.succeeded,
      failed: result.failed,
      durationMs: result.durationMs,
      startedAt: result.startedAt.toISOString(),
      finishedAt: result.finishedAt.toISOString(),
      errors: result.errors,
    });
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : String(err),
      },
      { status: 409 }
    );
  }
}

export const POST = withApiGuard(_POST);
