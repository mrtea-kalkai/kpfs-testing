import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ProjectDTO } from "@/lib/types";

// GET /api/projects/[id] - Get a single project
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const project = await prisma.project.findUnique({
      where: { id: params.id },
    });

    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    // Compute the authoritative project budget directly from the Budget table.
    // Only sum rows with periodType === "total" (the "Budget (Total)" values
    // from the Projekt-Budget tab) — yearly breakdown rows must NOT be added.
    const totalBudgetAgg = await prisma.budget.aggregate({
      where: {
        projectId: project.id,
        periodType: "total",
      },
      _sum: { amount: true },
    });
    const totalBudget = totalBudgetAgg._sum.amount?.toNumber() ?? 0;

    const projectDTO = {
      id: project.id,
      name: project.name,
      internal_id: project.internalId,
      description: project.description ?? undefined,
      program_id: project.programId,
      project_type: project.projectType,
      status: project.status,
      start_date: project.startDate?.toISOString(),
      end_date: project.endDate?.toISOString(),
      initialization_start_date: project.initializationStartDate?.toISOString(),
      initialization_end_date: project.initializationEndDate?.toISOString(),
      execution_start_date: project.executionStartDate?.toISOString(),
      execution_end_date: project.executionEndDate?.toISOString(),
      closure_start_date: project.closureStartDate?.toISOString(),
      closure_end_date: project.closureEndDate?.toISOString(),
      budget: totalBudget,
      cached_plan_costs: project.cachedPlanCosts?.toNumber() ?? null,
      plan_costs_updated_at: project.planCostsUpdatedAt?.toISOString() ?? null,
      project_manager: project.projectManager ?? undefined,
      priority: project.priority,
      progress: project.progress,
      is_active: project.isActive,
      created_date: project.createdDate.toISOString(),
      updated_date: project.updatedDate.toISOString(),
    };

    return NextResponse.json(projectDTO);
  } catch (error) {
    console.error("Error fetching project:", error);
    return NextResponse.json(
      { error: "Failed to fetch project" },
      { status: 500 }
    );
  }
}

// PATCH /api/projects/[id] - Update a project

