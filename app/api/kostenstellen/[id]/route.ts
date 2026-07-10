import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { KostenstellenTarifDTO, KostenstellenTarifDTOSchema } from "@/lib/types";
import { recalcResourcePlansForKostenstelle } from "@/lib/recalculate-resource-plan-costs";

// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const kostenstelle = await prisma.kostenstellenTarif.findUnique({
      where: { id: params.id },
    });

    if (!kostenstelle) {
      return NextResponse.json(
        { error: "Kostenstelle nicht gefunden" },
        { status: 404 }
      );
    }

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

    return NextResponse.json(kostenstelleDTO);
  } catch (error: any) {
    console.error("Error fetching kostenstelle:", error);
    return NextResponse.json(
      { error: "Fehler beim Laden der Kostenstelle", details: error.message },
      { status: 500 }
    );
  }
}


async function _PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const body = await request.json();
    const validatedData = KostenstellenTarifDTOSchema.partial().parse(body);

    const updateData: any = {};
    if (validatedData.cost_center_id !== undefined) updateData.costCenterId = validatedData.cost_center_id;
    if (validatedData.name !== undefined) updateData.name = validatedData.name;
    if (validatedData.main_department !== undefined) updateData.mainDepartment = validatedData.main_department;
    if (validatedData.yearly_rates !== undefined) updateData.yearlyRates = validatedData.yearly_rates;
    if (validatedData.fte_type !== undefined) updateData.fteType = validatedData.fte_type;
    if (validatedData.is_active !== undefined) updateData.isActive = validatedData.is_active;

    const kostenstelle = await prisma.kostenstellenTarif.update({
      where: { id: params.id },
      data: updateData,
    });

    // If the yearly tariffs changed, propagate the new hourly rate into
    // every (non-baselined) resource plan that uses this Kostenstelle on
    // an internal project, so that Personalplanung shows up-to-date costs.
    if (validatedData.yearly_rates !== undefined) {
      try {
        const updatedCount = await recalcResourcePlansForKostenstelle(
          kostenstelle.costCenterId,
          kostenstelle.yearlyRates as Record<string, number> | null
        );
        if (updatedCount > 0) {
          console.log(
            `[kostenstellen PATCH] Recalculated ${updatedCount} resource plan(s) for cost center ${kostenstelle.costCenterId}`
          );
        }
      } catch (recalcError: any) {
        // Do not fail the whole PATCH if propagation fails – the master
        // record is already saved. Log and continue.
        console.error(
          "[kostenstellen PATCH] Failed to propagate yearly_rates to resource plans:",
          recalcError
        );
      }
    }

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

    return NextResponse.json(kostenstelleDTO);
  } catch (error: any) {
    console.error("Error updating kostenstelle:", error);
    return NextResponse.json(
      { error: "Fehler beim Aktualisieren der Kostenstelle", details: error.message },
      { status: 400 }
    );
  }
}


async function _DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    // First check if kostenstelle exists
    const kostenstelle = await prisma.kostenstellenTarif.findUnique({
      where: { id: params.id },
    });

    if (!kostenstelle) {
      return NextResponse.json(
        { error: "Kostenstelle nicht gefunden" },
        { status: 404 }
      );
    }

    // Delete the kostenstelle
    await prisma.kostenstellenTarif.delete({
      where: { id: params.id },
    });

    return NextResponse.json({ 
      success: true,
      message: "Kostenstelle erfolgreich gelöscht" 
    });
  } catch (error: any) {
    console.error("Error deleting kostenstelle:", error);
    return NextResponse.json(
      { 
        error: "Fehler beim Löschen der Kostenstelle", 
        details: error.message 
      },
      { status: 500 }
    );
  }
}


export const DELETE = withApiGuard(_DELETE);
export const GET = withApiGuard(_GET);
export const PATCH = withApiGuard(_PATCH);
