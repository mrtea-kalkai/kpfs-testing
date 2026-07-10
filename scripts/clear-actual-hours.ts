import { prisma } from "@/lib/prisma";

async function main() {
  const count = await prisma.actualHour.count();
  console.log(`Found ${count} records in actual_hours. Deleting...`);
  const result = await prisma.actualHour.deleteMany({});
  console.log(`Deleted ${result.count} records.`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
