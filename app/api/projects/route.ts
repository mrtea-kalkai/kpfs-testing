import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ProjectDTO } from "@/lib/types";
import { getCurrentUser } from "@/lib/auth";

// GET /api/projects - List all projects (with optional filtering)
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const programId = searchParams.get("program_id");
    const isActive = searchParams.get("is_active");

    // Row-level scoping: a programmleiter only ever sees projects of his
    // assigned program. If the role is set but no program is assigned yet,
    // return an empty list (fail-closed) rather than leaking all projects.
    const currentUser = await getCurrentUser();
    let scopedProgramId: string | null = null;
    if (currentUser.appRole === "programmleiter") {
      if (!currentUser.assignedProgramId) {
        return NextResponse.json([]);
      }
      scopedProgramId = currentUser.assignedProgramId;
      // If the request also passes ?program_id=..., it must match the
      // assigned program; otherwise we return empty.
      if (programId && programId !== scopedProgramId) {
        return NextResponse.json([]);
      }
    }

    const effectiveProgramId = scopedProgramId ?? programId;

    const projects = await prisma.project.findMany({
      where: {
        ...(effectiveProgramId && { programId: effectiveProgramId }),
        ...(isActive !== null && { isActive: isActive === "true" }),
      },
      orderBy: {
        name: "asc",
      },
    });

    // Compute the authoritative project budget directly from the Budget table.
    // We only sum rows where periodType === "total" (i.e. the "Budget (Total)"
    // values from the Projekt-Budget tab in /konfiguration/budgets); yearly
    // breakdown rows must NOT be added here, otherwise we'd double-count.
    const projectIds = projects.map((p) => p.id);
    const totalBudgetRows =
      projectIds.length > 0
        ? await prisma.budget.groupBy({
            by: ["projectId"],
            where: {
              projectId: { in: projectIds },
              periodType: "total",
            },
            _sum: { amount: true },
          })
        : [];
    const totalBudgetByProject = new Map<string, number>();
    for (const row of totalBudgetRows) {
      if (row.projectId) {
        totalBudgetByProject.set(row.projectId, row._sum.amount?.toNumber() ?? 0);
      }
    }

    // Convert camelCase to snake_case for frontend compatibility
    const projectsDTO = projects.map((project) => ({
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
      budget: totalBudgetByProject.get(project.id) ?? 0,
      cached_plan_costs: project.cachedPlanCosts?.toNumber() ?? null,
      plan_costs_updated_at: project.planCostsUpdatedAt?.toISOString() ?? null,
      project_manager: project.projectManager ?? undefined,
      priority: project.priority,
      progress: project.progress,
      is_active: project.isActive,
      created_date: project.createdDate.toISOString(),
      updated_date: project.updatedDate.toISOString(),
    }));

    return NextResponse.json(projectsDTO);
  } catch (error) {
    console.error("Error fetching projects:", error);
    return NextResponse.json(
      { error: "Failed to fetch projects" },
      { status: 500 }
    );
  }
}

// POST /api/projects - Create a new project

async function _POST(request: NextRequest) {
  try {
    const body: ProjectDTO = await request.json();

    // Validate required fields
    if (!body.name || !body.internal_id || !body.program_id) {
      return NextResponse.json(
        { error: "Missing required fields: name, internal_id, program_id" },
        { status: 400 }
      );
    }

    const project = await prisma.project.create({
      data: {
        name: body.name,
        internalId: body.internal_id,
        description: body.description || null,
        programId: body.program_id,
        projectType: body.project_type || "internal",
        status: body.status || "planning",
        startDate: body.start_date ? new Date(body.start_date) : null,
        endDate: body.end_date ? new Date(body.end_date) : null,
        initializationStartDate: body.initialization_start_date
          ? new Date(body.initialization_start_date)
          : null,
        initializationEndDate: body.initialization_end_date
          ? new Date(body.initialization_end_date)
          : null,
        executionStartDate: body.execution_start_date
          ? new Date(body.execution_start_date)
          : null,
        executionEndDate: body.execution_end_date
          ? new Date(body.execution_end_date)
          : null,
        closureStartDate: body.closure_start_date
          ? new Date(body.closure_start_date)
          : null,
        closureEndDate: body.closure_end_date
          ? new Date(body.closure_end_date)
          : null,
        budget: body.budget,
        projectManager: body.project_manager || null,
        priority: body.priority || "medium",
        progress: body.progress || 0,
        isActive: body.is_active !== undefined ? body.is_active : true,
      },
    });

    // On create there are no Budget rows yet; the total project budget is
    // therefore 0. It will be populated via the Budget table (see
    // /api/budgets/*) and always derived from `periodType === "total"` rows.
    const totalBudgetAgg = await prisma.budget.aggregate({
      where: {
        projectId: project.id,
        periodType: "total",
      },
      _sum: { amount: true },
    });
    const totalBudget = totalBudgetAgg._sum.amount?.toNumber() ?? 0;

    // Convert response to DTO format
    const projectDTO = {
      id: project.id,
      name: project.name,
      internal_id: project.internalId,
      description: project.description,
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
      project_manager: project.projectManager,
      priority: project.priority,
      progress: project.progress,
      is_active: project.isActive,
      created_date: project.createdDate.toISOString(),
      updated_date: project.updatedDate.toISOString(),
    };

    return NextResponse.json(projectDTO, { status: 201 });
  } catch (error) {
    console.error("Error creating project:", error);
    return NextResponse.json(
      { error: "Failed to create project" },
      { status: 500 }
    );
  }
}


export const GET = withApiGuard(_GET);
export const POST = withApiGuard(_POST);
