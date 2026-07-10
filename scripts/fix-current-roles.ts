import { PrismaClient } from "../app/generated/prisma/client";
import { resolveRoleForIdentity } from "../lib/role-assignments";

const prisma = new PrismaClient();

async function main() {
  const users = await prisma.user.findMany({
    select: { id: true, email: true, fullName: true, keycloakSub: true, appRole: true },
  });

  for (const u of users) {
    // Only fill empty appRoles via the assignment table; do not overwrite manual values.
    if (u.appRole) {
      console.log(`[keep] ${u.email ?? u.keycloakSub} -> ${u.appRole}`);
      continue;
    }
    const role = resolveRoleForIdentity({ keycloakSub: u.keycloakSub, email: u.email });
    if (role) {
      await prisma.user.update({ where: { id: u.id }, data: { appRole: role } });
      console.log(`[assigned] ${u.email ?? u.keycloakSub} -> ${role}`);
    } else {
      console.log(`[skip] ${u.email ?? u.keycloakSub} (no rule matched)`);
    }
  }

  // Print final state.
  const after = await prisma.user.findMany({
    select: { id: true, email: true, fullName: true, keycloakSub: true, appRole: true },
    orderBy: { email: "asc" },
  });
  console.log("\nCurrent users:");
  console.log(JSON.stringify(after, null, 2));
}

main().finally(() => prisma.$disconnect());
