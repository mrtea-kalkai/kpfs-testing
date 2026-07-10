/**
 * Interactive Reset Resource Plans with Confirmation
 * 
 * This script provides an interactive prompt before deleting resource plans.
 * 
 * Usage:
 *   npx tsx scripts/reset-resource-plans-interactive.ts
 */

import { PrismaClient } from "@/app/generated/prisma/client";
import * as readline from "readline";

const prisma = new PrismaClient();

function askQuestion(query: string): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) =>
    rl.question(query, (answer) => {
      rl.close();
      resolve(answer);
    })
  );
}

async function resetResourcePlans() {
  console.log("🧹 Resource Plans Reset Tool\n");

  try {
    // Get current counts
    const [
      resourcePlansCount,
      programsCount,
      projectsCount,
      teamsCount,
    ] = await Promise.all([
      prisma.resourcePlan.count(),
      prisma.program.count(),
      prisma.project.count(),
      prisma.team.count(),
    ]);

    console.log("📊 Current Database State:");
    console.log(`   - Resource Plans: ${resourcePlansCount}`);
    console.log(`   - Programs: ${programsCount}`);
    console.log(`   - Projects: ${projectsCount}`);
    console.log(`   - Teams: ${teamsCount}`);

    if (resourcePlansCount === 0) {
      console.log("\n✅ No resource plans to delete. Database is already clean.");
      return;
    }

    console.log("\n⚠️  WARNING:");
    console.log(`   This will DELETE ${resourcePlansCount} resource plans!`);
    console.log("   Configuration data will be PRESERVED.");
    
    const answer = await askQuestion("\n❓ Do you want to proceed? (yes/no): ");

    if (answer.toLowerCase() !== "yes" && answer.toLowerCase() !== "y") {
      console.log("\n❌ Operation cancelled.");
      return;
    }

    console.log("\n🗑️  Deleting resource plans...");

    // Delete all resource plans
    const deleteResult = await prisma.resourcePlan.deleteMany({});
    console.log(`✅ Deleted ${deleteResult.count} resource plans`);

    // Verify deletion
    const countAfter = await prisma.resourcePlan.count();
    console.log(`📊 Remaining resource plans: ${countAfter}`);

    console.log("\n✅ Reset Complete! Your database is ready for E2E testing.\n");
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