async function _PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const body: Partial<ProjectDTO> = await request.json();

    // Note: we intentionally do NOT allow PATCH to overwrite `Project.budget`
    // directly. The project-level budget is always derived from the "Budget
    // (Total)" rows in the Budget table (periodType === "total") and is kept
    // in sync via the budget APIs. Overwriting it here would cause the value
    // shown on /konfiguration/projekte to drift away from the value in
    // /konfiguration/budgets (e.g. when a forecast update triggers PATCH).
    const project = await prisma.project.update({
      where: { id: params.id },
      data: {
        ...(body.name !== undefined && { name: body.name }),
        ...(body.internal_id !== undefined && { internalId: body.internal_id }),
        ...(body.description !== undefined && { description: body.description }),
        ...(body.program_id !== undefined && { programId: body.program_id }),
        ...(body.project_type !== undefined && { projectType: body.project_type }),
        ...(body.status !== undefined && { status: body.status }),
        ...(body.start_date !== undefined && {
          startDate: body.start_date ? new Date(body.start_date) : null,
        }),
        ...(body.end_date !== undefined && {
          endDate: body.end_date ? new Date(body.end_date) : null,
        }),
        ...(body.initialization_start_date !== undefined && {
          initializationStartDate: body.initialization_start_date
            ? new Date(body.initialization_start_date)
            : null,
        }),
        ...(body.initialization_end_date !== undefined && {
          initializationEndDate: body.initialization_end_date
            ? new Date(body.initialization_end_date)
            : null,
        }),
        ...(body.execution_start_date !== undefined && {
          executionStartDate: body.execution_start_date
            ? new Date(body.execution_start_date)
            : null,
        }),
        ...(body.execution_end_date !== undefined && {
          executionEndDate: body.execution_end_date
            ? new Date(body.execution_end_date)
            : null,
        }),
        ...(body.closure_start_date !== undefined && {
          closureStartDate: body.closure_start_date
            ? new Date(body.closure_start_date)
            : null,
        }),
        ...(body.closure_end_date !== undefined && {
          closureEndDate: body.closure_end_date
            ? new Date(body.closure_end_date)
            : null,
        }),
        // `budget` is intentionally NOT updated from the request body — it is
        // derived from the Budget table (see note above).
        ...(body.cached_plan_costs !== undefined && {
          cachedPlanCosts: body.cached_plan_costs,
        }),
        ...(body.plan_costs_updated_at !== undefined && {
          planCostsUpdatedAt: body.plan_costs_updated_at
            ? new Date(body.plan_costs_updated_at)
            : null,
        }),
        ...(body.project_manager !== undefined && {
          projectManager: body.project_manager,
        }),
        ...(body.priority !== undefined && { priority: body.priority }),
        ...(body.progress !== undefined && { progress: body.progress }),
        ...(body.is_active !== undefined && { isActive: body.is_active }),
      },
    });

    // Always compute `budget` from the "Budget (Total)" rows in the Budget
    // table to guarantee the value is identical to the one shown in the
    // Projekt-Budget tab of /konfiguration/budgets (row "Projekt-Budget",
    // column "Budget (Total)") and is never accidentally modified by e.g.
    // a forecast update.
    const totalBudgetAgg = await prisma.budget.aggregate({
      where: {
        projectId: project.id,
        periodType: "total",
      },
      _sum: { amount: true },
    });
    const totalBudget = totalBudgetAgg._sum.amount?.toNumber() ?? 0;

    const projectDTO = {
      id: project.id,
      name: project.name,
      internal_id: project.internalId,
      description: project.description ?? undefined,
      program_id: project.programId,
      project_type: project.projectType,
      status: project.status,
      start_date: project.startDate?.toISOString(),
      end_date: project.endDate?.toISOString(),
      initialization_start_date: project.initializationStartDate?.toISOString(),
      initialization_end_date: project.initializationEndDate?.toISOString(),
      execution_start_date: project.executionStartDate?.toISOString(),
      execution_end_date: project.executionEndDate?.toISOString(),
      closure_start_date: project.closureStartDate?.toISOString(),
      closure_end_date: project.closureEndDate?.toISOString(),
      budget: totalBudget,
      cached_plan_costs: project.cachedPlanCosts?.toNumber() ?? null,
      plan_costs_updated_at: project.planCostsUpdatedAt?.toISOString() ?? null,
      project_manager: project.projectManager ?? undefined,
      priority: project.priority,
      progress: project.progress,
      is_active: project.isActive,
      created_date: project.createdDate.toISOString(),
      updated_date: project.updatedDate.toISOString(),
    };

    return NextResponse.json(projectDTO);
  } catch (error) {
    console.error("Error updating project:", error);
    return NextResponse.json(
      { error: "Failed to update project" },
      { status: 500 }
    );
  }
}

// DELETE /api/projects/[id] - Delete a project

async function _DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    // First check if project exists and has related data
    const project = await prisma.project.findUnique({
      where: { id: params.id },
      include: {
        epics: true,
        resourcePlans: true,
      },
    });

    if (!project) {
      return NextResponse.json(
        { error: "Project not found" },
        { status: 404 }
      );
    }

    // Log info about related data
    if (project.epics.length > 0 || project.resourcePlans.length > 0) {
      console.log(
        `Project has ${project.epics.length} epics and ${project.resourcePlans.length} resource plans that will be handled by cascade/set null rules`
      );
    }

    // Delete the project (related data will be handled by database constraints)
    await prisma.project.delete({
      where: { id: params.id },
    });

    return NextResponse.json({
      success: true,
      message: "Project deleted successfully",
    });
  } catch (error) {
    console.error("Error deleting project:", error);

    // Provide more detailed error information
    if (error instanceof Error) {
      return NextResponse.json(
        {
          error: "Failed to delete project",
          details: error.message,
        },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { error: "Failed to delete project" },
      { status: 500 }
    );
  }
}


export const DELETE = withApiGuard(_DELETE);
export const GET = withApiGuard(_GET);
export const PATCH = withApiGuard(_PATCH);
