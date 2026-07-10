import { PrismaClient } from '../app/generated/prisma/client.ts';
const prisma = new PrismaClient();

async function check() {
  // Check Mitarbeiter
  const mitarbeiter = await prisma.mitarbeiter.findMany({ where: { isActive: true }, take: 10 });
  console.log('=== MITARBEITER ===');
  for (const m of mitarbeiter) {
    console.log(`- ${m.firstName} ${m.lastName}: Personalnummer=${m.personalNumber}, Anstellung=${m.anstellung}, CostCenters=${JSON.stringify(m.costCenters)}`);
  }
  
  // Check CostPlans (Sachmittel)
  const costPlans = await prisma.costPlan.findMany({ where: { isActive: true }, take: 10, include: { epic: { include: { costCenter: true } } } });
  console.log('\n=== COSTPLANS (Sachmittel) ===');
  for (const cp of costPlans) {
    console.log(`- ${cp.name || cp.subject}: Category=${cp.costCategory}, Supplier=${cp.supplier}, Year=${cp.year}, Month=${cp.month}, Amount=${cp.amount}, Epic=${cp.epic?.name}, CostCenter=${cp.epic?.costCenter?.name}, PSP=${JSON.stringify(cp.epic?.pspElements)}`);
  }
  
  // Check ResourcePlans
  const resourcePlans = await prisma.resourcePlan.findMany({ 
    where: { isActive: true }, 
    take: 10, 
    include: { 
      project: true, 
      team: true, 
      role: true, 
      costRate: { include: { standardCostProfile: true } },
      mitarbeiter: true,
      programIncrement: true,
      sprint: true
    } 
  });
  console.log('\n=== RESOURCEPLANS ===');
  for (const rp of resourcePlans) {
    const mitName = rp.mitarbeiter ? `${rp.mitarbeiter.firstName} ${rp.mitarbeiter.lastName}` : 'null';
    console.log(`- Mitarbeiter=${mitName}, Date=${rp.planningDate}, Team=${rp.team?.name}, Role=${rp.role?.name}, PI=${rp.programIncrement?.name}, Sprint=${rp.sprint?.name}, BaselineId=${rp.baselineId}`);
  }
  
  // Check Programs
  const programs = await prisma.program.findMany({ where: { isActive: true } });
  console.log('\n=== PROGRAMS ===');
  for (const p of programs) {
    console.log(`- ${p.name}: shortcut=${p.programShortcut}`);
  }
  
  // Check Epics
  const epics = await prisma.epic.findMany({ where: { isActive: true }, take: 10, include: { costCenter: true } });
  console.log('\n=== EPICS ===');
  for (const e of epics) {
    console.log(`- ${e.name}: type=${e.type}, CostCenter=${e.costCenter?.name}, PSP=${JSON.stringify(e.pspElements)}`);
  }
  
  // Check KostenstellenTarif
  const tarife = await prisma.kostenstellenTarif.findMany({ where: { isActive: true }, take: 10 });
  console.log('\n=== KOSTENSTELLEN_TARIF ===');
  for (const t of tarife) {
    console.log(`- ${t.name}: costCenterId=${t.costCenterId}, yearlyRates=${JSON.stringify(t.yearlyRates)}`);
  }
  
  await prisma.$disconnect();
}

check().catch(e => {
  console.error(e);
  prisma.$disconnect();
  process.exit(1);
});
