import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CostRateDTO } from "@/lib/types";

// GET /api/cost-rates - List all cost rates (optionally filtered by program_id)
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const programId = searchParams.get("program_id");

    const costRates = await prisma.costRate.findMany({
      where: programId ? { programId } : undefined,
      orderBy: {
        name: "asc",
      },
    });

    const costRatesDTO = costRates.map((costRate) => ({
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
    }));

    return NextResponse.json(costRatesDTO);
  } catch (error) {
    console.error("Error fetching cost rates:", error);
    return NextResponse.json(
      { error: "Failed to fetch cost rates" },
      { status: 500 }
    );
  }
}

// POST /api/cost-rates - Create a new cost rate

async function _POST(request: NextRequest) {
  try {
    const body: CostRateDTO = await request.json();

    // Validate required fields
    if (!body.name || !body.program_id || !body.standard_cost_profile_id || !body.billing_rate || !body.valid_from) {
      return NextResponse.json(
        { error: "Missing required fields: name, program_id, standard_cost_profile_id, billing_rate, valid_from" },
        { status: 400 }
      );
    }

    const costRate = await prisma.costRate.create({
      data: {
        name: body.name,
        programId: body.program_id,
        standardCostProfileId: body.standard_cost_profile_id,
        userId: body.user_id || null,
        rateType: body.rate_type || "standard",
        billingRate: body.billing_rate,
        validFrom: new Date(body.valid_from),
        validTo: body.valid_to ? new Date(body.valid_to) : null,
        isEpmz: body.is_epmz || false,
        isActive: body.is_active !== undefined ? body.is_active : true,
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

    return NextResponse.json(costRateDTO, { status: 201 });
  } catch (error) {
    console.error("Error creating cost rate:", error);
    return NextResponse.json(
      { error: "Failed to create cost rate" },
      { status: 500 }
    );
  }
}


export const GET = withApiGuard(_GET);
export const POST = withApiGuard(_POST);
