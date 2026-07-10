import { prisma } from '../lib/prisma';
import * as fs from 'fs';
import * as path from 'path';

async function importBackup() {
  try {
    console.log('📦 Reading backup.sql file...');
    const backupPath = path.join(process.cwd(), 'backup.sql');
    const sqlContent = fs.readFileSync(backupPath, 'utf-8');
    
    console.log('🔄 Executing SQL backup...');
    console.log(`File size: ${(sqlContent.length / 1024 / 1024).toFixed(2)} MB`);
    
    // Execute the entire SQL file as a transaction
    await prisma.$executeRawUnsafe(sqlContent);
    
    console.log('✅ Backup imported successfully!');
    
    // Verify import
    console.log('\n📊 Verifying import...');
    const programCount = await prisma.program.count();
    const projectCount = await prisma.project.count();
    const teamCount = await prisma.team.count();
    const resourcePlanCount = await prisma.resourcePlan.count();
    const mitarbeiterCount = await prisma.mitarbeiter.count();
    const costCenterCount = await prisma.costCenter.count();
    
    console.log('=== Database State After Import ===');
    console.log(`Programs: ${programCount}`);
    console.log(`Projects: ${projectCount}`);
    console.log(`Teams: ${teamCount}`);
    console.log(`Resource Plans: ${resourcePlanCount}`);
    console.log(`Mitarbeiter: ${mitarbeiterCount}`);
    console.log(`Cost Centers: ${costCenterCount}`);
    console.log('===================================');
    
  } catch (error) {
    console.error('❌ Error importing backup:', error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

importBackup();
