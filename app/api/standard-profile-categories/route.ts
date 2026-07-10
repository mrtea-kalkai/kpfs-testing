import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { StandardCostProfileCategoryDTO, StandardCostProfileCategoryDTOSchema } from "@/lib/types";

// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(request: NextRequest) {
  try {
    const categories = await prisma.standardCostProfileCategory.findMany({
      orderBy: {
        orderIndex: "asc",
      },
    });

    // Convert camelCase to snake_case for frontend compatibility
    const categoriesDTO: StandardCostProfileCategoryDTO[] = categories.map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      order_index: c.orderIndex,
      is_active: c.isActive,
      created_date: c.createdDate.toISOString(),
      updated_date: c.updatedDate.toISOString(),
    }));

    return NextResponse.json(categoriesDTO);
  } catch (error: any) {
    console.error("Error fetching standard profile categories:", error);
    return NextResponse.json(
      { error: "Fehler beim Laden der Kategorien", details: error.message },
      { status: 500 }
    );
  }
}


async function _POST(request: NextRequest) {
  try {
    const body = await request.json();
    const validatedData = StandardCostProfileCategoryDTOSchema.parse(body);

    const category = await prisma.standardCostProfileCategory.create({
      data: {
        name: validatedData.name,
        description: validatedData.description,
        orderIndex: validatedData.order_index,
        isActive: validatedData.is_active ?? true,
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
    console.error("Error creating standard profile category:", error);
    return NextResponse.json(
      { error: "Fehler beim Erstellen der Kategorie", details: error.message },
      { status: 500 }
    );
  }
}


export const GET = withApiGuard(_GET);
export const POST = withApiGuard(_POST);
