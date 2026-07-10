import { prisma } from '../lib/prisma';

async function checkDatabase() {
  try {
    const programCount = await prisma.program.count();
    const projectCount = await prisma.project.count();
    const teamCount = await prisma.team.count();
    const resourcePlanCount = await prisma.resourcePlan.count();
    
    console.log('=== Current Database State ===');
    console.log(`Programs: ${programCount}`);
    console.log(`Projects: ${projectCount}`);
    console.log(`Teams: ${teamCount}`);
    console.log(`Resource Plans: ${resourcePlanCount}`);
    console.log('==============================');
  } catch (error) {
    console.error('Error checking database:', error);
  } finally {
    await prisma.$disconnect();
  }
}

checkDatabase();
