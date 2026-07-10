import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { KostenstellenTarifDTO, KostenstellenTarifDTOSchema } from "@/lib/types";

// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(request: NextRequest) {
  try {
    const kostenstellen = await prisma.kostenstellenTarif.findMany({
      orderBy: {
        costCenterId: "asc",
      },
    });

    // Convert camelCase to snake_case for frontend compatibility
    const kostenstellenDTO: KostenstellenTarifDTO[] = kostenstellen.map((k) => ({
      id: k.id,
      cost_center_id: k.costCenterId,
      name: k.name,
      main_department: k.mainDepartment,
      yearly_rates: k.yearlyRates as Record<string, number>,
      fte_type: k.fteType as "intern" | "extern" | null,
      is_active: k.isActive,
      created_date: k.createdDate.toISOString(),
      updated_date: k.updatedDate.toISOString(),
    }));

    return NextResponse.json(kostenstellenDTO);
  } catch (error: any) {
    console.error("Error fetching kostenstellen:", error);
    return NextResponse.json(
      { error: "Fehler beim Laden der Kostenstellen", details: error.message },
      { status: 500 }
    );
  }
}


async function _POST(request: NextRequest) {
  try {
    const body = await request.json();
    const validatedData = KostenstellenTarifDTOSchema.parse(body);

    const kostenstelle = await prisma.kostenstellenTarif.create({
      data: {
        costCenterId: validatedData.cost_center_id,
        name: validatedData.name,
        mainDepartment: validatedData.main_department,
        yearlyRates: validatedData.yearly_rates || {},
        fteType: validatedData.fte_type,
        isActive: validatedData.is_active ?? true,
      },
    });

    // Convert camelCase to snake_case for frontend compatibility
    const kostenstelleDTO: KostenstellenTarifDTO = {
      id: kostenstelle.id,
      cost_center_id: kostenstelle.costCenterId,
      name: kostenstelle.name,
      main_department: kostenstelle.mainDepartment,
      yearly_rates: kostenstelle.yearlyRates as Record<string, number>,
      fte_type: kostenstelle.fteType as "intern" | "extern" | null,
      is_active: kostenstelle.isActive,
      created_date: kostenstelle.createdDate.toISOString(),
      updated_date: kostenstelle.updatedDate.toISOString(),
    };

    return NextResponse.json(kostenstelleDTO, { status: 201 });
  } catch (error: any) {
    console.error("Error creating kostenstelle:", error);
    return NextResponse.json(
      { error: "Fehler beim Erstellen der Kostenstelle", details: error.message },
      { status: 400 }
    );
  }
}


export const GET = withApiGuard(_GET);
export const POST = withApiGuard(_POST);
