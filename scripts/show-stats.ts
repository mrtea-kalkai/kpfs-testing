/**
 * Show Database Statistics (Read-Only)
 * 
 * This script shows the current state of the database without making any changes.
 * Safe to run at any time.
 * 
 * Usage:
 *   npm run db:stats
 *   or
 *   npx tsx scripts/show-stats.ts
 */

import { PrismaClient } from "@/app/generated/prisma/client";

const prisma = new PrismaClient();

async function showStats() {
  console.log("📊 Database Statistics\n");

  try {
    console.log("⏳ Fetching data counts...\n");

    const [
      programsCount,
      projectsCount,
      teamsCount,
      rolesCount,
      costRatesCount,
      costCentersCount,
      standardCostProfilesCount,
      epicsCount,
      mitarbeiterCount,
      sprintsCount,
      pisCount,
      resourcePlansCount,
      costPlansCount,
      budgetsCount,
      baselinesCount,
    ] = await Promise.all([
      prisma.program.count(),
      prisma.project.count(),
      prisma.team.count(),
      prisma.role.count(),
      prisma.costRate.count(),
      prisma.costCenter.count(),
      prisma.standardCostProfile.count(),
      prisma.epic.count(),
      prisma.mitarbeiter.count(),
      prisma.sprint.count(),
      prisma.programIncrement.count(),
      prisma.resourcePlan.count(),
      prisma.costPlan.count(),
      prisma.budget.count(),
      prisma.baseline.count(),
    ]);

    console.log("📋 Configuration Data:");
    console.log(`   - Programs: ${programsCount}`);
    console.log(`   - Projects: ${projectsCount}`);
    console.log(`   - Teams: ${teamsCount}`);
    console.log(`   - Roles: ${rolesCount}`);
    console.log(`   - Cost Rates: ${costRatesCount}`);
    console.log(`   - Cost Centers: ${costCentersCount}`);
    console.log(`   - Standard Cost Profiles: ${standardCostProfilesCount}`);
    console.log(`   - Epics: ${epicsCount}`);
    console.log(`   - Mitarbeiter: ${mitarbeiterCount}`);
    console.log(`   - Sprints: ${sprintsCount}`);
    console.log(`   - Program Increments: ${pisCount}`);

    console.log("\n💰 Planning Data:");
    console.log(`   - Resource Plans: ${resourcePlansCount}`);
    console.log(`   - Cost Plans: ${costPlansCount}`);
    console.log(`   - Budgets: ${budgetsCount}`);

    console.log("\n📸 Snapshot Data:");
    console.log(`   - Baselines: ${baselinesCount}`);

    const totalRecords = programsCount + projectsCount + teamsCount + rolesCount +
      costRatesCount + costCentersCount + standardCostProfilesCount + epicsCount +
      mitarbeiterCount + sprintsCount + pisCount + resourcePlansCount +
      costPlansCount + budgetsCount + baselinesCount;

    console.log(`\n📊 Total Records: ${totalRecords}`);

    // Show planning data status
    if (resourcePlansCount === 0) {
      console.log("\n✅ No resource plans - Ready for E2E testing!");
    } else {
      console.log(`\n⚠️  ${resourcePlansCount} resource plans exist`);
      console.log("   Run 'npm run db:reset-plans' to clear for E2E testing");
    }

    console.log();
  } catch (error) {
    console.error("\n❌ Error fetching statistics:", error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

// Run the script
showStats()
  .then(() => {
    process.exit(0);
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
