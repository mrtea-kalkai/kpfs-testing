import { prisma } from "@/lib/prisma";
import { getKeycloakAdmin } from "@/src/keycloak/keycloakAdmin";

export interface CreateUserInput {
  email: string;
  fullName?: string | null;
  password: string;
  appRole: string;
  assignedProgramId?: string | null;
  /**
   * When `true`, the user will be required to change their password on
   * first login. Defaults to `true` for newly provisioned accounts.
   */
  temporaryPassword?: boolean;
}

export interface CreateUserResult {
  id: string;
  email: string | null;
  fullName: string | null;
  appRole: string | null;
  assignedProgramId: string | null;
  keycloakSub: string | null;
  isActive: boolean;
}

function splitName(fullName: string | null | undefined): {
  firstName: string;
  lastName: string;
} {
  if (!fullName) return { firstName: "", lastName: "" };
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 1) return { firstName: parts[0], lastName: "" };
  return {
    firstName: parts.slice(0, -1).join(" "),
    lastName: parts[parts.length - 1],
  };
}

/**
 * Create a user in Keycloak first (so we have a stable `sub` to persist),
 * then upsert the matching row in the application's `users` table with
 * `keycloakSub` filled in.
 *
 * If the local DB write fails after the Keycloak user is created, we attempt
 * to delete the Keycloak user to keep the two systems in sync.
 */
export async function createUserInAppAndKeycloak(
  input: CreateUserInput,
): Promise<CreateUserResult> {
  const {
    email,
    fullName,
    password,
    appRole,
    assignedProgramId = null,
    temporaryPassword = true,
  } = input;

  if (!email) throw new Error("email is required");
  if (!password) throw new Error("password is required");

  const kcAdmin = await getKeycloakAdmin();
  const { firstName, lastName } = splitName(fullName);

  // Check whether a Keycloak user with this e-mail already exists. If so we
  // reuse the existing account rather than creating a duplicate.
  const existingKcUsers = await kcAdmin.users.find({
    email,
    exact: true,
  });

  let keycloakUserId: string;
  let createdInKeycloak = false;

  if (existingKcUsers.length > 0 && existingKcUsers[0].id) {
    keycloakUserId = existingKcUsers[0].id;
  } else {
    const created = await kcAdmin.users.create({
      username: email,
      email,
      firstName: firstName || undefined,
      lastName: lastName || undefined,
      enabled: true,
      emailVerified: false,
      credentials: [
        {
          type: "password",
          value: password,
          temporary: temporaryPassword,
        },
      ],
    });
    keycloakUserId = created.id;
    createdInKeycloak = true;
  }

  try {
    const finalAssignedProgramId =
      appRole === "kpfs_admin" ? null : assignedProgramId;

    const user = await prisma.user.upsert({
      where: { email },
      create: {
        email,
        fullName: fullName ?? null,
        keycloakSub: keycloakUserId,
        appRole,
        assignedProgramId: finalAssignedProgramId,
        isActive: true,
      },
      update: {
        keycloakSub: keycloakUserId,
        appRole,
        assignedProgramId: finalAssignedProgramId,
        ...(fullName ? { fullName } : {}),
        isActive: true,
      },
    });

    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      appRole: user.appRole,
      assignedProgramId: user.assignedProgramId,
      keycloakSub: user.keycloakSub,
      isActive: user.isActive,
    };
  } catch (dbError) {
    // Roll back the Keycloak user if we created it in this call and the
    // local DB write failed, so the two stores don't drift.
    if (createdInKeycloak) {
      try {
        await kcAdmin.users.del({ id: keycloakUserId });
      } catch (rollbackError) {
        console.error(
          "[user-service] Failed to roll back Keycloak user after DB error",
          rollbackError,
        );
      }
    }
    throw dbError;
  }
}

/**
 * Delete a user from both Keycloak and the application DB.
 *
 * If the Keycloak deletion fails (e.g. the user no longer exists there),
 * we still proceed to delete the local record — the goal is to remove the
 * account from the app's perspective.
 */
