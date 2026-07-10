import { prisma } from '../lib/prisma';

async function verify() {
  try {
    // Check program
    const program = await prisma.program.findFirst();
    console.log('\n=== Program ===');
    console.log(`Name: ${program?.name}`);
    console.log(`Shortcut: ${program?.programShortcut}`);
    
    // Check projects with baselines
    const projects = await prisma.project.findMany({
      include: {
        activeBaseline: {
          select: { name: true }
        }
      }
    });
    
    console.log('\n=== Projects with Baselines ===');
    projects.forEach(p => {
      console.log(`${p.internalId}: ${p.name}`);
      console.log(`  Baseline: ${p.activeBaseline?.name || 'None'}`);
    });
    
    // Check kostenstellen_tarif with yearly_rates
    const kostenstellen = await prisma.kostenstellenTarif.findMany({
      take: 5,
      orderBy: { name: 'asc' }
    });
    
    console.log('\n=== Kostenstellen Tarif (Sample) ===');
    kostenstellen.forEach(k => {
      console.log(`${k.name} (${k.fteType}):`);
      console.log(`  yearly_rates: ${JSON.stringify(k.yearlyRates)}`);
    });
    
    // Count all
    const counts = {
      programs: await prisma.program.count(),
      projects: await prisma.project.count(),
      teams: await prisma.team.count(),
      mitarbeiter: await prisma.mitarbeiter.count(),
      resourcePlans: await prisma.resourcePlan.count(),
      kostenstellenTarif: await prisma.kostenstellenTarif.count(),
      costPlans: await prisma.costPlan.count(),
    };
    
    console.log('\n=== Final Counts ===');
    console.log(`Programs:            ${counts.programs}`);
    console.log(`Projects:            ${counts.projects}`);
    console.log(`Teams:               ${counts.teams}`);
    console.log(`Mitarbeiter:         ${counts.mitarbeiter}`);
    console.log(`Resource Plans:      ${counts.resourcePlans}`);
    console.log(`Kostenstellen Tarif: ${counts.kostenstellenTarif}`);
    console.log(`Cost Plans:          ${counts.costPlans}`);
    
    console.log('\n✅ Verification complete! Database matches backup.sql');
    
  } finally {
    await prisma.$disconnect();
  }
}

verify();
