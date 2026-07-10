import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CostPlanDTO } from "@/lib/types";

// GET /api/cost-plans/[id] - Get a single cost plan
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const plan = await prisma.costPlan.findUnique({
      where: { id: params.id },
    });

    if (!plan) {
      return NextResponse.json({ error: "Cost plan not found" }, { status: 404 });
    }

    const costPlanDTO: CostPlanDTO = {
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
    };

    return NextResponse.json(costPlanDTO);
  } catch (error) {
    console.error("Error fetching cost plan:", error);
    return NextResponse.json(
      { error: "Failed to fetch cost plan" },
      { status: 500 }
    );
  }
}

// PATCH /api/cost-plans/[id] - Update a cost plan

async function _PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const body: Partial<CostPlanDTO> = await request.json();

    const plan = await prisma.costPlan.update({
      where: { id: params.id },
      data: {
        ...(body.program_id !== undefined && { programId: body.program_id }),
        ...(body.project_id !== undefined && { projectId: body.project_id }),
        ...(body.epic_id !== undefined && { epicId: body.epic_id }),
        ...(body.name !== undefined && { name: body.name }),
        ...(body.description !== undefined && { description: body.description }),
        ...(body.cost_category !== undefined && { costCategory: body.cost_category }),
        ...(body.supplier !== undefined && { supplier: body.supplier }),
        ...(body.subject !== undefined && { subject: body.subject }),
        ...(body.comment !== undefined && { comment: body.comment }),
        ...(body.contract_value !== undefined && { contractValue: body.contract_value }),
        ...(body.amount !== undefined && { amount: body.amount }),
        ...(body.period_type !== undefined && { periodType: body.period_type }),
        ...(body.month !== undefined && { month: body.month }),
        ...(body.year !== undefined && { year: body.year }),
        ...(body.status !== undefined && { status: body.status }),
        ...(body.is_investment_cost !== undefined && { isInvestmentCost: body.is_investment_cost }),
        ...(body.baseline_id !== undefined && { baselineId: body.baseline_id }),
        ...(body.is_active !== undefined && { isActive: body.is_active }),
      },
    });

    const costPlanDTO: CostPlanDTO = {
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
    };

    return NextResponse.json(costPlanDTO);
  } catch (error) {
    console.error("Error updating cost plan:", error);
    return NextResponse.json(
      { error: "Failed to update cost plan" },
      { status: 500 }
    );
  }
}

// DELETE /api/cost-plans/[id] - Delete a cost plan

async function _DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    // First check if cost plan exists
    const costPlan = await prisma.costPlan.findUnique({
      where: { id: params.id },
    });

    if (!costPlan) {
      return NextResponse.json(
        { error: "Cost plan not found" },
        { status: 404 }
      );
    }

    // Delete the cost plan
    await prisma.costPlan.delete({
      where: { id: params.id },
    });

    return NextResponse.json({
      success: true,
      message: "Cost plan deleted successfully",
    });
  } catch (error) {
    console.error("Error deleting cost plan:", error);

    // Provide more detailed error information
    if (error instanceof Error) {
      return NextResponse.json(
        {
          error: "Failed to delete cost plan",
          details: error.message,
        },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { error: "Failed to delete cost plan" },
      { status: 500 }
    );
  }
}


export const DELETE = withApiGuard(_DELETE);
export const GET = withApiGuard(_GET);
export const PATCH = withApiGuard(_PATCH);
