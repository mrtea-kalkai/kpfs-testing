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

// GET /api/budgets - List all budgets (with optional filtering)
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const programId = searchParams.get("program_id");
    const projectId = searchParams.get("project_id");

    const budgets = await prisma.budget.findMany({
      where: {
        ...(programId && { programId }),
        ...(projectId && { projectId }),
      },
      orderBy: [
        { year: "asc" },
        { name: "asc" },
      ],
    });

    const budgetsDTO: BudgetDTO[] = budgets.map((budget) => ({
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
    }));

    return NextResponse.json(budgetsDTO);
  } catch (error) {
    console.error("Error fetching budgets:", error);
    return NextResponse.json(
      { error: "Failed to fetch budgets" },
      { status: 500 }
    );
  }
}

// POST /api/budgets - Create budget (single or bulk)

async function _POST(request: NextRequest) {
  try {
    const body = await request.json();

    // Check if it's a bulk create (array) or single create (object)
    const isBulk = Array.isArray(body);
    const budgets: BudgetDTO[] = isBulk ? body : [body];

    // Validate required fields
    for (const budget of budgets) {
      if (!budget.name) {
        return NextResponse.json(
          { error: "Missing required field: name" },
          { status: 400 }
        );
      }
    }

    // Create all budgets
    const createdBudgets = await prisma.$transaction(
      budgets.map((budget) =>
        prisma.budget.create({
          data: {
            programId: budget.program_id || null,
            projectId: budget.project_id || null,
            name: budget.name,
            description: budget.description || null,
            amount: budget.amount,
            approvedAmount: budget.approved_amount,
            serviceType: budget.service_type || null,
            periodType: budget.period_type || null,
            status: budget.status || "planned",
            fiscalYear: budget.fiscal_year,
            year: budget.year,
            baselineId: budget.baseline_id || null,
            isActive: budget.is_active !== undefined ? budget.is_active : true,
          },
        })
      )
    );

    // Update program/project budgets
    const programIds = new Set(createdBudgets.map(b => b.programId).filter(Boolean) as string[]);
    const projectIds = new Set(createdBudgets.map(b => b.projectId).filter(Boolean) as string[]);
    
    await Promise.all([
      ...Array.from(programIds).map(id => updateProgramBudget(id)),
      ...Array.from(projectIds).map(id => updateProjectBudget(id)),
    ]);

    const createdBudgetsDTO: BudgetDTO[] = createdBudgets.map((budget) => ({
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
    }));

    // Return array if bulk create, single object if single create
    return NextResponse.json(
      isBulk ? createdBudgetsDTO : createdBudgetsDTO[0],
      { status: 201 }
    );
  } catch (error) {
    console.error("Error creating budget(s):", error);
    return NextResponse.json(
      { error: "Failed to create budget(s)" },
      { status: 500 }
    );
  }
}


export const GET = withApiGuard(_GET);
export const POST = withApiGuard(_POST);
