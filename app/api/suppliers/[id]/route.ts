import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { SupplierDTO } from "@/lib/types";

// Force dynamic rendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

// GET /api/suppliers/[id] - Get a single supplier
async function _GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const supplier = await prisma.supplier.findUnique({
      where: { id: params.id },
    });

    if (!supplier) {
      return NextResponse.json(
        { error: "Supplier not found" },
        { status: 404 }
      );
    }

    const supplierDTO: SupplierDTO = {
      id: supplier.id,
      name: supplier.name,
      description: supplier.description,
      is_active: supplier.isActive,
      created_date: supplier.createdDate.toISOString(),
      updated_date: supplier.updatedDate.toISOString(),
    };

    return NextResponse.json(supplierDTO);
  } catch (error) {
    console.error("Error fetching supplier:", error);
    return NextResponse.json(
      { error: "Failed to fetch supplier" },
      { status: 500 }
    );
  }
}

// PATCH /api/suppliers/[id] - Update a supplier
async function _PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const body = await request.json();
    const { name, description, is_active } = body;

    const updateData: any = {};

    if (name !== undefined) {
      if (typeof name !== "string" || name.trim() === "") {
        return NextResponse.json(
          { error: "Supplier name cannot be empty" },
          { status: 400 }
        );
      }
      updateData.name = name.trim();

      // Check for duplicate name (case-insensitive)
      const existingSupplier = await prisma.supplier.findFirst({
        where: {
          name: {
            equals: updateData.name,
            mode: "insensitive",
          },
          NOT: {
            id: params.id,
          },
        },
      });

      if (existingSupplier) {
        return NextResponse.json(
          { error: "A supplier with this name already exists" },
          { status: 409 }
        );
      }
    }

    if (description !== undefined) {
      updateData.description = description?.trim() || null;
    }

    if (is_active !== undefined) {
      updateData.isActive = is_active;
    }

    const updatedSupplier = await prisma.supplier.update({
      where: { id: params.id },
      data: updateData,
    });

    const supplierDTO: SupplierDTO = {
      id: updatedSupplier.id,
      name: updatedSupplier.name,
      description: updatedSupplier.description,
      is_active: updatedSupplier.isActive,
      created_date: updatedSupplier.createdDate.toISOString(),
      updated_date: updatedSupplier.updatedDate.toISOString(),
    };

    return NextResponse.json(supplierDTO);
  } catch (error: any) {
    console.error("Error updating supplier:", error);
    
    if (error.code === "P2025") {
      return NextResponse.json(
        { error: "Supplier not found" },
        { status: 404 }
      );
    }

    return NextResponse.json(
      { error: "Failed to update supplier" },
      { status: 500 }
    );
  }
}

// DELETE /api/suppliers/[id] - Delete a supplier (soft delete)
async function _DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    // Soft delete - set isActive to false
    const updatedSupplier = await prisma.supplier.update({
      where: { id: params.id },
      data: { isActive: false },
    });

    const supplierDTO: SupplierDTO = {
      id: updatedSupplier.id,
      name: updatedSupplier.name,
      description: updatedSupplier.description,
      is_active: updatedSupplier.isActive,
      created_date: updatedSupplier.createdDate.toISOString(),
      updated_date: updatedSupplier.updatedDate.toISOString(),
    };

    return NextResponse.json(supplierDTO);
  } catch (error: any) {
    console.error("Error deleting supplier:", error);
    
    if (error.code === "P2025") {
      return NextResponse.json(
        { error: "Supplier not found" },
        { status: 404 }
      );
    }

    return NextResponse.json(
      { error: "Failed to delete supplier" },
      { status: 500 }
    );
  }
}


export const DELETE = withApiGuard(_DELETE);
export const GET = withApiGuard(_GET);
export const PATCH = withApiGuard(_PATCH);
