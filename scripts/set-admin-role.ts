import { PrismaClient } from "../app/generated/prisma/client";

const prisma = new PrismaClient();

async function main() {
  const updated = await prisma.user.update({
    where: { email: "kpfs_admin@testing.com" },
    data: { role: "admin" },
    select: { id: true, email: true, role: true, appRole: true },
  });
  console.log("Updated:", updated);
}

main().finally(() => prisma.$disconnect());