export async function deleteUserInAppAndKeycloak(userId: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return;

  if (user.keycloakSub) {
    try {
      const kcAdmin = await getKeycloakAdmin();
      await kcAdmin.users.del({ id: user.keycloakSub });
    } catch (error) {
      // Log but do not block local deletion — the user might have been
      // removed from Keycloak out-of-band.
      console.warn(
        "[user-service] Could not delete Keycloak user (continuing with DB delete):",
        error,
      );
    }
  }

  await prisma.user.delete({ where: { id: userId } });
}

/**
 * Returns true if an arbitrary error appears to be a "Keycloak says: user
 * not found" 404 — regardless of whether it came from the keycloak-admin
 * client (NetworkError with responseData) or a thrown Error with a
 * message containing the string.
 */
function isKeycloakUserNotFound(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const anyErr = err as {
    response?: { status?: number };
    responseData?: { error?: string };
    message?: string;
  };
  if (anyErr.response?.status === 404) return true;
  if (anyErr.responseData?.error === "User not found") return true;
  if (typeof anyErr.message === "string" && /user not found/i.test(anyErr.message)) {
    return true;
  }
  return false;
}

/**
 * Look up the Keycloak user matching a local DB user (by email, then by
 * username). Returns the Keycloak user id if a unique match is found.
 *
 * This is the recovery path for accounts whose stored `keycloakSub` no
 * longer exists in Keycloak (typically because the realm was rebuilt or
 * the account was recreated out-of-band, giving it a fresh sub).
 */
async function findKeycloakUserIdForLocalUser(
  kcAdmin: Awaited<ReturnType<typeof getKeycloakAdmin>>,
  user: { email: string | null; fullName: string | null },
): Promise<string | null> {
  if (!user.email) return null;

  const byEmail = await kcAdmin.users.find({ email: user.email, exact: true });
  if (byEmail.length === 1 && byEmail[0].id) return byEmail[0].id;
  if (byEmail.length > 1) {
    // Multiple matches — prefer the one whose username equals the email.
    const exact = byEmail.find((u) => u.username === user.email);
    if (exact?.id) return exact.id;
  }

  const byUsername = await kcAdmin.users.find({
    username: user.email,
    exact: true,
  });
  if (byUsername.length === 1 && byUsername[0].id) return byUsername[0].id;

  return null;
}

/**
 * Reset the Keycloak password of a user back to the application's default
 * initial password. The new password is flagged as temporary, which means
 * Keycloak forces the user to set a new password on their next login.
 *
 * If the stored `keycloakSub` no longer exists in Keycloak (e.g. the user
 * was recreated there out-of-band and got a fresh sub), we try to relink
 * the account by looking it up by e-mail, persist the corrected sub, and
 * retry the password reset. This keeps the two stores in sync without
 * requiring manual intervention.
 *
 * Throws if the user does not exist in the local DB, has no e-mail to
 * look up, or cannot be matched to a Keycloak account at all.
 */
export async function resetUserPasswordInKeycloak(
  userId: string,
  newPassword: string,
): Promise<void> {
  if (!newPassword) throw new Error("newPassword is required");

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new Error("User not found");

  const kcAdmin = await getKeycloakAdmin();

  const doReset = async (kcUserId: string) => {
    await kcAdmin.users.resetPassword({
      id: kcUserId,
      credential: {
        type: "password",
        value: newPassword,
        temporary: true,
      },
    });
  };

  // Helper that tries to find the Keycloak user via email/username and
  // updates the local DB row to point at the resolved sub. Returns the
  // new sub or null if no match could be made.
  const relinkBySearch = async (): Promise<string | null> => {
    const resolved = await findKeycloakUserIdForLocalUser(kcAdmin, user);
    if (!resolved) return null;
    await prisma.user.update({
      where: { id: user.id },
      data: { keycloakSub: resolved },
    });
    return resolved;
  };

  if (user.keycloakSub) {
    try {
      await doReset(user.keycloakSub);
      return;
    } catch (err) {
      if (!isKeycloakUserNotFound(err)) throw err;
      // fall through to relink-by-email path
    }
  }

  const resolved = await relinkBySearch();
  if (!resolved) {
    throw new Error(
      user.email
        ? `Kein Keycloak-Konto für ${user.email} gefunden. Bitte Benutzer zuerst in Keycloak anlegen.`
        : "Benutzer hat keine E-Mail-Adresse und kann nicht mit Keycloak verknüpft werden.",
    );
  }

  await doReset(resolved);
}
