import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { SupplierDTO } from "@/lib/types";

// GET /api/suppliers - List all active suppliers
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const includeInactive = searchParams.get("include_inactive") === "true";

    const suppliers = await prisma.supplier.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: { name: "asc" },
    });

    const suppliersDTO: SupplierDTO[] = suppliers.map((supplier) => ({
      id: supplier.id,
      name: supplier.name,
      description: supplier.description,
      is_active: supplier.isActive,
      created_date: supplier.createdDate.toISOString(),
      updated_date: supplier.updatedDate.toISOString(),
    }));

    return NextResponse.json(suppliersDTO);
  } catch (error) {
    console.error("Error fetching suppliers:", error);
    return NextResponse.json(
      { error: "Failed to fetch suppliers" },
      { status: 500 }
    );
  }
}

// POST /api/suppliers - Create a new supplier (or return existing one)
async function _POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { name, description } = body;

    if (!name || typeof name !== "string" || name.trim() === "") {
      return NextResponse.json(
        { error: "Supplier name is required" },
        { status: 400 }
      );
    }

    const trimmedName = name.trim();

    // Check if supplier already exists (case-insensitive)
    const existingSupplier = await prisma.supplier.findFirst({
      where: {
        name: {
          equals: trimmedName,
          mode: "insensitive",
        },
      },
    });

    if (existingSupplier) {
      // Return existing supplier
      const supplierDTO: SupplierDTO = {
        id: existingSupplier.id,
        name: existingSupplier.name,
        description: existingSupplier.description,
        is_active: existingSupplier.isActive,
        created_date: existingSupplier.createdDate.toISOString(),
        updated_date: existingSupplier.updatedDate.toISOString(),
      };
      return NextResponse.json(supplierDTO);
    }

    // Create new supplier
    const newSupplier = await prisma.supplier.create({
      data: {
        name: trimmedName,
        description: description?.trim() || null,
        isActive: true,
      },
    });

    const supplierDTO: SupplierDTO = {
      id: newSupplier.id,
      name: newSupplier.name,
      description: newSupplier.description,
      is_active: newSupplier.isActive,
      created_date: newSupplier.createdDate.toISOString(),
      updated_date: newSupplier.updatedDate.toISOString(),
    };

    return NextResponse.json(supplierDTO, { status: 201 });
  } catch (error) {
    console.error("Error creating supplier:", error);
    return NextResponse.json(
      { error: "Failed to create supplier" },
      { status: 500 }
    );
  }
}


export const GET = withApiGuard(_GET);
export const POST = withApiGuard(_POST);
