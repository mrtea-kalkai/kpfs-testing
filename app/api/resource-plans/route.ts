import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

// Zod schema for creating/updating resource plans
const ResourcePlanInputSchema = z.object({
  programId: z.string().uuid(),
  projectId: z.string().uuid().nullable(),
  teamId: z.string().uuid(),
  roleId: z.string().uuid().nullable(),
  costRateId: z.string().uuid(),
  utilizationPercentage: z.number().int().min(0).max(100),
  planningLevel: z.enum(["rough", "detailed"]),
  fteType: z.enum(["intern", "extern"]).nullable(),
  mitarbeiterId: z.string().uuid().nullable(),
  costCenter: z.string().nullable(),
  planningDate: z.string().nullable(), // ISO date string
  sprintId: z.string().uuid().nullable(),
  piId: z.string().uuid().nullable(),
  calculatedCosts: z.number().nullable(),
  baselineId: z.string().uuid().nullable(),
  isActive: z.boolean(),
});

const ResourcePlanBulkSaveSchema = z.object({
  programId: z.string().uuid(),
  plans: z.array(ResourcePlanInputSchema),
});

type ResourcePlanInput = z.infer<typeof ResourcePlanInputSchema>;

// GET /api/resource-plans - List all resource plans with optional filtering
// Force dynamic rendering - disable all caching and prerendering
// Updated: 2025-01-16 - Removed epic_id field
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(request: NextRequest) {
  try {
    console.log('🔍 [ResourcePlans API v2] Starting request...');
    
    const { searchParams } = new URL(request.url);
    const programId = searchParams.get("program_id");
    console.log('📊 [ResourcePlans API v2] Program ID:', programId);

    const where: any = {};
    if (programId) {
      where.programId = programId;
    }

    console.log('🔎 [ResourcePlans API v2] Querying database with Prisma Client...');
    
    // Explicitly re-import prisma to ensure fresh client
    const { prisma: freshPrisma } = await import('@/lib/prisma');
    
    const resourcePlans = await freshPrisma.resourcePlan.findMany({
      where,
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

    console.log(`✅ [ResourcePlans API v2] Found ${resourcePlans.length} resource plans`);

    // Map to DTO format matching ORIGINAL API
    console.log('🔄 [ResourcePlans API v2] Mapping to DTO format...');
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

    console.log(`✅ [ResourcePlans API v2] Mapped ${resourcePlansDTO.length} DTOs, returning response`);
    return NextResponse.json(resourcePlansDTO);
  } catch (error) {
    console.error("❌ [ResourcePlans API v2] Error:", error);
    if (error instanceof Error) {
      console.error("❌ [ResourcePlans API v2] Error message:", error.message);
      console.error("❌ [ResourcePlans API v2] Error stack:", error.stack);
    }
    return NextResponse.json(
      { 
        error: "Failed to fetch resource plans",
        details: error instanceof Error ? error.message : String(error)
      },
      { status: 500 }
    );
  }
}

// POST /api/resource-plans - Bulk create/update resource plans with transaction support
// This endpoint replaces all resource plans for a given program with new data
// IMPORTANT: Uses transaction to ensure atomicity (all or nothing)

async function _POST(request: NextRequest) {
  try {
    const body = await request.json();
    const validationResult = ResourcePlanBulkSaveSchema.safeParse(body);

    if (!validationResult.success) {
      return NextResponse.json(
        {
          error: "Validation failed",
          details: validationResult.error.format(),
        },
        { status: 400 }
      );
    }

    const { programId, plans } = validationResult.data;

    // Use Prisma transaction to ensure atomicity
    // If any operation fails, all changes are rolled back
    const result = await prisma.$transaction(async (tx) => {
      // Step 1: Delete all existing resource plans for this program
      const deleteResult = await tx.resourcePlan.deleteMany({
        where: {
          programId: programId,
        },
      });

      console.log(
        `Deleted ${deleteResult.count} existing resource plans for program ${programId}`
      );

      // Step 2: Create all new resource plans
      const createdPlans: any[] = [];

      for (const plan of plans) {
        const createdPlan = await tx.resourcePlan.create({
          data: {
            programId: plan.programId,
            projectId: plan.projectId,
            teamId: plan.teamId,
            roleId: plan.roleId,
            costRateId: plan.costRateId,
            utilizationPercentage: plan.utilizationPercentage,
            planningLevel: plan.planningLevel,
            fteType: plan.fteType,
            mitarbeiterId: plan.mitarbeiterId,
            costCenter: plan.costCenter,
            planningDate: plan.planningDate
              ? new Date(plan.planningDate)
              : null,
            sprintId: plan.sprintId,
            piId: plan.piId,
            calculatedCosts: plan.calculatedCosts,
            baselineId: plan.baselineId,
            isActive: plan.isActive,
          },
        });

        createdPlans.push(createdPlan);
      }

      console.log(`Created ${createdPlans.length} new resource plans`);

      return {
        deleted: deleteResult.count,
        created: createdPlans.length,
        plans: createdPlans,
      };
    });

    return NextResponse.json({
      success: true,
      message: `Successfully saved ${result.created} resource plans`,
      deleted: result.deleted,
      created: result.created,
    });
  } catch (error) {
    console.error("Error saving resource plans:", error);

    // Check for specific Prisma errors
    if (error instanceof Error) {
      if (error.message.includes("Foreign key constraint")) {
        return NextResponse.json(
          {
            error: "Invalid reference",
            message:
              "One or more references (program, project, team, role, cost rate) are invalid",
          },
          { status: 400 }
        );
      }
    }

    return NextResponse.json(
      {
        error: "Failed to save resource plans",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}

// DELETE /api/resource-plans?id=xxx - Delete a specific resource plan

async function _DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { error: "Resource plan ID is required" },
        { status: 400 }
      );
    }

    await prisma.resourcePlan.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting resource plan:", error);
    return NextResponse.json(
      { error: "Failed to delete resource plan" },
      { status: 500 }
    );
  }
}


export const DELETE = withApiGuard(_DELETE);
export const GET = withApiGuard(_GET);
export const POST = withApiGuard(_POST);
