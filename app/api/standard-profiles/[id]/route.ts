import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { StandardCostProfileDTO, StandardCostProfileDTOSchema } from "@/lib/types";
import { recalcResourcePlansForStandardProfile } from "@/lib/recalculate-resource-plan-costs";

// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const profile = await prisma.standardCostProfile.findUnique({
      where: { id: params.id },
    });

    if (!profile) {
      return NextResponse.json(
        { error: "Standardprofil nicht gefunden" },
        { status: 404 }
      );
    }

    // Convert camelCase to snake_case for frontend compatibility
    const profileDTO: StandardCostProfileDTO = {
      id: profile.id,
      internal_id: profile.internalId,
      external_id: profile.externalId,
      name: profile.name,
      category: profile.category,
      default_fte_type: profile.defaultFteType,
      yearly_rates: profile.yearlyRates as Record<string, number> | undefined,
      is_active: profile.isActive,
      created_date: profile.createdDate.toISOString(),
      updated_date: profile.updatedDate.toISOString(),
    };

    return NextResponse.json(profileDTO);
  } catch (error: any) {
    console.error("Error fetching standard profile:", error);
    return NextResponse.json(
      { error: "Fehler beim Laden des Standardprofils", details: error.message },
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
    const validatedData = StandardCostProfileDTOSchema.partial().parse(body);

    const profile = await prisma.standardCostProfile.update({
      where: { id: params.id },
      data: {
        ...(validatedData.internal_id !== undefined && { internalId: validatedData.internal_id }),
        ...(validatedData.external_id !== undefined && { externalId: validatedData.external_id }),
        ...(validatedData.name !== undefined && { name: validatedData.name }),
        ...(validatedData.category !== undefined && { category: validatedData.category }),
        ...(validatedData.default_fte_type !== undefined && { defaultFteType: validatedData.default_fte_type }),
        ...(validatedData.yearly_rates !== undefined && { yearlyRates: validatedData.yearly_rates }),
        ...(validatedData.is_active !== undefined && { isActive: validatedData.is_active }),
      },
    });

    // If the Verrechnungspreis (yearly_rates) changed, propagate the new
    // hourly rate into every (non-baselined) resource plan that uses this
    // Einsatzprofil on a customer project, so that Personalplanung shows
    // up-to-date costs.
    if (validatedData.yearly_rates !== undefined) {
      try {
        const updatedCount = await recalcResourcePlansForStandardProfile(
          profile.id,
          profile.yearlyRates as Record<string, number> | null
        );
        if (updatedCount > 0) {
          console.log(
            `[standard-profiles PATCH] Recalculated ${updatedCount} resource plan(s) for profile ${profile.id}`
          );
        }
      } catch (recalcError: any) {
        // Do not fail the PATCH if propagation fails – the master record
        // is already saved. Log and continue.
        console.error(
          "[standard-profiles PATCH] Failed to propagate yearly_rates to resource plans:",
          recalcError
        );
      }
    }

    // Convert camelCase to snake_case for frontend compatibility
    const profileDTO: StandardCostProfileDTO = {
      id: profile.id,
      internal_id: profile.internalId,
      external_id: profile.externalId,
      name: profile.name,
      category: profile.category,
      default_fte_type: profile.defaultFteType,
      yearly_rates: profile.yearlyRates as Record<string, number> | undefined,
      is_active: profile.isActive,
      created_date: profile.createdDate.toISOString(),
      updated_date: profile.updatedDate.toISOString(),
    };

    return NextResponse.json(profileDTO);
  } catch (error: any) {
    console.error("Error updating standard profile:", error);
    return NextResponse.json(
      { error: "Fehler beim Aktualisieren des Standardprofils", details: error.message },
      { status: 500 }
    );
  }
}


async function _DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    await prisma.standardCostProfile.delete({
      where: { id: params.id },
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Error deleting standard profile:", error);
    return NextResponse.json(
      { error: "Fehler beim Löschen des Standardprofils", details: error.message },
      { status: 500 }
    );
  }
}


export const DELETE = withApiGuard(_DELETE);
export const GET = withApiGuard(_GET);
export const PATCH = withApiGuard(_PATCH);
