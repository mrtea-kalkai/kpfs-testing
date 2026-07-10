import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, updateCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(_request: NextRequest) {
  try {
    const user = await getCurrentUser();

    const userDTO = {
      id: user.id,
      email: user.email,
      full_name: user.fullName,
      role: user.role,
      app_role: user.appRole,
      assigned_program_id: user.assignedProgramId,
      default_program_id: user.defaultProgramId,
      is_active: user.isActive,
      created_date: user.createdDate.toISOString(),
      updated_date: user.updatedDate.toISOString(),
    };

    return NextResponse.json(userDTO);
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }
    console.error("Error fetching current user:", error);
    return NextResponse.json(
      { error: "Failed to fetch current user" },
      { status: 500 },
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json();

    const currentUser = await getCurrentUser();

    const user = await updateCurrentUser(currentUser.id, {
      defaultProgramId: body.default_program_id,
      email: body.email,
      fullName: body.full_name,
    });

    const userDTO = {
      id: user.id,
      email: user.email,
      full_name: user.fullName,
      role: user.role,
      app_role: user.appRole,
      assigned_program_id: user.assignedProgramId,
      default_program_id: user.defaultProgramId,
      is_active: user.isActive,
      created_date: user.createdDate.toISOString(),
      updated_date: user.updatedDate.toISOString(),
    };

    return NextResponse.json(userDTO);
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }
    console.error("Error updating current user:", error);
    return NextResponse.json(
      { error: "Failed to update current user" },
      { status: 500 },
    );
  }
}
