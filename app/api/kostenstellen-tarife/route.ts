import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// GET /api/kostenstellen-tarife - List all kostenstellen tarife
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const programId = searchParams.get("program_id"); // Not used for filtering, but included for consistency

    const kostenstellenTarife = await prisma.kostenstellenTarif.findMany({
      where: {
        isActive: true
      },
      orderBy: {
        costCenterId: "asc"
      }
    });

    const kostenstellenTarifeDTO = kostenstellenTarife.map((kt) => ({
      id: kt.id,
      cost_center_id: kt.costCenterId,
      name: kt.name,
      main_department: kt.mainDepartment,
      yearly_rates: kt.yearlyRates,
      fte_type: kt.fteType,
      is_active: kt.isActive,
      created_date: kt.createdDate.toISOString(),
      updated_date: kt.updatedDate.toISOString(),
    }));

    return NextResponse.json(kostenstellenTarifeDTO);
  } catch (error) {
    console.error("Error fetching kostenstellen tarife:", error);
    return NextResponse.json(
      { error: "Failed to fetch kostenstellen tarife" },
      { status: 500 }
    );
  }
}


export const GET = withApiGuard(_GET);
