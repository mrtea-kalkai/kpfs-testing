import { prisma } from '../lib/prisma';

async function showDetails() {
  try {
    const program = await prisma.program.findFirst({
      include: {
        projects: {
          select: {
            name: true,
            internalId: true,
            status: true,
          }
        },
        teams: {
          select: {
            name: true,
          }
        }
      }
    });
    
    if (program) {
      console.log('\n=== Program Details ===');
      console.log(`Name: ${program.name}`);
      console.log(`Shortcut: ${program.programShortcut}`);
      console.log(`Status: ${program.status}`);
      console.log(`\nProjects (${program.projects.length}):`);
      program.projects.forEach(p => {
        console.log(`  - ${p.internalId}: ${p.name} (${p.status})`);
      });
      console.log(`\nTeams (${program.teams.length}):`);
      program.teams.forEach(t => {
        console.log(`  - ${t.name}`);
      });
    }
    
    const mitarbeiterCount = await prisma.mitarbeiter.count();
    const costPlanCount = await prisma.costPlan.count();
    
    console.log(`\nMitarbeiter: ${mitarbeiterCount}`);
    console.log(`Cost Plans: ${costPlanCount}`);
    console.log('======================\n');
    
  } finally {
    await prisma.$disconnect();
  }
}

showDetails();
