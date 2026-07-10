import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { StandardCostProfileCategoryDTO, StandardCostProfileCategoryDTOSchema } from "@/lib/types";

// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const category = await prisma.standardCostProfileCategory.findUnique({
      where: { id: params.id },
    });

    if (!category) {
      return NextResponse.json(
        { error: "Kategorie nicht gefunden" },
        { status: 404 }
      );
    }

    // Convert camelCase to snake_case for frontend compatibility
    const categoryDTO: StandardCostProfileCategoryDTO = {
      id: category.id,
      name: category.name,
      description: category.description,
      order_index: category.orderIndex,
      is_active: category.isActive,
      created_date: category.createdDate.toISOString(),
      updated_date: category.updatedDate.toISOString(),
    };

    return NextResponse.json(categoryDTO);
  } catch (error: any) {
    console.error("Error fetching standard profile category:", error);
    return NextResponse.json(
      { error: "Fehler beim Laden der Kategorie", details: error.message },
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
    const validatedData = StandardCostProfileCategoryDTOSchema.partial().parse(body);

    const category = await prisma.standardCostProfileCategory.update({
      where: { id: params.id },
      data: {
        ...(validatedData.name !== undefined && { name: validatedData.name }),
        ...(validatedData.description !== undefined && { description: validatedData.description }),
        ...(validatedData.order_index !== undefined && { orderIndex: validatedData.order_index }),
        ...(validatedData.is_active !== undefined && { isActive: validatedData.is_active }),
      },
    });

    // Convert camelCase to snake_case for frontend compatibility
    const categoryDTO: StandardCostProfileCategoryDTO = {
      id: category.id,
      name: category.name,
      description: category.description,
      order_index: category.orderIndex,
      is_active: category.isActive,
      created_date: category.createdDate.toISOString(),
      updated_date: category.updatedDate.toISOString(),
    };

    return NextResponse.json(categoryDTO);
  } catch (error: any) {
    console.error("Error updating standard profile category:", error);
    return NextResponse.json(
      { error: "Fehler beim Aktualisieren der Kategorie", details: error.message },
      { status: 500 }
    );
  }
}


async function _DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    await prisma.standardCostProfileCategory.delete({
      where: { id: params.id },
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Error deleting standard profile category:", error);
    return NextResponse.json(
      { error: "Fehler beim Löschen der Kategorie", details: error.message },
      { status: 500 }
    );
  }
}


export const DELETE = withApiGuard(_DELETE);
export const GET = withApiGuard(_GET);
export const PATCH = withApiGuard(_PATCH);
