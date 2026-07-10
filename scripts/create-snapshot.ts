/**
 * Create Database Snapshot
 * 
 * This script creates a JSON snapshot of all resource plans and related data.
 * Useful for creating backups before running reset scripts.
 * 
 * Usage:
 *   npx tsx scripts/create-snapshot.ts
 */

import { PrismaClient } from "@/app/generated/prisma/client";
import * as fs from "fs";
import * as path from "path";

const prisma = new PrismaClient();

async function createSnapshot() {
  console.log("📸 Creating Database Snapshot...\n");

  try {
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const snapshotDir = path.join(process.cwd(), "snapshots");
    
    // Create snapshots directory if it doesn't exist
    if (!fs.existsSync(snapshotDir)) {
      fs.mkdirSync(snapshotDir, { recursive: true });
    }

    const snapshotFile = path.join(snapshotDir, `snapshot-${timestamp}.json`);

    console.log("📊 Fetching data...");

    // Fetch all data
    const [
      programs,
      projects,
      teams,
      roles,
      costRates,
      costCenters,
      standardCostProfiles,
      epics,
      mitarbeiter,
      sprints,
      programIncrements,
      resourcePlans,
      costPlans,
      budgets,
      baselines,
    ] = await Promise.all([
      prisma.program.findMany(),
      prisma.project.findMany(),
      prisma.team.findMany(),
      prisma.role.findMany(),
      prisma.costRate.findMany(),
      prisma.costCenter.findMany(),
      prisma.standardCostProfile.findMany(),
      prisma.epic.findMany(),
      prisma.mitarbeiter.findMany(),
      prisma.sprint.findMany(),
      prisma.programIncrement.findMany(),
      prisma.resourcePlan.findMany(),
      prisma.costPlan.findMany(),
      prisma.budget.findMany(),
      prisma.baseline.findMany(),
    ]);

    const snapshot = {
      timestamp: new Date().toISOString(),
      counts: {
        programs: programs.length,
        projects: projects.length,
        teams: teams.length,
        roles: roles.length,
        costRates: costRates.length,
        costCenters: costCenters.length,
        standardCostProfiles: standardCostProfiles.length,
        epics: epics.length,
        mitarbeiter: mitarbeiter.length,
        sprints: sprints.length,
        programIncrements: programIncrements.length,
        resourcePlans: resourcePlans.length,
        costPlans: costPlans.length,
        budgets: budgets.length,
        baselines: baselines.length,
      },
      data: {
        programs,
        projects,
        teams,
        roles,
        costRates,
        costCenters,
        standardCostProfiles,
        epics,
        mitarbeiter,
        sprints,
        programIncrements,
        resourcePlans,
        costPlans,
        budgets,
        baselines,
      },
    };

    // Write to file
    fs.writeFileSync(snapshotFile, JSON.stringify(snapshot, null, 2));

    console.log("\n✅ Snapshot Created Successfully!");
    console.log(`📁 File: ${snapshotFile}`);
    console.log("\n📊 Snapshot Contents:");
    Object.entries(snapshot.counts).forEach(([key, count]) => {
      console.log(`   - ${key}: ${count}`);
    });

    const fileSizeKB = (fs.statSync(snapshotFile).size / 1024).toFixed(2);
    console.log(`\n💾 File Size: ${fileSizeKB} KB\n`);
  } catch (error) {
    console.error("\n❌ Error creating snapshot:", error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

// Run the script
createSnapshot()
  .then(() => {
    process.exit(0);
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
