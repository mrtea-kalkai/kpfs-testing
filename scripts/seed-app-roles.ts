import { PrismaClient } from "../app/generated/prisma/client";

const prisma = new PrismaClient();

/**
 * Initial role assignment for the new permission system.
 *
 * The IDs below identify users either by their internal DB `id` (UUID column
 * `users.id`) or by their Keycloak `sub` claim (`users.keycloak_sub`).
 * Because we cannot be 100% sure which one the caller means we try both.
 *
 * Idempotent: re-running keeps assignments stable; new users get a placeholder
 * row keyed by `keycloak_sub` so the role is in effect on first login.
 */
const ROLE_ASSIGNMENTS: Array<{ id: string; appRole: string }> = [
  { id: "c435eef3-2afa-4c2c-85c5-3607ae998093", appRole: "kpfs_admin" },
  { id: "745a6a43-dc44-406a-bacf-85a5de7bc4ab", appRole: "programmleiter" },
];

async function main() {
  for (const { id, appRole } of ROLE_ASSIGNMENTS) {
    // Try internal id first
    const byId = await prisma.user.findUnique({ where: { id } });
    if (byId) {
      await prisma.user.update({ where: { id }, data: { appRole } });
      console.log(`[id-match] ${id} -> ${appRole}`);
      continue;
    }
    // Otherwise treat as keycloakSub
    const bySub = await prisma.user.findUnique({ where: { keycloakSub: id } });
    if (bySub) {
      await prisma.user.update({ where: { id: bySub.id }, data: { appRole } });
      console.log(`[sub-match] ${id} -> ${appRole}`);
      continue;
    }
    // Pre-provision row keyed by keycloakSub so the role is assigned on first login
    const created = await prisma.user.create({
      data: { keycloakSub: id, appRole, isActive: true },
    });
    console.log(`[created] keycloakSub=${id} -> ${appRole} (db id=${created.id})`);
  }

  const all = await prisma.user.findMany({
    where: { appRole: { not: null } },
    select: { id: true, email: true, fullName: true, keycloakSub: true, appRole: true },
  });
  console.log("Role-assigned users:", JSON.stringify(all, null, 2));
}

main().finally(() => prisma.$disconnect());
