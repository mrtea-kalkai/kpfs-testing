import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { BudgetDTO } from "@/lib/types";
import { Decimal } from "@prisma/client/runtime/library";

// Helper function to update program budget
// IMPORTANT: Mirror the "Budget (Total)" column on /konfiguration/budgets
// (Programm-Budget card). That value is the sum of the program-level
// Eigenleistung + Fremdleistung "Budget (Total)" rows, i.e. only the
// program-level budgets (projectId === null) with periodType === "total".
// Yearly breakdown rows must NOT be summed in here, otherwise the stored
// Program.totalBudget would double-count.
async function updateProgramBudget(programId: string) {
  const budgets = await prisma.budget.findMany({
    where: {
      programId,
      projectId: null,
      periodType: "total",
    },
  });
  
  const total = budgets.reduce((sum, b) => {
    const amount = b.amount ? new Decimal(b.amount) : new Decimal(0);
    return sum.add(amount);
  }, new Decimal(0));
  
  await prisma.program.update({
    where: { id: programId },
    data: { totalBudget: total },
  });
}

// Helper function to update project budget
// IMPORTANT: Only aggregate the "total" budget rows (Eigenleistung + Fremdleistung
// "Budget (Total)" values from the Projekt-Budget tab). Yearly breakdown rows
// must NOT be summed in here, otherwise the stored Project.budget would double-count.
async function updateProjectBudget(projectId: string) {
  const budgets = await prisma.budget.findMany({
    where: {
      projectId,
      periodType: "total",
    },
  });

  const total = budgets.reduce((sum, b) => {
    const amount = b.amount ? new Decimal(b.amount) : new Decimal(0);
    return sum.add(amount);
  }, new Decimal(0));

  await prisma.project.update({
    where: { id: projectId },
    data: { budget: total },
  });
}

// GET /api/budgets/[id] - Get a single budget
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const budget = await prisma.budget.findUnique({
      where: { id: params.id },
    });

    if (!budget) {
      return NextResponse.json({ error: "Budget not found" }, { status: 404 });
    }

    const budgetDTO: BudgetDTO = {
      id: budget.id,
      program_id: budget.programId,
      project_id: budget.projectId,
      name: budget.name,
      description: budget.description,
      amount: budget.amount?.toNumber(),
      approved_amount: budget.approvedAmount?.toNumber(),
      service_type: budget.serviceType as BudgetDTO["service_type"],
      period_type: budget.periodType as BudgetDTO["period_type"],
      status: budget.status as BudgetDTO["status"],
      fiscal_year: budget.fiscalYear,
      year: budget.year,
      baseline_id: budget.baselineId,
      is_active: budget.isActive,
      created_date: budget.createdDate.toISOString(),
      updated_date: budget.updatedDate.toISOString(),
    };

    return NextResponse.json(budgetDTO);
  } catch (error) {
    console.error("Error fetching budget:", error);
    return NextResponse.json(
      { error: "Failed to fetch budget" },
      { status: 500 }
    );
  }
}

// PATCH /api/budgets/[id] - Update a budget

async function _PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const body: Partial<BudgetDTO> = await request.json();

    // Get old budget to check if program/project changed
    const oldBudget = await prisma.budget.findUnique({
      where: { id: params.id },
    });

    if (!oldBudget) {
      return NextResponse.json({ error: "Budget not found" }, { status: 404 });
    }

    const budget = await prisma.budget.update({
      where: { id: params.id },
      data: {
        ...(body.program_id !== undefined && { programId: body.program_id }),
        ...(body.project_id !== undefined && { projectId: body.project_id }),
        ...(body.name !== undefined && { name: body.name }),
        ...(body.description !== undefined && { description: body.description }),
        ...(body.amount !== undefined && { amount: body.amount }),
        ...(body.approved_amount !== undefined && { approvedAmount: body.approved_amount }),
        ...(body.service_type !== undefined && { serviceType: body.service_type }),
        ...(body.period_type !== undefined && { periodType: body.period_type }),
        ...(body.status !== undefined && { status: body.status }),
        ...(body.fiscal_year !== undefined && { fiscalYear: body.fiscal_year }),
        ...(body.year !== undefined && { year: body.year }),
        ...(body.baseline_id !== undefined && { baselineId: body.baseline_id }),
        ...(body.is_active !== undefined && { isActive: body.is_active }),
      },
    });

    // Update budgets for affected programs/projects
    const programIds = new Set<string>();
    const projectIds = new Set<string>();

    // Add old program/project (if existed)
    if (oldBudget.programId) programIds.add(oldBudget.programId);
    if (oldBudget.projectId) projectIds.add(oldBudget.projectId);

    // Add new program/project (if exists)
    if (budget.programId) programIds.add(budget.programId);
    if (budget.projectId) projectIds.add(budget.projectId);

    await Promise.all([
      ...Array.from(programIds).map(id => updateProgramBudget(id)),
      ...Array.from(projectIds).map(id => updateProjectBudget(id)),
    ]);

    const budgetDTO: BudgetDTO = {
      id: budget.id,
      program_id: budget.programId,
      project_id: budget.projectId,
      name: budget.name,
      description: budget.description,
      amount: budget.amount?.toNumber(),
      approved_amount: budget.approvedAmount?.toNumber(),
      service_type: budget.serviceType as BudgetDTO["service_type"],
      period_type: budget.periodType as BudgetDTO["period_type"],
      status: budget.status as BudgetDTO["status"],
      fiscal_year: budget.fiscalYear,
      year: budget.year,
      baseline_id: budget.baselineId,
      is_active: budget.isActive,
      created_date: budget.createdDate.toISOString(),
      updated_date: budget.updatedDate.toISOString(),
    };

    return NextResponse.json(budgetDTO);
  } catch (error) {
    console.error("Error updating budget:", error);
    return NextResponse.json(
      { error: "Failed to update budget" },
      { status: 500 }
    );
  }
}

// DELETE /api/budgets/[id] - Delete a budget

async function _DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    // Get budget before deleting to update related program/project
    const budget = await prisma.budget.findUnique({
      where: { id: params.id },
    });

    if (!budget) {
      return NextResponse.json({ error: "Budget not found" }, { status: 404 });
    }

    const programId = budget.programId;
    const projectId = budget.projectId;

    await prisma.budget.delete({
      where: { id: params.id },
    });

    // Update budgets for affected programs/projects
    if (programId) await updateProgramBudget(programId);
    if (projectId) await updateProjectBudget(projectId);

    return NextResponse.json({ message: "Budget deleted successfully" });
  } catch (error) {
    console.error("Error deleting budget:", error);
    return NextResponse.json(
      { error: "Failed to delete budget" },
      { status: 500 }
    );
  }
}


export const DELETE = withApiGuard(_DELETE);
export const GET = withApiGuard(_GET);
export const PATCH = withApiGuard(_PATCH);
