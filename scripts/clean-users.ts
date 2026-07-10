import { PrismaClient } from "../app/generated/prisma/client";

const prisma = new PrismaClient();

async function main() {
  const result = await prisma.user.deleteMany({
    where: {
      OR: [
        { email: { not: "kpfs_admin@testing.com" } },
        { email: null },
      ],
    },
  });
  console.log(`Deleted ${result.count} user(s).`);

  const after = await prisma.user.findMany({
    select: { id: true, email: true, fullName: true, keycloakSub: true, appRole: true },
  });
  console.log("\nRemaining users:");
  console.log(JSON.stringify(after, null, 2));
}

main().finally(() => prisma.$disconnect());
