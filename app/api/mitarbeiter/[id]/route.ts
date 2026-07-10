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

async function _GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const mitarbeiter = await prisma.mitarbeiter.findUnique({
      where: { id },
    });

    if (!mitarbeiter) {
      return NextResponse.json(
        { error: "Mitarbeiter nicht gefunden" },
        { status: 404 }
      );
    }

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

    return NextResponse.json(mitarbeiterDTO);
  } catch (error: unknown) {
    console.error("Error fetching mitarbeiter:", error);
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: "Fehler beim Laden des Mitarbeiters", details: errorMessage },
      { status: 500 }
    );
  }
}


async function _PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await request.json();
    const validatedData = MitarbeiterDTOSchema.partial().parse(body);

    const updateData: Record<string, unknown> = {};
    
    // If personal_number is being updated, also update anstellung
    if (validatedData.personal_number !== undefined) {
      updateData.personalNumber = validatedData.personal_number;
      updateData.anstellung = deriveAnstellungFromPersonalnummer(validatedData.personal_number);
    }
    
    if (validatedData.last_name !== undefined) updateData.lastName = validatedData.last_name;
    if (validatedData.first_name !== undefined) updateData.firstName = validatedData.first_name;
    if (validatedData.email !== undefined) updateData.email = validatedData.email ? validatedData.email.toLowerCase() : validatedData.email;
    if (validatedData.supplier !== undefined) updateData.supplier = validatedData.supplier;
    if (validatedData.departement !== undefined) updateData.departement = validatedData.departement;
    if (validatedData.verwaltungseinheit !== undefined) updateData.verwaltungseinheit = validatedData.verwaltungseinheit;
    if (validatedData.cost_centers !== undefined) updateData.costCenters = validatedData.cost_centers;
    if (validatedData.is_active !== undefined) updateData.isActive = validatedData.is_active;

    const mitarbeiter = await prisma.mitarbeiter.update({
      where: { id },
      data: updateData,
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

    return NextResponse.json(mitarbeiterDTO);
  } catch (error: unknown) {
    console.error("Error updating mitarbeiter:", error);
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: "Fehler beim Aktualisieren des Mitarbeiters", details: errorMessage },
      { status: 400 }
    );
  }
}


async function _DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    // First check if mitarbeiter exists
    const mitarbeiter = await prisma.mitarbeiter.findUnique({
      where: { id },
    });

    if (!mitarbeiter) {
      return NextResponse.json(
        { error: "Mitarbeiter nicht gefunden" },
        { status: 404 }
      );
    }

    // Delete the mitarbeiter
    await prisma.mitarbeiter.delete({
      where: { id },
    });

    return NextResponse.json({ 
      success: true,
      message: "Mitarbeiter erfolgreich gelöscht" 
    });
  } catch (error: unknown) {
    console.error("Error deleting mitarbeiter:", error);
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { 
        error: "Fehler beim Löschen des Mitarbeiters", 
        details: errorMessage 
      },
      { status: 500 }
    );
  }
}


export const DELETE = withApiGuard(_DELETE);
export const GET = withApiGuard(_GET);
export const PATCH = withApiGuard(_PATCH);
