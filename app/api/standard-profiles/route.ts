import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { StandardCostProfileDTO, StandardCostProfileDTOSchema } from "@/lib/types";

// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(request: NextRequest) {
  try {
    const profiles = await prisma.standardCostProfile.findMany({
      orderBy: {
        name: "asc",
      },
    });

    // Convert camelCase to snake_case for frontend compatibility
    const profilesDTO: StandardCostProfileDTO[] = profiles.map((p) => ({
      id: p.id,
      internal_id: p.internalId,
      external_id: p.externalId,
      name: p.name,
      category: p.category,
      default_fte_type: p.defaultFteType,
      yearly_rates: p.yearlyRates as Record<string, number> | undefined,
      is_active: p.isActive,
      created_date: p.createdDate.toISOString(),
      updated_date: p.updatedDate.toISOString(),
    }));

    return NextResponse.json(profilesDTO);
  } catch (error: any) {
    console.error("Error fetching standard profiles:", error);
    return NextResponse.json(
      { error: "Fehler beim Laden der Standardprofile", details: error.message },
      { status: 500 }
    );
  }
}


async function _POST(request: NextRequest) {
  try {
    const body = await request.json();
    const validatedData = StandardCostProfileDTOSchema.parse(body);

    const profile = await prisma.standardCostProfile.create({
      data: {
        internalId: validatedData.internal_id,
        externalId: validatedData.external_id,
        name: validatedData.name,
        category: validatedData.category,
        defaultFteType: validatedData.default_fte_type || "extern",
        yearlyRates: validatedData.yearly_rates || {},
        isActive: validatedData.is_active ?? true,
      },
    });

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
    console.error("Error creating standard profile:", error);
    return NextResponse.json(
      { error: "Fehler beim Erstellen des Standardprofils", details: error.message },
      { status: 500 }
    );
  }
}


export const GET = withApiGuard(_GET);
export const POST = withApiGuard(_POST);
