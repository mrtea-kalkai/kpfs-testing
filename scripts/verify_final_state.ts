import { prisma } from '../lib/prisma';
import * as fs from 'fs';

async function verifyFinalState() {
  try {
    console.log('\n' + '='.repeat(70));
    console.log('📋 FINAL STATE VERIFICATION');
    console.log('='.repeat(70) + '\n');
    
    // Check database
    console.log('1️⃣  Database State:');
    const dbCounts = {
      teamCostRateAssignments: await prisma.teamCostRateAssignment.count(),
      teams: await prisma.team.count(),
      costRates: await prisma.costRate.count(),
    };
    
    console.log(`   Teams: ${dbCounts.teams}`);
    console.log(`   Cost Rates: ${dbCounts.costRates}`);
    console.log(`   Team Cost Rate Assignments: ${dbCounts.teamCostRateAssignments}`);
    
    // Check backup
    console.log('\n2️⃣  Backup File:');
    const backup = fs.readFileSync('backup.sql', 'utf-8');
    const stats = fs.statSync('backup.sql');
    const backupAssignments = (backup.match(/INSERT INTO "team_cost_rate_assignments"/g) || []).length;
    
    console.log(`   Size: ${(stats.size / 1024 / 1024).toFixed(2)} MB`);
    console.log(`   Team Cost Rate Assignments: ${backupAssignments}`);
    
    // Compare
    console.log('\n3️⃣  Comparison:');
    const match = dbCounts.teamCostRateAssignments === backupAssignments;
    console.log(`   DB vs Backup: ${match ? '✅ Match' : '❌ Mismatch'}`);
    console.log(`   DB: ${dbCounts.teamCostRateAssignments}, Backup: ${backupAssignments}`);
    
    // Show team details
    console.log('\n4️⃣  Team Assignment Details:\n');
    const teams = await prisma.team.findMany({
      include: {
        _count: {
          select: { teamCostRateAssignments: true }
        }
      },
      orderBy: { name: 'asc' }
    });
    
    teams.forEach(team => {
      console.log(`   ${team.name}: ${team._count.teamCostRateAssignments} assignments`);
    });
    
    console.log('\n' + '='.repeat(70));
    if (match) {
      console.log('✅ ✅ ✅ PERFECT! Database and backup are synchronized! ✅ ✅ ✅');
    } else {
      console.log('❌ WARNING: Database and backup do not match!');
    }
    console.log('='.repeat(70) + '\n');
    
  } finally {
    await prisma.$disconnect();
  }
}

verifyFinalState();
