/**
 * Example: Custom Test Data Setup
 * 
 * This example shows how to create a custom test data setup script
 * that resets resource plans and optionally seeds specific test data.
 * 
 * Usage:
 *   npx tsx scripts/examples/setup-test-data.ts
 */

import { PrismaClient } from "@/app/generated/prisma/client";

const prisma = new PrismaClient();

async function setupTestData() {
  console.log("🧪 Setting up test data...\n");

  try {
    // Step 1: Reset resource plans to clean state
    console.log("📋 Step 1: Resetting resource plans...");
    const deleteResult = await prisma.resourcePlan.deleteMany({});
    console.log(`✅ Deleted ${deleteResult.count} resource plans\n`);

    // Step 2: Verify configuration exists
    console.log("📋 Step 2: Verifying configuration...");
    const [programs, projects, teams, roles, costRates] = await Promise.all([
      prisma.program.findMany({ where: { isActive: true } }),
      prisma.project.findMany({ where: { isActive: true } }),
      prisma.team.findMany({ where: { isActive: true } }),
      prisma.role.findMany({ where: { isActive: true } }),
      prisma.costRate.findMany({ where: { isActive: true } }),
    ]);

    console.log(`   - Active Programs: ${programs.length}`);
    console.log(`   - Active Projects: ${projects.length}`);
    console.log(`   - Active Teams: ${teams.length}`);
    console.log(`   - Active Roles: ${roles.length}`);
    console.log(`   - Active Cost Rates: ${costRates.length}\n`);

    if (programs.length === 0 || projects.length === 0 || teams.length === 0) {
      throw new Error("Missing required configuration data!");
    }

    // Step 3: (Optional) Create sample test resource plans
    console.log("📋 Step 3: Creating sample test data...");
    
    // Example: Create one resource plan for testing
    // Uncomment if you want to seed test data
    /*
    if (programs[0] && projects[0] && teams[0] && roles[0] && costRates[0]) {
      const testPlan = await prisma.resourcePlan.create({
        data: {
          programId: programs[0].id,
          projectId: projects[0].id,
          teamId: teams[0].id,
          roleId: roles[0].id,
          costRateId: costRates[0].id,
          utilizationPercentage: 80,
          planningLevel: "detailed",
          fteType: "intern",
          isActive: true,
        },
      });
      console.log(`✅ Created test resource plan: ${testPlan.id}\n`);
    }
    */
    console.log("   (Skipped - uncomment code to create sample data)\n");

    // Step 4: Summary
    console.log("✅ Test data setup complete!");
    console.log("\n📊 Ready for testing:");
    console.log("   - Clean resource plans: Ready ✓");
    console.log("   - Configuration data: Verified ✓");
    console.log("   - Test environment: Clean ✓\n");

  } catch (error) {
    console.error("\n❌ Error setting up test data:", error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

// Run the script
setupTestData()
  .then(() => {
    process.exit(0);
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
