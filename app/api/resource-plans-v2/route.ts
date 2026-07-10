import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { PrismaClient } from "@/app/generated/prisma/client";
import { z } from "zod";

// Zod schema for creating/updating resource plans
const ResourcePlanInputSchema = z.object({
  programId: z.string().uuid(),
  projectId: z.string().uuid().nullable(),
  teamId: z.string().uuid(),
  roleId: z.string().uuid().nullable(),
  costRateId: z.string().uuid(),
  // Allow floats and values > 100 for aggregated utilization percentages
  utilizationPercentage: z.number().min(0),
  planningLevel: z.enum(["rough", "detailed"]),
  // Make fteType more flexible - allow null or any string that can be mapped
  fteType: z.union([z.enum(["intern", "extern"]), z.null()]),
  mitarbeiterId: z.string().uuid().nullable(),
  // Allow empty string or null for costCenter
  costCenter: z.union([z.string(), z.null()]),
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

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(request: NextRequest) {
  const prisma = new PrismaClient();
  
  try {
    console.log('🔍 [ResourcePlans V2 API] Starting fresh request...');
    
    const { searchParams } = new URL(request.url);
    const programId = searchParams.get("program_id");
    console.log('📊 [ResourcePlans V2 API] Program ID:', programId);

    const where: any = {};
    if (programId) {
      where.programId = programId;
    }

    console.log('🔎 [ResourcePlans V2 API] Querying database with NEW Prisma Client...');
    
    const resourcePlans = await prisma.resourcePlan.findMany({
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

    console.log(`✅ [ResourcePlans V2 API] Found ${resourcePlans.length} resource plans`);

    // Map to DTO format
    console.log('🔄 [ResourcePlans V2 API] Mapping to DTO format...');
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

    console.log(`✅ [ResourcePlans V2 API] Mapped ${resourcePlansDTO.length} DTOs, returning response`);
    
    await prisma.$disconnect();
    
    return NextResponse.json(resourcePlansDTO);
  } catch (error) {
    console.error("❌ [ResourcePlans V2 API] Error:", error);
    if (error instanceof Error) {
      console.error("❌ [ResourcePlans V2 API] Error message:", error.message);
      console.error("❌ [ResourcePlans V2 API] Error stack:", error.stack);
    }
    
    await prisma.$disconnect();
    
    return NextResponse.json(
      { 
        error: "Failed to fetch resource plans",
        details: error instanceof Error ? error.message : String(error)
      },
      { status: 500 }
    );
  }
}

// POST /api/resource-plans-v2 - Bulk create/update resource plans with transaction support
async function _POST(request: NextRequest) {
  const prisma = new PrismaClient();
  
  try {
    console.log('🔍 [ResourcePlans V2 API] POST - Starting save request...');
    
    const body = await request.json();
    const validationResult = ResourcePlanBulkSaveSchema.safeParse(body);

    if (!validationResult.success) {
      console.error("❌ [ResourcePlans V2 API] Validation failed:", JSON.stringify(validationResult.error.format(), null, 2));
      
      // Extract more user-friendly error messages
      const issues = validationResult.error.issues;
      const errorMessages = issues.map(issue => `${issue.path.join('.')}: ${issue.message}`).join('; ');
      
      await prisma.$disconnect();
      return NextResponse.json(
        {
          error: "Validation failed",
          message: `Validierungsfehler: ${errorMessages}`,
          details: validationResult.error.format(),
        },
        { status: 400 }
      );
    }

    const { programId, plans } = validationResult.data;
    console.log(`📊 [ResourcePlans V2 API] Saving ${plans.length} plans for program ${programId}`);

    // Use Prisma transaction to ensure atomicity
    const result = await prisma.$transaction(async (tx) => {
      // Step 1: Delete all existing resource plans for this program
      const deleteResult = await tx.resourcePlan.deleteMany({
        where: {
          programId: programId,
        },
      });

      console.log(`🗑️ [ResourcePlans V2 API] Deleted ${deleteResult.count} existing plans`);

      // Step 2: Create all new resource plans
      const createdPlans: any[] = [];

      for (const plan of plans) {
        // Keep utilization percentage as decimal for precision (no rounding)
        // This preserves exact hour values when converted back from percentage
        const utilizationPercentage = plan.utilizationPercentage;
        
        // Handle empty costCenter - convert empty string to null
        const costCenter = plan.costCenter === "" ? null : plan.costCenter;
        
        const createdPlan = await tx.resourcePlan.create({
          data: {
            programId: plan.programId,
            projectId: plan.projectId,
            teamId: plan.teamId,
            roleId: plan.roleId,
            costRateId: plan.costRateId,
            utilizationPercentage: utilizationPercentage,
            planningLevel: plan.planningLevel,
            fteType: plan.fteType,
            mitarbeiterId: plan.mitarbeiterId,
            costCenter: costCenter,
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

      console.log(`✅ [ResourcePlans V2 API] Created ${createdPlans.length} new plans`);

      return {
        deleted: deleteResult.count,
        created: createdPlans.length,
        plans: createdPlans,
      };
    });

    await prisma.$disconnect();

    return NextResponse.json({
      success: true,
      message: `Successfully saved ${result.created} resource plans`,
      deleted: result.deleted,
      created: result.created,
    });
  } catch (error) {
    console.error("❌ [ResourcePlans V2 API] Error saving:", error);

    // Check for specific Prisma errors
    if (error instanceof Error) {
      console.error("❌ [ResourcePlans V2 API] Error message:", error.message);
      console.error("❌ [ResourcePlans V2 API] Error stack:", error.stack);
      
      if (error.message.includes("Foreign key constraint")) {
        await prisma.$disconnect();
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

    await prisma.$disconnect();

    return NextResponse.json(
      {
        error: "Failed to save resource plans",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}

// DELETE /api/resource-plans-v2?id=xxx - Delete a specific resource plan
// DELETE /api/resource-plans-v2?programId=xxx&projectId=xxx&teamId=xxx&costRateId=xxx&mitarbeiterId=xxx - Delete all matching plans
async function _DELETE(request: NextRequest) {
  const prisma = new PrismaClient();
  
  try {
    console.log('🔍 [ResourcePlans V2 API] DELETE - Starting delete request...');
    
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    const programId = searchParams.get("programId");
    const projectId = searchParams.get("projectId");
    const teamId = searchParams.get("teamId");
    const costRateId = searchParams.get("costRateId");
    const mitarbeiterId = searchParams.get("mitarbeiterId");
    const costCenter = searchParams.get("costCenter");

    // Single ID delete
    if (id) {
      console.log(`🗑️ [ResourcePlans V2 API] Deleting single plan ${id}`);

      await prisma.resourcePlan.delete({
        where: { id },
      });

      console.log(`✅ [ResourcePlans V2 API] Successfully deleted plan ${id}`);

      await prisma.$disconnect();

      return NextResponse.json({
        success: true,
        message: "Resource plan deleted successfully",
      });
    }

    // Bulk delete by criteria
    if (programId && teamId && costRateId) {
      console.log(`🗑️ [ResourcePlans V2 API] Deleting plans by criteria: programId=${programId}, projectId=${projectId}, teamId=${teamId}, costRateId=${costRateId}, mitarbeiterId=${mitarbeiterId}, costCenter=${costCenter}`);

      const where: any = {
        programId: programId,
        teamId: teamId,
        costRateId: costRateId,
      };

      if (projectId) {
        where.projectId = projectId;
      }

      // Handle mitarbeiterId - can be null or a specific value
      if (mitarbeiterId === "null" || mitarbeiterId === "") {
        where.mitarbeiterId = null;
      } else if (mitarbeiterId) {
        where.mitarbeiterId = mitarbeiterId;
      }

      // Handle costCenter - can be null, empty string, or a specific value
      if (costCenter === "null" || costCenter === "") {
        where.costCenter = null;
      } else if (costCenter) {
        where.costCenter = costCenter;
      }

      const deleteResult = await prisma.resourcePlan.deleteMany({
        where: where,
      });

      console.log(`✅ [ResourcePlans V2 API] Successfully deleted ${deleteResult.count} plans by criteria`);

      await prisma.$disconnect();

      return NextResponse.json({
        success: true,
        message: `${deleteResult.count} resource plan(s) deleted successfully`,
        deletedCount: deleteResult.count,
      });
    }

    await prisma.$disconnect();
    return NextResponse.json(
      { error: "Either 'id' or criteria (programId, teamId, costRateId) are required" },
      { status: 400 }
    );
  } catch (error) {
    console.error("❌ [ResourcePlans V2 API] Error deleting:", error);
    
    await prisma.$disconnect();

    return NextResponse.json(
      {
        error: "Failed to delete resource plan",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}



export const DELETE = withApiGuard(_DELETE);
export const GET = withApiGuard(_GET);
export const POST = withApiGuard(_POST);
