/**
 * Reset Resource Plans to Clean State
 * 
 * This script deletes all resource plans from the database while preserving
 * all configuration data (programs, projects, teams, roles, cost rates, etc.)
 * 
 * Perfect for E2E testing with a clean starting point.
 * 
 * Usage:
 *   npx tsx scripts/reset-resource-plans.ts
 */

import { PrismaClient } from "@/app/generated/prisma/client";

const prisma = new PrismaClient();

async function resetResourcePlans() {
  console.log("🧹 Starting Resource Plans Reset...\n");

  try {
    // Get count before deletion
    const countBefore = await prisma.resourcePlan.count();
    console.log(`📊 Current resource plans: ${countBefore}`);

    if (countBefore === 0) {
      console.log("✅ No resource plans to delete. Database is already clean.");
      return;
    }

    // Confirm deletion
    console.log("\n⚠️  WARNING: This will delete ALL resource plans!");
    console.log("   Configuration data (programs, projects, teams, etc.) will be preserved.");
    console.log("\n   Proceeding with deletion...\n");

    // Delete all resource plans
    const deleteResult = await prisma.resourcePlan.deleteMany({});
    console.log(`✅ Deleted ${deleteResult.count} resource plans`);

    // Verify deletion
    const countAfter = await prisma.resourcePlan.count();
    console.log(`📊 Remaining resource plans: ${countAfter}`);

    // Show preserved data summary
    console.log("\n📋 Preserved Configuration Data:");
    const [
      programsCount,
      projectsCount,
      teamsCount,
      rolesCount,
      costRatesCount,
      costCentersCount,
      epicsCount,
      mitarbeiterCount,
      sprintsCount,
      pisCount,
    ] = await Promise.all([
      prisma.program.count(),
      prisma.project.count(),
      prisma.team.count(),
      prisma.role.count(),
      prisma.costRate.count(),
      prisma.costCenter.count(),
      prisma.epic.count(),
      prisma.mitarbeiter.count(),
      prisma.sprint.count(),
      prisma.programIncrement.count(),
    ]);

    console.log(`   - Programs: ${programsCount}`);
    console.log(`   - Projects: ${projectsCount}`);
    console.log(`   - Teams: ${teamsCount}`);
    console.log(`   - Roles: ${rolesCount}`);
    console.log(`   - Cost Rates: ${costRatesCount}`);
    console.log(`   - Cost Centers: ${costCentersCount}`);
    console.log(`   - Epics: ${epicsCount}`);
    console.log(`   - Mitarbeiter: ${mitarbeiterCount}`);
    console.log(`   - Sprints: ${sprintsCount}`);
    console.log(`   - Program Increments: ${pisCount}`);

    console.log("\n✅ Resource Plans Reset Complete!");
    console.log("   Your configuration is ready for E2E testing.\n");
  } catch (error) {
    console.error("\n❌ Error during reset:", error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

// Run the script
resetResourcePlans()
  .then(() => {
    process.exit(0);
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
