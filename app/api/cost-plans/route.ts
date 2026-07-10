import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CostPlanDTO } from "@/lib/types";
import { CostPlanStatus } from "@/app/generated/prisma/enums";

// GET /api/cost-plans - List all cost plans (with optional filtering)
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const programId = searchParams.get("program_id");
    const projectId = searchParams.get("project_id");
    const year = searchParams.get("year");
    const status = searchParams.get("status") as CostPlanStatus | null;

    // Build year filter: can be a single year or comma-separated list of years
    let yearFilter: { year?: number | { in: number[] } } = {};
    if (year) {
      if (year.includes(',')) {
        // Multiple years: parse as array
        const years = year.split(',').map(y => parseInt(y.trim())).filter(y => !isNaN(y));
        if (years.length > 0) {
          yearFilter = { year: { in: years } };
        }
      } else {
        // Single year
        const singleYear = parseInt(year);
        if (!isNaN(singleYear)) {
          yearFilter = { year: singleYear };
        }
      }
    }

    const costPlans = await prisma.costPlan.findMany({
      where: {
        ...(programId && { programId }),
        ...(projectId && { projectId }),
        ...yearFilter,
        ...(status && { status }),
      },
      orderBy: [
        { year: "desc" },
        { month: "asc" },
      ],
    });

    const costPlansDTO: CostPlanDTO[] = costPlans.map((plan) => ({
      id: plan.id,
      program_id: plan.programId,
      project_id: plan.projectId,
      epic_id: plan.epicId,
      name: plan.name,
      description: plan.description,
      cost_category: plan.costCategory,
      supplier: plan.supplier,
      subject: plan.subject,
      comment: plan.comment,
      contract_value: plan.contractValue?.toNumber(),
      amount: plan.amount?.toNumber(),
      period_type: plan.periodType as CostPlanDTO["period_type"],
      month: plan.month,
      year: plan.year,
      status: plan.status as CostPlanDTO["status"],
      is_investment_cost: plan.isInvestmentCost,
      baseline_id: plan.baselineId,
      is_active: plan.isActive,
      created_date: plan.createdDate.toISOString(),
      updated_date: plan.updatedDate.toISOString(),
    }));

    return NextResponse.json(costPlansDTO);
  } catch (error) {
    console.error("Error fetching cost plans:", error);
    return NextResponse.json(
      { error: "Failed to fetch cost plans" },
      { status: 500 }
    );
  }
}

// POST /api/cost-plans - Create cost plan (single or bulk)

async function _POST(request: NextRequest) {
  try {
    const body = await request.json();

    // Check if it's a bulk create (array) or single create (object)
    // Also check for append_only mode (used by "Auf Jahr übertragen" feature)
    let costPlans: CostPlanDTO[];
    let appendOnly = false;
    
    if (Array.isArray(body)) {
      costPlans = body;
    } else if (body.plans && Array.isArray(body.plans)) {
      // Support for { plans: [...], append_only: true } format
      costPlans = body.plans;
      appendOnly = body.append_only === true;
    } else {
      costPlans = [body];
    }
    
    const isBulk = costPlans.length > 1 || (body.plans && Array.isArray(body.plans));

    // If bulk create and all plans have the same program_id and year,
    // delete all existing planned entries first (upsert behavior)
    // UNLESS append_only mode is enabled (for "Auf Jahr übertragen" feature)
    if (!appendOnly && isBulk && costPlans.length > 0) {
      const firstPlan = costPlans[0];
      const allSameProgram = costPlans.every(p => p.program_id === firstPlan.program_id);
      const allSameYear = costPlans.every(p => p.year === firstPlan.year);
      
      if (allSameProgram && allSameYear && firstPlan.program_id && firstPlan.year) {
        // Delete all existing entries (planned, accrued, invoiced) for this program/year before creating new ones
        await prisma.costPlan.deleteMany({
          where: {
            programId: firstPlan.program_id,
            year: firstPlan.year,
          },
        });
      }
    }

    // Create all cost plans
    const createdCostPlans = await prisma.$transaction(
      costPlans.map((plan) =>
        prisma.costPlan.create({
          data: {
            programId: plan.program_id || null,
            projectId: plan.project_id || null,
            epicId: plan.epic_id || null,
            name: plan.name || null,
            description: plan.description || null,
            costCategory: plan.cost_category || null,
            supplier: plan.supplier || null,
            subject: plan.subject || null,
            comment: plan.comment || null,
            contractValue: plan.contract_value,
            amount: plan.amount,
            periodType: plan.period_type || null,
            month: plan.month,
            year: plan.year,
            status: plan.status || "planned",
            isInvestmentCost: plan.is_investment_cost ?? false,
            baselineId: plan.baseline_id || null,
            isActive: plan.is_active !== undefined ? plan.is_active : true,
          },
        })
      )
    );

    const createdCostPlansDTO: CostPlanDTO[] = createdCostPlans.map((plan) => ({
      id: plan.id,
      program_id: plan.programId,
      project_id: plan.projectId,
      epic_id: plan.epicId,
      name: plan.name,
      description: plan.description,
      cost_category: plan.costCategory,
      supplier: plan.supplier,
      subject: plan.subject,
      comment: plan.comment,
      contract_value: plan.contractValue?.toNumber(),
      amount: plan.amount?.toNumber(),
      period_type: plan.periodType as CostPlanDTO["period_type"],
      month: plan.month,
      year: plan.year,
      status: plan.status as CostPlanDTO["status"],
      is_investment_cost: plan.isInvestmentCost,
      baseline_id: plan.baselineId,
      is_active: plan.isActive,
      created_date: plan.createdDate.toISOString(),
      updated_date: plan.updatedDate.toISOString(),
    }));

    // Return array if bulk create, single object if single create
    return NextResponse.json(
      isBulk ? createdCostPlansDTO : createdCostPlansDTO[0],
      { status: 201 }
    );
  } catch (error) {
    console.error("Error creating cost plan(s):", error);
    return NextResponse.json(
      { error: "Failed to create cost plan(s)" },
      { status: 500 }
    );
  }
}

// DELETE /api/cost-plans - Delete cost plans by criteria
async function _DELETE(request: NextRequest) {
  try {
    const body = await request.json();
    const {
      program_id,
      project_id,
      cost_category,
      epic_id,
      supplier,
      subject,
      status,
      year,
    } = body;

    // Build where clause
    const whereClause: Record<string, unknown> = {};
    
    if (program_id) whereClause.programId = program_id;
    if (project_id) whereClause.projectId = project_id;
    if (cost_category) whereClause.costCategory = cost_category;
    if (epic_id !== undefined) {
      whereClause.epicId = epic_id === null ? null : epic_id;
    }
    if (supplier !== undefined) {
      whereClause.supplier = supplier === null ? null : supplier;
    }
    if (subject !== undefined) {
      whereClause.subject = subject === null ? null : subject;
    }
    if (status) whereClause.status = status;
    if (year) whereClause.year = parseInt(year);

    // Delete matching records
    const result = await prisma.costPlan.deleteMany({
      where: whereClause,
    });

    return NextResponse.json({
      success: true,
      deleted_count: result.count,
    });
  } catch (error) {
    console.error("Error deleting cost plans:", error);
    return NextResponse.json(
      { error: "Failed to delete cost plans" },
      { status: 500 }
    );
  }
}


export const DELETE = withApiGuard(_DELETE);
export const GET = withApiGuard(_GET);
export const POST = withApiGuard(_POST);
