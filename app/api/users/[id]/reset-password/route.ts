import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resetUserPasswordInKeycloak } from "@/src/keycloak/userService";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Default password applied when an administrator resets a user's password.
 * Mirrors the initial password used at user creation. The user is forced
 * to change it on their next login (temporary=true in Keycloak).
 */
const DEFAULT_PASSWORD = "kpfs12345";

async function _POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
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

    await resetUserPasswordInKeycloak(id, DEFAULT_PASSWORD);

    return NextResponse.json({
      success: true,
      default_password: DEFAULT_PASSWORD,
    });
  } catch (error) {
    console.error("Error resetting user password:", error);
    const message =
      error instanceof Error ? error.message : "Failed to reset password";
    return NextResponse.json(
      { error: "Fehler beim Zurücksetzen des Passworts", detail: message },
      { status: 500 },
    );
  }
}

export const POST = withApiGuard(_POST);
