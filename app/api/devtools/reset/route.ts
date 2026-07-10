import { withApiGuard } from "@/lib/api-guard";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Delete all data except users
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _POST() {
  try {
    // Delete in proper order to respect foreign key constraints
    await prisma.$transaction([
      // 1. Delete junction tables and dependent records first
      prisma.teamCostRateAssignment.deleteMany({}),
      prisma.teamRoleAssignment.deleteMany({}),
      prisma.userPermission.deleteMany({}),
      prisma.serviceTypeMapping.deleteMany({}),
      prisma.importError.deleteMany({}),
      prisma.creditPlan.deleteMany({}),
      prisma.costPlan.deleteMany({}),
      prisma.budget.deleteMany({}),
      prisma.baseline.deleteMany({}),
      prisma.actualHour.deleteMany({}),
      prisma.mitarbeiter.deleteMany({}),
      prisma.absence.deleteMany({}),
      prisma.resourcePlan.deleteMany({}),
      prisma.sprint.deleteMany({}),
      prisma.programIncrement.deleteMany({}),
      prisma.epic.deleteMany({}),
      prisma.kostenstellenTarif.deleteMany({}),
      prisma.standardCostProfileCategory.deleteMany({}),
      prisma.standardCostProfile.deleteMany({}),
      prisma.costCenter.deleteMany({}),
      prisma.costRate.deleteMany({}),
      prisma.role.deleteMany({}),
      prisma.team.deleteMany({}),
      prisma.project.deleteMany({}),
      prisma.program.deleteMany({}),
    ]);

    return NextResponse.json({
      success: true,
      message:
        "All data deleted successfully (users preserved)! Database is now clean.",
    });
  } catch (error) {
    console.error("Error resetting data:", error);
    return NextResponse.json(
      {
        error: "Failed to reset data",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}


export const POST = withApiGuard(_POST);
