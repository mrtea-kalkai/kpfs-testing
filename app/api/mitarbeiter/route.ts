import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { MitarbeiterDTO, MitarbeiterDTOSchema } from "@/lib/types";
import { FteType } from "@/app/generated/prisma/enums";

// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

// Helper function to derive Anstellung from Personalnummer
function deriveAnstellungFromPersonalnummer(personalNumber: string): FteType | null {
  if (!personalNumber) return null;
  const firstChar = personalNumber.charAt(0);
  if (firstChar === '8') return 'intern';
  if (firstChar === '6') return 'extern';
  return null;
}

async function _GET(request: NextRequest) {
  try {
    const isActiveParam = request.nextUrl.searchParams.get("is_active");
    const where =
      isActiveParam === "true"
        ? { isActive: true }
        : isActiveParam === "false"
          ? { isActive: false }
          : undefined;

    const mitarbeiter = await prisma.mitarbeiter.findMany({
      where,
      orderBy: {
        lastName: "asc",
      },
    });

    // Convert camelCase to snake_case for frontend compatibility
    const mitarbeiterDTO: MitarbeiterDTO[] = mitarbeiter.map((m) => ({
      id: m.id,
      personal_number: m.personalNumber,
      last_name: m.lastName,
      first_name: m.firstName,
      email: m.email,
      anstellung: m.anstellung,
      supplier: m.supplier,
      departement: m.departement,
      verwaltungseinheit: m.verwaltungseinheit,
      cost_centers: m.costCenters as Record<string, string>,
      is_active: m.isActive,
      created_date: m.createdDate.toISOString(),
      updated_date: m.updatedDate.toISOString(),
    }));

    return NextResponse.json(mitarbeiterDTO);
  } catch (error: unknown) {
    console.error("Error fetching mitarbeiter:", error);
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: "Fehler beim Laden der Mitarbeiter", details: errorMessage },
      { status: 500 }
    );
  }
}


async function _POST(request: NextRequest) {
  try {
    const body = await request.json();
    const validatedData = MitarbeiterDTOSchema.parse(body);

    // Derive Anstellung from Personalnummer
    const derivedAnstellung = deriveAnstellungFromPersonalnummer(validatedData.personal_number);

    const mitarbeiter = await prisma.mitarbeiter.create({
      data: {
        personalNumber: validatedData.personal_number,
        lastName: validatedData.last_name,
        firstName: validatedData.first_name,
        email: validatedData.email ? validatedData.email.toLowerCase() : validatedData.email,
        anstellung: derivedAnstellung,
        supplier: validatedData.supplier,
        departement: validatedData.departement || "EFD",
        verwaltungseinheit: validatedData.verwaltungseinheit || "BIT",
        costCenters: validatedData.cost_centers || {},
        isActive: validatedData.is_active ?? true,
      },
    });

    // Convert camelCase to snake_case for frontend compatibility
    const mitarbeiterDTO: MitarbeiterDTO = {
      id: mitarbeiter.id,
      personal_number: mitarbeiter.personalNumber,
      last_name: mitarbeiter.lastName,
      first_name: mitarbeiter.firstName,
      email: mitarbeiter.email,
      anstellung: mitarbeiter.anstellung,
      supplier: mitarbeiter.supplier,
      departement: mitarbeiter.departement,
      verwaltungseinheit: mitarbeiter.verwaltungseinheit,
      cost_centers: mitarbeiter.costCenters as Record<string, string>,
      is_active: mitarbeiter.isActive,
      created_date: mitarbeiter.createdDate.toISOString(),
      updated_date: mitarbeiter.updatedDate.toISOString(),
    };

    return NextResponse.json(mitarbeiterDTO, { status: 201 });
  } catch (error: unknown) {
    console.error("Error creating mitarbeiter:", error);
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: "Fehler beim Erstellen des Mitarbeiters", details: errorMessage },
      { status: 400 }
    );
  }
}


export const GET = withApiGuard(_GET);
export const POST = withApiGuard(_POST);
