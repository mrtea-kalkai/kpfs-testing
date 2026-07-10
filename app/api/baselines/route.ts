import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

// Legacy baseline API (copy-based snapshots used by /baseline-erzeugung).
// The new Basisplanung feature uses /api/basisplanungen with its own table.
export const dynamic = "force-dynamic";
export const revalidate = 0;

type BaselineRecord = {
  id: string;
  programId: string | null;
  projectId: string | null;
  name: string;
  description: string | null;
  baselineDate: Date;
  snapshotData: unknown;
  isActive: boolean;
  createdDate: Date;
  updatedDate: Date;
};

function serialize(baseline: BaselineRecord) {
  return {
    id: baseline.id,
    program_id: baseline.programId,
    project_id: baseline.projectId,
    name: baseline.name,
    description: baseline.description,
    baseline_date: baseline.baselineDate.toISOString().split("T")[0],
    snapshot_data: baseline.snapshotData,
    is_active: baseline.isActive,
    created_date: baseline.createdDate.toISOString(),
    updated_date: baseline.updatedDate.toISOString(),
  };
}

// GET /api/baselines - List baselines or get single baseline
async function _GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const id = searchParams.get("id");
    const programId = searchParams.get("program_id");
    const projectId = searchParams.get("project_id");
    const includeInactive = searchParams.get("include_inactive") === "true";

    if (id) {
      const baseline = (await prisma.baseline.findUnique({
        where: { id },
      })) as BaselineRecord | null;
      if (!baseline) {
        return NextResponse.json({ error: "Baseline not found" }, { status: 404 });
      }
      return NextResponse.json(serialize(baseline));
    }

    const whereClause: Record<string, unknown> = {};
    if (programId) whereClause.programId = programId;
    if (projectId) whereClause.projectId = projectId;
    if (!includeInactive) whereClause.isActive = true;

    const baselines = (await prisma.baseline.findMany({
      where: whereClause,
      orderBy: { baselineDate: "desc" },
    })) as BaselineRecord[];

    return NextResponse.json(baselines.map(serialize));
  } catch (error) {
    console.error("Error fetching baselines:", error);
    return NextResponse.json({ error: "Failed to fetch baselines" }, { status: 500 });
  }
}

// POST /api/baselines - Create a copy-based baseline snapshot.
async function _POST(request: NextRequest) {
  try {
    const body = await request.json();
    const schema = z.object({
      name: z.string().min(1),
      description: z.string().nullable().optional(),
      program_id: z.string().uuid().nullable().optional(),
      project_id: z.string().uuid().nullable().optional(),
      baseline_date: z.string(),
      activate_directly: z.boolean().optional(),
      selected_project_ids: z.array(z.string().uuid()).optional(),
    });

    const data = schema.parse(body);

    const newBaseline = await prisma.baseline.create({
      data: {
        name: data.name,
        description: data.description,
        programId: data.program_id,
        projectId: data.project_id,
        baselineDate: new Date(data.baseline_date),
        isActive: true,
      },
    });

    const filters: Record<string, unknown> = { baselineId: null };
    if (data.program_id) filters.programId = data.program_id;
    if (data.selected_project_ids && data.selected_project_ids.length > 0) {
      filters.projectId = { in: data.selected_project_ids };
    }

    const [resourcePlansToCopy, costPlansToCopy, budgetsToCopy] = await Promise.all([
      prisma.resourcePlan.findMany({ where: filters }),
      prisma.costPlan.findMany({ where: filters }),
      prisma.budget.findMany({ where: filters }),
    ]);

    const createResourcePlans = resourcePlansToCopy.map((r) => ({
      programId: r.programId,
      projectId: r.projectId,
      teamId: r.teamId,
      roleId: r.roleId,
      costRateId: r.costRateId,
      utilizationPercentage: r.utilizationPercentage,
      planningLevel: r.planningLevel,
      fteType: r.fteType,
      mitarbeiterId: r.mitarbeiterId,
      costCenter: r.costCenter,
      planningDate: r.planningDate,
      sprintId: r.sprintId,
      piId: r.piId,
      calculatedCosts: r.calculatedCosts,
      isActive: r.isActive,
      baselineId: newBaseline.id,
    }));

    const createCostPlans = costPlansToCopy.map((c) => ({
      programId: c.programId,
      projectId: c.projectId,
      name: c.name,
      description: c.description,
      amount: c.amount,
      year: c.year,
      month: c.month,
      supplier: c.supplier,
      subject: c.subject,
      status: c.status,
      isActive: c.isActive,
      baselineId: newBaseline.id,
    }));

    const createBudgets = budgetsToCopy.map((b) => ({
      programId: b.programId,
      name: b.name,
      description: b.description,
      amount: b.amount,
      fiscalYear: b.fiscalYear,
      year: b.year,
      isActive: b.isActive,
      baselineId: newBaseline.id,
    }));

    await Promise.all([
      createResourcePlans.length > 0
        ? prisma.resourcePlan.createMany({ data: createResourcePlans })
        : Promise.resolve(),
      createCostPlans.length > 0
        ? prisma.costPlan.createMany({ data: createCostPlans })
        : Promise.resolve(),
      createBudgets.length > 0
        ? prisma.budget.createMany({ data: createBudgets })
        : Promise.resolve(),
    ]);

    if (
      data.activate_directly &&
      data.selected_project_ids &&
      data.selected_project_ids.length > 0
    ) {
      await prisma.project.updateMany({
        where: { id: { in: data.selected_project_ids } },
        data: { activeBaselineId: newBaseline.id },
      });
    }

    return NextResponse.json(serialize(newBaseline as BaselineRecord), { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid request data", details: error.issues },
        { status: 400 }
      );
    }
    console.error("Error creating baseline:", error);
    return NextResponse.json({ error: "Failed to create baseline" }, { status: 500 });
  }
}

// DELETE /api/baselines - Delete a baseline and its copied plans.
async function _DELETE(request: NextRequest) {
  try {
    const id = request.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Baseline ID is required" }, { status: 400 });
    }

    const baseline = await prisma.baseline.findUnique({ where: { id } });
    if (!baseline) {
      return NextResponse.json({ error: "Baseline not found" }, { status: 404 });
    }

    await prisma.$transaction(async (tx) => {
      await tx.resourcePlan.deleteMany({ where: { baselineId: id } });
      await tx.costPlan.deleteMany({ where: { baselineId: id } });
      await tx.budget.deleteMany({ where: { baselineId: id } });
      await tx.project.updateMany({
        where: { activeBaselineId: id },
        data: { activeBaselineId: null },
      });
      await tx.baseline.delete({ where: { id } });
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting baseline:", error);
    return NextResponse.json({ error: "Failed to delete baseline" }, { status: 500 });
  }
}

export const GET = withApiGuard(_GET);
export const POST = withApiGuard(_POST);
export const DELETE = withApiGuard(_DELETE);
