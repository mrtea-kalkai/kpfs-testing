import { PrismaClient } from "../app/generated/prisma/client";
const prisma = new PrismaClient();
async function main() {
  const all = await prisma.user.findMany({
    select: { id: true, email: true, fullName: true, keycloakSub: true, appRole: true, role: true },
  });
  console.log(JSON.stringify(all, null, 2));
}
main().finally(() => prisma.$disconnect());
