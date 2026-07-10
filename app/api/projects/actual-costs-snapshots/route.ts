import { NextRequest, NextResponse } from "next/server";
import { withApiGuard } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * GET /api/projects/actual-costs-snapshots
 *
 * Returns the latest persisted Ist-Kosten snapshot for every project,
 * including the cached Budgetverbrauch percentage. Used by the project
 * configuration page to hydrate the Budget bar without recomputing on the
 * client. Mirrors the data the Steuerung dashboard reads from the same
 * snapshot table.
 */
async function _GET(_request: NextRequest) {
  try {
    const snapshots = await prisma.projectActualCostsSnapshot.findMany({
      select: {
        projectId: true,
        actualCostsToDeadline: true,
        budgetReference: true,
        budgetUsage: true,
        programDeadline: true,
        calculatedAt: true,
      },
    });

    const data = snapshots.map((snap) => ({
      projectId: snap.projectId,
      actualCostsToDeadline: snap.actualCostsToDeadline.toNumber(),
      budgetReference: snap.budgetReference?.toNumber() ?? null,
      budgetUsage: snap.budgetUsage?.toNumber() ?? null,
      programDeadline: snap.programDeadline,
      calculatedAt: snap.calculatedAt,
    }));

    return NextResponse.json({ success: true, snapshots: data });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Unknown error";
    console.error("Error loading actual costs snapshots:", error);
    return NextResponse.json(
      { error: "Failed to load snapshots", details: msg },
      { status: 500 }
    );
  }
}

export const GET = withApiGuard(_GET);
