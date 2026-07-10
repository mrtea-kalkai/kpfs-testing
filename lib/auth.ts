import { prisma } from "./prisma";
import { auth } from "./auth-config";
import { resolveRoleForIdentity } from "./role-assignments";

/**
 * Get the currently authenticated user, provisioning a row in the `users`
 * table on first sign-in. Identity is established via the Keycloak `sub`
 * claim from the NextAuth session. Throws if the request is unauthenticated
 * so API routes can return 401 / the UI can redirect to /login.
 */
export async function getCurrentUser() {
  const session = await auth();

  if (!session?.user?.sub) {
    throw new Error("UNAUTHENTICATED");
  }

  const sub = session.user.sub;
  const email = session.user.email ?? null;
  const fullName = session.user.name ?? null;

  const existing = await prisma.user.findUnique({
    where: { keycloakSub: sub },
  });
  if (existing) {
    // Auto-promote role from the initial-assignments table if (and only if)
    // the user does not have a role yet. Manual overrides win.
    const autoRole =
      existing.appRole == null
        ? resolveRoleForIdentity({ keycloakSub: sub, email })
        : null;

    const needsEmailUpdate = email && existing.email !== email;
    const needsNameUpdate = fullName && existing.fullName !== fullName;

    if (autoRole || needsEmailUpdate || needsNameUpdate) {
      return await prisma.user.update({
        where: { id: existing.id },
        data: {
          ...(needsEmailUpdate ? { email } : {}),
          ...(needsNameUpdate ? { fullName } : {}),
          ...(autoRole ? { appRole: autoRole } : {}),
        },
      });
    }
    return existing;
  }

  return await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`LOCK TABLE users IN EXCLUSIVE MODE`;

      const linked = await tx.user.findUnique({
        where: { keycloakSub: sub },
      });
      if (linked) return linked;

      if (email) {
        const byEmail = await tx.user.findUnique({ where: { email } });
        if (byEmail) {
          // An untaken placeholder row exists (e.g. seeded with only
          // keycloakSub or only e-mail). Link it and apply any matching
          // auto-role if none is set.
          const autoRole =
            byEmail.appRole == null
              ? resolveRoleForIdentity({ keycloakSub: sub, email })
              : null;
          return await tx.user.update({
            where: { id: byEmail.id },
            data: {
              keycloakSub: sub,
              fullName: byEmail.fullName ?? fullName,
              isActive: true,
              ...(autoRole ? { appRole: autoRole } : {}),
            },
          });
        }
      }

      const userCount = await tx.user.count();
      const role = userCount === 0 ? "admin" : "user";
      const autoRole = resolveRoleForIdentity({ keycloakSub: sub, email });

      return await tx.user.create({
        data: {
          keycloakSub: sub,
          email,
          fullName,
          role,
          appRole: autoRole,
          isActive: true,
        },
      });
    },
    {
      isolationLevel: "Serializable",
      maxWait: 10000,
      timeout: 10000,
    },
  );
}

/**
 * Update the current user's data.
 */
export async function updateCurrentUser(
  userId: string,
  data: {
    defaultProgramId?: string | null;
    email?: string;
    fullName?: string;
  },
) {
  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(data.defaultProgramId !== undefined && {
        defaultProgramId: data.defaultProgramId,
      }),
      ...(data.email && { email: data.email }),
      ...(data.fullName && { fullName: data.fullName }),
    },
  });

  return user;
}
