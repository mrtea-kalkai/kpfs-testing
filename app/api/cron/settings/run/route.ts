import { NextRequest, NextResponse } from "next/server";
import { withApiGuard } from "@/lib/api-guard";
import { runCombinedJob } from "@/lib/cron-refresh";
import { ensureCronScheduler } from "@/lib/cron-scheduler";

export const dynamic = "force-dynamic";
export const revalidate = 0;
// Sequential combined run can iterate over many entities — budget enough.
export const maxDuration = 600;

/**
 * POST /api/cron/settings/run — manually trigger the combined job
 * (runs all three "Daten aktualisieren" jobs sequentially).
 */
async function _POST(_request: NextRequest) {
  ensureCronScheduler();
  try {
    const result = await runCombinedJob();
    return NextResponse.json({
      success: result.success,
      message: result.message,
      durationMs: result.durationMs,
      startedAt: result.startedAt.toISOString(),
      finishedAt: result.finishedAt.toISOString(),
      perJob: result.perJob.map((r) => ({
        jobType: r.jobType,
        success: r.success,
        processed: r.processed,
        succeeded: r.succeeded,
        failed: r.failed,
        durationMs: r.durationMs,
        message: r.message,
      })),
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
