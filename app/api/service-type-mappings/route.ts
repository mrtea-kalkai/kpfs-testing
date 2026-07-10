import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

// GET /api/service-type-mappings - List all service type mappings for a program
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const programId = searchParams.get("program_id");
    const id = searchParams.get("id");

    // Get single mapping by ID
    if (id) {
      const mapping = await prisma.serviceTypeMapping.findUnique({
        where: { id }
      });

      if (!mapping) {
        return NextResponse.json(
          { error: "Service type mapping not found" },
          { status: 404 }
        );
      }

      const mappingDTO = {
        id: mapping.id,
        program_id: mapping.programId,
        service_type: mapping.serviceType,
        role_id: mapping.roleId,
        role_name: mapping.roleName,
        standard_cost_profile_id: mapping.standardCostProfileId,
        fte_type: mapping.fteType,
        description: mapping.description,
        is_active: mapping.isActive,
        created_date: mapping.createdDate.toISOString(),
        updated_date: mapping.updatedDate.toISOString(),
      };

      return NextResponse.json(mappingDTO);
    }

    // List mappings filtered by program
    const whereClause: any = {};
    if (programId) {
      whereClause.programId = programId;
    }

    const mappings = await prisma.serviceTypeMapping.findMany({
      where: whereClause,
      orderBy: {
        createdDate: "desc"
      }
    });

    const mappingsDTO = mappings.map((mapping) => ({
      id: mapping.id,
      program_id: mapping.programId,
      service_type: mapping.serviceType,
      role_id: mapping.roleId,
      role_name: mapping.roleName,
      standard_cost_profile_id: mapping.standardCostProfileId,
      fte_type: mapping.fteType,
      description: mapping.description,
      is_active: mapping.isActive,
      created_date: mapping.createdDate.toISOString(),
      updated_date: mapping.updatedDate.toISOString(),
    }));

    return NextResponse.json(mappingsDTO);
  } catch (error) {
    console.error("Error fetching service type mappings:", error);
    return NextResponse.json(
      { error: "Failed to fetch service type mappings" },
      { status: 500 }
    );
  }
}

// POST /api/service-type-mappings - Create a new service type mapping

async function _POST(request: NextRequest) {
  try {
    const body = await request.json();

    const schema = z.object({
      program_id: z.string().uuid().nullable().optional(),
      service_type: z.string().min(1),
      role_id: z.string().uuid().nullable().optional(),
      role_name: z.string().nullable().optional(),
      standard_cost_profile_id: z.string().uuid().nullable().optional(),
      fte_type: z.string().nullable().optional(),
      description: z.string().nullable().optional(),
      is_active: z.boolean().optional(),
    });

    const data = schema.parse(body);

    const mapping = await prisma.serviceTypeMapping.create({
      data: {
        programId: data.program_id,
        serviceType: data.service_type,
        roleId: data.role_id,
        roleName: data.role_name,
        standardCostProfileId: data.standard_cost_profile_id,
        fteType: data.fte_type,
        description: data.description,
        isActive: data.is_active ?? true,
      },
    });

    const mappingDTO = {
      id: mapping.id,
      program_id: mapping.programId,
      service_type: mapping.serviceType,
      role_id: mapping.roleId,
      role_name: mapping.roleName,
      standard_cost_profile_id: mapping.standardCostProfileId,
      fte_type: mapping.fteType,
      description: mapping.description,
      is_active: mapping.isActive,
      created_date: mapping.createdDate.toISOString(),
      updated_date: mapping.updatedDate.toISOString(),
    };

    return NextResponse.json(mappingDTO, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid request data", details: error.issues },
        { status: 400 }
      );
    }
    console.error("Error creating service type mapping:", error);
    return NextResponse.json(
      { error: "Failed to create service type mapping" },
      { status: 500 }
    );
  }
}

// PATCH /api/service-type-mappings - Update a service type mapping

async function _PATCH(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { error: "Service type mapping ID is required" },
        { status: 400 }
      );
    }

    const body = await request.json();

    const schema = z.object({
      program_id: z.string().uuid().nullable().optional(),
      service_type: z.string().min(1).optional(),
      role_id: z.string().uuid().nullable().optional(),
      role_name: z.string().nullable().optional(),
      standard_cost_profile_id: z.string().uuid().nullable().optional(),
      fte_type: z.string().nullable().optional(),
      description: z.string().nullable().optional(),
      is_active: z.boolean().optional(),
    });

    const data = schema.parse(body);

    const updateData: any = {};
    if (data.program_id !== undefined) updateData.programId = data.program_id;
    if (data.service_type !== undefined) updateData.serviceType = data.service_type;
    if (data.role_id !== undefined) updateData.roleId = data.role_id;
    if (data.role_name !== undefined) updateData.roleName = data.role_name;
    if (data.standard_cost_profile_id !== undefined) updateData.standardCostProfileId = data.standard_cost_profile_id;
    if (data.fte_type !== undefined) updateData.fteType = data.fte_type;
    if (data.description !== undefined) updateData.description = data.description;
    if (data.is_active !== undefined) updateData.isActive = data.is_active;

    const mapping = await prisma.serviceTypeMapping.update({
      where: { id },
      data: updateData,
    });

    const mappingDTO = {
      id: mapping.id,
      program_id: mapping.programId,
      service_type: mapping.serviceType,
      role_id: mapping.roleId,
      role_name: mapping.roleName,
      standard_cost_profile_id: mapping.standardCostProfileId,
      fte_type: mapping.fteType,
      description: mapping.description,
      is_active: mapping.isActive,
      created_date: mapping.createdDate.toISOString(),
      updated_date: mapping.updatedDate.toISOString(),
    };

    return NextResponse.json(mappingDTO);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid request data", details: error.issues },
        { status: 400 }
      );
    }
    console.error("Error updating service type mapping:", error);
    return NextResponse.json(
      { error: "Failed to update service type mapping" },
      { status: 500 }
    );
  }
}

// DELETE /api/service-type-mappings - Delete a service type mapping

async function _DELETE(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { error: "Service type mapping ID is required" },
        { status: 400 }
      );
    }

    await prisma.serviceTypeMapping.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting service type mapping:", error);
    return NextResponse.json(
      { error: "Failed to delete service type mapping" },
      { status: 500 }
    );
  }
}


export const DELETE = withApiGuard(_DELETE);
export const GET = withApiGuard(_GET);
export const PATCH = withApiGuard(_PATCH);
export const POST = withApiGuard(_POST);
