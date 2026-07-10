import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

// GET /api/user-permissions - List user permissions
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const id = searchParams.get("id");
    const userId = searchParams.get("user_id");
    const programId = searchParams.get("program_id");
    const projectId = searchParams.get("project_id");
    const isActive = searchParams.get("is_active");

    // Get single permission by ID
    if (id) {
      const permission = await prisma.userPermission.findUnique({
        where: { id },
        include: {
          user: true,
          grantedByUser: true,
        },
      });

      if (!permission) {
        return NextResponse.json(
          { error: "Permission not found" },
          { status: 404 }
        );
      }

      const permissionDTO = {
        id: permission.id,
        user_id: permission.userId,
        user_email: permission.user.email,
        program_id: permission.programId,
        project_id: permission.projectId,
        role: permission.role,
        granted_by: permission.grantedBy,
        granted_by_email: permission.grantedByUser?.email,
        granted_date: permission.grantedDate?.toISOString(),
        is_active: permission.isActive,
        created_date: permission.createdDate.toISOString(),
        updated_date: permission.updatedDate.toISOString(),
      };

      return NextResponse.json(permissionDTO);
    }

    // List permissions with optional filters
    const whereClause: any = {};
    if (userId) whereClause.userId = userId;
    if (programId) whereClause.programId = programId;
    if (projectId) whereClause.projectId = projectId;
    if (isActive !== null && isActive !== undefined) {
      whereClause.isActive = isActive === "true";
    }

    const permissions = await prisma.userPermission.findMany({
      where: whereClause,
      include: {
        user: true,
        grantedByUser: true,
      },
      orderBy: {
        grantedDate: "desc",
      },
    });

    const permissionsDTO = permissions.map((permission) => ({
      id: permission.id,
      user_id: permission.userId,
      user_email: permission.user.email,
      program_id: permission.programId,
      project_id: permission.projectId,
      role: permission.role,
      granted_by: permission.grantedBy,
      granted_by_email: permission.grantedByUser?.email,
      granted_date: permission.grantedDate?.toISOString(),
      is_active: permission.isActive,
      created_date: permission.createdDate.toISOString(),
      updated_date: permission.updatedDate.toISOString(),
    }));

    return NextResponse.json(permissionsDTO);
  } catch (error) {
    console.error("Error fetching user permissions:", error);
    return NextResponse.json(
      { error: "Failed to fetch user permissions" },
      { status: 500 }
    );
  }
}

// POST /api/user-permissions - Create a new permission

async function _POST(request: NextRequest) {
  try {
    const body = await request.json();

    const schema = z.object({
      user_id: z.string().uuid(),
      program_id: z.string().uuid().nullable().optional(),
      project_id: z.string().uuid().nullable().optional(),
      role: z.string().min(1),
      granted_by: z.string().uuid().nullable().optional(),
    });

    const data = schema.parse(body);

    const newPermission = await prisma.userPermission.create({
      data: {
        userId: data.user_id,
        programId: data.program_id,
        projectId: data.project_id,
        role: data.role,
        grantedBy: data.granted_by,
      },
      include: {
        user: true,
        grantedByUser: true,
      },
    });

    const permissionDTO = {
      id: newPermission.id,
      user_id: newPermission.userId,
      user_email: newPermission.user.email,
      program_id: newPermission.programId,
      project_id: newPermission.projectId,
      role: newPermission.role,
      granted_by: newPermission.grantedBy,
      granted_by_email: newPermission.grantedByUser?.email,
      granted_date: newPermission.grantedDate?.toISOString(),
      is_active: newPermission.isActive,
      created_date: newPermission.createdDate.toISOString(),
      updated_date: newPermission.updatedDate.toISOString(),
    };

    return NextResponse.json(permissionDTO, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid request data", details: error.issues },
        { status: 400 }
      );
    }
    console.error("Error creating user permission:", error);
    return NextResponse.json(
      { error: "Failed to create user permission" },
      { status: 500 }
    );
  }
}

// PATCH /api/user-permissions - Update a permission (mainly for soft delete)

async function _PATCH(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { error: "Permission ID is required" },
        { status: 400 }
      );
    }

    const body = await request.json();

    const schema = z.object({
      is_active: z.boolean().optional(),
      role: z.string().optional(),
      program_id: z.string().uuid().nullable().optional(),
      project_id: z.string().uuid().nullable().optional(),
    });

    const data = schema.parse(body);

    const updateData: any = {};
    if (data.is_active !== undefined) updateData.isActive = data.is_active;
    if (data.role) updateData.role = data.role;
    if (data.program_id !== undefined) updateData.programId = data.program_id;
    if (data.project_id !== undefined) updateData.projectId = data.project_id;

    const updatedPermission = await prisma.userPermission.update({
      where: { id },
      data: updateData,
      include: {
        user: true,
        grantedByUser: true,
      },
    });

    const permissionDTO = {
      id: updatedPermission.id,
      user_id: updatedPermission.userId,
      user_email: updatedPermission.user.email,
      program_id: updatedPermission.programId,
      project_id: updatedPermission.projectId,
      role: updatedPermission.role,
      granted_by: updatedPermission.grantedBy,
      granted_by_email: updatedPermission.grantedByUser?.email,
      granted_date: updatedPermission.grantedDate?.toISOString(),
      is_active: updatedPermission.isActive,
      created_date: updatedPermission.createdDate.toISOString(),
      updated_date: updatedPermission.updatedDate.toISOString(),
    };

    return NextResponse.json(permissionDTO);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid request data", details: error.issues },
        { status: 400 }
      );
    }
    console.error("Error updating user permission:", error);
    return NextResponse.json(
      { error: "Failed to update user permission" },
      { status: 500 }
    );
  }
}


export const GET = withApiGuard(_GET);
export const PATCH = withApiGuard(_PATCH);
export const POST = withApiGuard(_POST);
