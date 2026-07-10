import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import {
  createUserInAppAndKeycloak,
  deleteUserInAppAndKeycloak,
} from "@/src/keycloak/userService";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const ALLOWED_APP_ROLES = ["kpfs_admin", "programmleiter"] as const;

function toDTO(user: {
  id: string;
  email: string | null;
  fullName: string | null;
  role: string | null;
  appRole: string | null;
  assignedProgramId: string | null;
  defaultProgramId: string | null;
  isActive: boolean;
  keycloakSub?: string | null;
}) {
  return {
    id: user.id,
    email: user.email,
    full_name: user.fullName,
    role: user.role,
    app_role: user.appRole,
    assigned_program_id: user.assignedProgramId,
    default_program_id: user.defaultProgramId,
    is_active: user.isActive,
    keycloak_id: user.keycloakSub ?? null,
  };
}

async function _GET() {
  try {
    const users = await prisma.user.findMany({
      where: { isActive: true },
      orderBy: { fullName: "asc" },
    });
    return NextResponse.json(users.map(toDTO));
  } catch (error) {
    console.error("Error fetching users:", error);
    return NextResponse.json(
      { error: "Failed to fetch users" },
      { status: 500 },
    );
  }
}

/**
 * Fixed initial password for newly provisioned accounts. The user is
 * forced to change this on first login (temporary=true in Keycloak).
 */
const INITIAL_PASSWORD = "kpfs12345";

const postSchema = z.object({
  email: z
    .string()
    .email()
    .transform((v) => v.trim().toLowerCase()),
  full_name: z.string().nullable().optional(),
  app_role: z.enum(ALLOWED_APP_ROLES),
  assigned_program_id: z.string().uuid().nullable().optional(),
});

async function _POST(request: NextRequest) {
  try {
    const body = await request.json();
    const data = postSchema.parse(body);

    const assignedProgramId =
      data.app_role === "kpfs_admin"
        ? null
        : (data.assigned_program_id ?? null);

    if (assignedProgramId) {
      const program = await prisma.program.findUnique({
        where: { id: assignedProgramId },
        select: { id: true },
      });
      if (!program) {
        return NextResponse.json(
          { error: "Program not found" },
          { status: 400 },
        );
      }
    }

    const created = await createUserInAppAndKeycloak({
      email: data.email,
      fullName: data.full_name ?? null,
      password: INITIAL_PASSWORD,
      appRole: data.app_role,
      assignedProgramId,
      temporaryPassword: true, // force password change on first login
    });

    // Re-load to return the full DTO shape (including `role`).
    const full = await prisma.user.findUnique({ where: { id: created.id } });
    if (!full) {
      return NextResponse.json(
        { error: "User created but could not be loaded" },
        { status: 500 },
      );
    }

    return NextResponse.json(
      {
        ...toDTO(full),
        initial_password: INITIAL_PASSWORD,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid request data", details: error.issues },
        { status: 400 },
      );
    }
    console.error("Error creating user assignment:", error);
    const message =
      error instanceof Error ? error.message : "Failed to create user";
    return NextResponse.json(
      { error: "Failed to create user assignment", detail: message },
      { status: 500 },
    );
  }
}

const patchSchema = z.object({
  app_role: z.enum(ALLOWED_APP_ROLES).nullable().optional(),
  assigned_program_id: z.string().uuid().nullable().optional(),
});

async function _PATCH(request: NextRequest) {
  try {
    const id = request.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json(
        { error: "User ID is required" },
        { status: 400 },
      );
    }

    const body = await request.json();
    const data = patchSchema.parse(body);

    if (data.assigned_program_id) {
      const program = await prisma.program.findUnique({
        where: { id: data.assigned_program_id },
        select: { id: true },
      });
      if (!program) {
        return NextResponse.json(
          { error: "Program not found" },
          { status: 400 },
        );
      }
    }

    const updateData: Record<string, unknown> = {};
    if (data.app_role !== undefined) {
      updateData.appRole = data.app_role;
      if (data.app_role === "kpfs_admin") {
        updateData.assignedProgramId = null;
      }
    }
    if (data.assigned_program_id !== undefined) {
      if (!("appRole" in updateData) || updateData.appRole !== "kpfs_admin") {
        updateData.assignedProgramId = data.assigned_program_id;
      }
    }

    const updated = await prisma.user.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json(toDTO(updated));
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid request data", details: error.issues },
        { status: 400 },
      );
    }
    console.error("Error updating user:", error);
    return NextResponse.json(
      { error: "Failed to update user" },
      { status: 500 },
    );
  }
}

async function _DELETE(request: NextRequest) {
  try {
    const id = request.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json(
        { error: "User ID is required" },
        { status: 400 },
      );
    }

    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (user.appRole === "kpfs_admin") {
      return NextResponse.json(
        {
          error: "KPFS-Administratoren können nicht gelöscht werden.",
        },
        { status: 403 },
      );
    }

    await deleteUserInAppAndKeycloak(id);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting user:", error);
    const message =
      error instanceof Error ? error.message : "Failed to delete user";
    return NextResponse.json(
      { error: "Failed to delete user", detail: message },
      { status: 500 },
    );
  }
}

export const GET = withApiGuard(_GET);
export const POST = withApiGuard(_POST);
export const PATCH = withApiGuard(_PATCH);
export const DELETE = withApiGuard(_DELETE);
