import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(request: NextRequest) {
  try {
    console.log('🔍 Testing resource plans API...');
    
    const { searchParams } = new URL(request.url);
    const programId = searchParams.get("program_id");

    if (!programId) {
      return NextResponse.json({ error: "program_id required" }, { status: 400 });
    }

    console.log('📊 Fetching resource plans for program:', programId);

    const resourcePlans = await prisma.resourcePlan.findMany({
      where: { programId },
      include: {
        costRate: {
          include: {
            standardCostProfile: true,
          },
        },
        program: true,
        project: true,
        team: true,
        role: true,
        mitarbeiter: true,
        sprint: true,
        programIncrement: true,
        baseline: true,
      },
      orderBy: [
        { projectId: "asc" },
        { teamId: "asc" },
        { planningLevel: "asc" },
      ],
    });

    console.log(`✅ Found ${resourcePlans.length} resource plans`);

    // Map to DTO format
    const resourcePlansDTO = resourcePlans.map((plan) => ({
      id: plan.id,
      program_id: plan.programId,
      project_id: plan.projectId,
      team_id: plan.teamId,
      role_id: plan.roleId,
      cost_rate_id: plan.costRateId,
      utilization_percentage: plan.utilizationPercentage,
      planning_level: plan.planningLevel,
      fte_type: plan.fteType,
      mitarbeiter_id: plan.mitarbeiterId,
      cost_center: plan.costCenter,
      planning_date: plan.planningDate?.toISOString().split("T")[0],
      sprint_id: plan.sprintId,
      pi_id: plan.piId,
      calculated_costs: plan.calculatedCosts
        ? parseFloat(plan.calculatedCosts.toString())
        : null,
      baseline_id: plan.baselineId,
      is_active: plan.isActive,
      created_date: plan.createdDate.toISOString(),
      updated_date: plan.updatedDate.toISOString(),
    }));

    console.log(`✅ Mapped to ${resourcePlansDTO.length} DTOs`);

    return NextResponse.json({
      success: true,
      count: resourcePlansDTO.length,
      data: resourcePlansDTO
    });
  } catch (error) {
    console.error("❌ Error in test-resource-plans:", error);
    if (error instanceof Error) {
      console.error("Error message:", error.message);
      console.error("Error stack:", error.stack);
    }
    return NextResponse.json(
      { 
        error: "Internal server error",
        message: error instanceof Error ? error.message : String(error)
      },
      { status: 500 }
    );
  }
}


export const GET = withApiGuard(_GET);
