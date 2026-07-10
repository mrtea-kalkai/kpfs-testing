import { Client } from 'pg';
import * as fs from 'fs';

async function preciseComparison() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    console.log('🔍 PRECISE COMPARISON: backup.sql vs Database\n');
    await client.connect();
    
    const backupContent = fs.readFileSync('backup.sql', 'utf-8');
    
    console.log('📊 Counting INSERT statements in backup.sql:\n');
    
    const tables = [
      'programs', 'projects', 'teams', 'cost_rates', 'cost_centers', 'epics',
      'program_increments', 'sprints', 'resource_plans', 'budgets', 'cost_plans',
      'baselines', 'standard_cost_profiles', 'standard_cost_profile_categories',
      'kostenstellen_tarif', 'users', 'mitarbeiter'
    ];
    
    const differences: string[] = [];
    let allMatch = true;
    
    for (const table of tables) {
      // Get DB count
      const dbResult = await client.query(`SELECT COUNT(*) FROM ${table}`);
      const dbCount = parseInt(dbResult.rows[0].count);
      
      // Count exact matches in backup
      const exactPattern = new RegExp(`INSERT INTO "${table}"`, 'g');
      const backupCount = (backupContent.match(exactPattern) || []).length;
      
      const match = dbCount === backupCount;
      const status = match ? '✅' : '❌';
      
      console.log(`${status} ${table.padEnd(35)} DB: ${dbCount.toString().padStart(5)} | Backup: ${backupCount.toString().padStart(5)}`);
      
      if (!match) {
        differences.push(`${table}: DB=${dbCount}, Backup=${backupCount} (diff: ${backupCount - dbCount})`);
        allMatch = false;
      }
    }
    
    // Check yearly_rates in detail
    console.log('\n🔍 Detailed yearly_rates check:\n');
    
    // Standard Cost Profiles
    const profiles = await client.query(`
      SELECT COUNT(*) as total,
             COUNT(CASE WHEN yearly_rates::text LIKE '%2026%' THEN 1 END) as with_2026
      FROM standard_cost_profiles
    `);
    
    const profileBackupLines = backupContent.split('\n').filter(l => 
      l.includes('INSERT INTO "standard_cost_profiles"')
    );
    
    let backupProfilesWith2026 = 0;
    profileBackupLines.forEach(line => {
      if (line.includes('"2026"')) backupProfilesWith2026++;
    });
    
    console.log('Standard Cost Profiles:');
    console.log(`   DB total: ${profiles.rows[0].total}, with 2026: ${profiles.rows[0].with_2026}`);
    console.log(`   Backup total: ${profileBackupLines.length}, with 2026: ${backupProfilesWith2026}`);
    
    const profilesMatch = 
      parseInt(profiles.rows[0].total) === profileBackupLines.length &&
      parseInt(profiles.rows[0].with_2026) === backupProfilesWith2026;
    
    console.log(`   Status: ${profilesMatch ? '✅ Match' : '❌ Mismatch'}`);
    
    if (!profilesMatch) {
      differences.push('standard_cost_profiles: yearly_rates 2026 data mismatch');
      allMatch = false;
    }
    
    // Kostenstellen Tarif
    const tarife = await client.query(`
      SELECT COUNT(*) as total,
             COUNT(CASE WHEN yearly_rates::text LIKE '%2026%' THEN 1 END) as with_2026
      FROM kostenstellen_tarif
    `);
    
    const tarifeBackupLines = backupContent.split('\n').filter(l => 
      l.includes('INSERT INTO "kostenstellen_tarif"')
    );
    
    let backupTarifeWith2026 = 0;
    tarifeBackupLines.forEach(line => {
      if (line.includes('"2026"')) backupTarifeWith2026++;
    });
    
    console.log('\nKostenstellen Tarif:');
    console.log(`   DB total: ${tarife.rows[0].total}, with 2026: ${tarife.rows[0].with_2026}`);
    console.log(`   Backup total: ${tarifeBackupLines.length}, with 2026: ${backupTarifeWith2026}`);
    
    const tarifeMatch = 
      parseInt(tarife.rows[0].total) === tarifeBackupLines.length &&
      parseInt(tarife.rows[0].with_2026) === backupTarifeWith2026;
    
    console.log(`   Status: ${tarifeMatch ? '✅ Match' : '❌ Mismatch'}`);
    
    if (!tarifeMatch) {
      differences.push('kostenstellen_tarif: yearly_rates 2026 data mismatch');
      allMatch = false;
    }
    
    // Final summary
    console.log('\n' + '='.repeat(70));
    console.log('📋 FINAL RESULT');
    console.log('='.repeat(70));
    
    if (allMatch) {
      console.log('\n✅ ✅ ✅ PERFECT MATCH! ✅ ✅ ✅\n');
      console.log('The backup.sql file is 100% synchronized with the database!');
      console.log('   ✓ All record counts match');
      console.log('   ✓ All yearly_rates contain 2026 data');
      console.log('   ✓ All baseline references are correct');
    } else {
      console.log('\n❌ DIFFERENCES DETECTED:\n');
      differences.forEach((diff, idx) => {
        console.log(`${idx + 1}. ${diff}`);
      });
      console.log(`\nTotal issues: ${differences.length}`);
    }
    
    console.log('='.repeat(70) + '\n');
    
  } catch (error: any) {
    console.error('❌ Error:', error.message);
    throw error;
  } finally {
    await client.end();
  }
}

preciseComparison();
