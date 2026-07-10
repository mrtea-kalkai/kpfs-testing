import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CostRateDTO } from "@/lib/types";

// GET /api/cost-rates/[id] - Get a single cost rate
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const costRate = await prisma.costRate.findUnique({
      where: { id: params.id },
    });

    if (!costRate) {
      return NextResponse.json({ error: "Cost rate not found" }, { status: 404 });
    }

    const costRateDTO = {
      id: costRate.id,
      name: costRate.name,
      program_id: costRate.programId,
      standard_cost_profile_id: costRate.standardCostProfileId,
      user_id: costRate.userId,
      rate_type: costRate.rateType as "standard" | "epmz",
      billing_rate: costRate.billingRate.toNumber(),
      valid_from: costRate.validFrom.toISOString(),
      valid_to: costRate.validTo?.toISOString(),
      is_epmz: costRate.isEpmz,
      is_active: costRate.isActive,
      created_date: costRate.createdDate.toISOString(),
      updated_date: costRate.updatedDate.toISOString(),
    };

    return NextResponse.json(costRateDTO);
  } catch (error) {
    console.error("Error fetching cost rate:", error);
    return NextResponse.json(
      { error: "Failed to fetch cost rate" },
      { status: 500 }
    );
  }
}

// PATCH /api/cost-rates/[id] - Update a cost rate

async function _PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const body: Partial<CostRateDTO> = await request.json();

    const costRate = await prisma.costRate.update({
      where: { id: params.id },
      data: {
        ...(body.name !== undefined && { name: body.name }),
        ...(body.user_id !== undefined && { userId: body.user_id }),
        ...(body.rate_type !== undefined && { rateType: body.rate_type }),
        ...(body.billing_rate !== undefined && { billingRate: body.billing_rate }),
        ...(body.valid_from !== undefined && {
          validFrom: new Date(body.valid_from),
        }),
        ...(body.valid_to !== undefined && {
          validTo: body.valid_to ? new Date(body.valid_to) : null,
        }),
        ...(body.is_epmz !== undefined && { isEpmz: body.is_epmz }),
        ...(body.is_active !== undefined && { isActive: body.is_active }),
      },
    });

    const costRateDTO = {
      id: costRate.id,
      name: costRate.name,
      program_id: costRate.programId,
      standard_cost_profile_id: costRate.standardCostProfileId,
      user_id: costRate.userId,
      rate_type: costRate.rateType as "standard" | "epmz",
      billing_rate: costRate.billingRate.toNumber(),
      valid_from: costRate.validFrom.toISOString(),
      valid_to: costRate.validTo?.toISOString(),
      is_epmz: costRate.isEpmz,
      is_active: costRate.isActive,
      created_date: costRate.createdDate.toISOString(),
      updated_date: costRate.updatedDate.toISOString(),
    };

    return NextResponse.json(costRateDTO);
  } catch (error) {
    console.error("Error updating cost rate:", error);
    return NextResponse.json(
      { error: "Failed to update cost rate" },
      { status: 500 }
    );
  }
}

// DELETE /api/cost-rates/[id] - Delete a cost rate

async function _DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    await prisma.costRate.delete({
      where: { id: params.id },
    });

    return NextResponse.json({ message: "Cost rate deleted successfully" });
  } catch (error) {
    console.error("Error deleting cost rate:", error);
    return NextResponse.json(
      { error: "Failed to delete cost rate" },
      { status: 500 }
    );
  }
}


export const DELETE = withApiGuard(_DELETE);
export const GET = withApiGuard(_GET);
export const PATCH = withApiGuard(_PATCH);
