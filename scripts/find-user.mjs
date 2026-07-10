import { PrismaClient } from "../app/generated/prisma/client/index.js";
const prisma = new PrismaClient();
const u = await prisma.user.findUnique({ where: { email: "kpfs_admin@testing.com" } });
console.log(JSON.stringify(u, null, 2));
await prisma.$disconnect();
