import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { BudgetDTO } from "@/lib/types";
import { Decimal } from "@prisma/client/runtime/library";

// Increase the max duration for this endpoint to handle large datasets
export const maxDuration = 60; // 60 seconds timeout

// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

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

interface BulkSaveRequest {
  program_id: string;
  budgets: BudgetDTO[];
}

// POST /api/budgets/bulk-save - Delete all existing budgets for a program and create new ones in a single transaction
async function _POST(request: NextRequest) {
  try {
    const body: BulkSaveRequest = await request.json();
    const { program_id, budgets } = body;

    if (!program_id) {
      return NextResponse.json(
        { error: "Missing required field: program_id" },
        { status: 400 }
      );
    }

    if (!Array.isArray(budgets)) {
      return NextResponse.json(
        { error: "budgets must be an array" },
        { status: 400 }
      );
    }

    // Validate all budgets have names
    for (const budget of budgets) {
      if (!budget.name) {
        return NextResponse.json(
          { error: "All budgets must have a name" },
          { status: 400 }
        );
      }
    }

    // Perform everything in a single transaction with extended timeout
    const result = await prisma.$transaction(
      async (tx) => {
        // 1. Delete all existing budgets for this program
        await tx.budget.deleteMany({
          where: { programId: program_id },
        });

        // 2. Create all new budgets
        if (budgets.length > 0) {
          await tx.budget.createMany({
            data: budgets.map((budget) => ({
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
            })),
          });
        }

        // 3. Get all created budgets to return and for updating totals
        const createdBudgets = await tx.budget.findMany({
          where: { programId: program_id },
        });

        return createdBudgets;
      },
      {
        maxWait: 30000, // 30 seconds max wait for transaction
        timeout: 60000, // 60 seconds timeout for transaction
      }
    );

    // Update program and project budgets outside the transaction
    const projectIds = new Set(result.map(b => b.projectId).filter(Boolean) as string[]);
    
    await Promise.all([
      updateProgramBudget(program_id),
      ...Array.from(projectIds).map(id => updateProjectBudget(id)),
    ]);

    // Convert to DTOs
    const createdBudgetsDTO: BudgetDTO[] = result.map((budget) => ({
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

    return NextResponse.json(
      { 
        success: true, 
        count: createdBudgetsDTO.length,
        budgets: createdBudgetsDTO 
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error in bulk save budgets:", error);
    return NextResponse.json(
      { error: "Failed to save budgets", details: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}


export const POST = withApiGuard(_POST);
