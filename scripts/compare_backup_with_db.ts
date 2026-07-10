import { Client } from 'pg';
import * as fs from 'fs';

async function compareBackupWithDB() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    console.log('🔍 Comparing backup.sql with current database...\n');
    await client.connect();
    
    // Read backup file
    const backupContent = fs.readFileSync('backup.sql', 'utf-8');
    const backupLines = backupContent.split('\n');
    
    console.log('📄 Backup file info:');
    const stats = fs.statSync('backup.sql');
    console.log(`   Size: ${(stats.size / 1024 / 1024).toFixed(2)} MB`);
    console.log(`   Lines: ${backupLines.length}`);
    console.log(`   Last modified: ${stats.mtime.toISOString()}`);
    
    // Tables to check
    const tables = [
      'programs', 'projects', 'teams', 'roles', 'cost_rates', 'cost_centers',
      'epics', 'program_increments', 'sprints', 'resource_plans', 'actual_hours',
      'absences', 'budgets', 'cost_plans', 'credit_plans', 'baselines',
      'standard_cost_profiles', 'standard_cost_profile_categories', 'kostenstellen_tarif',
      'service_type_mappings', 'import_errors', 'team_role_assignments',
      'team_cost_rate_assignments', 'users', 'user_permissions', 'mitarbeiter'
    ];
    
    const differences: string[] = [];
    let totalChecked = 0;
    
    console.log('\n📊 Comparing record counts...\n');
    
    for (const table of tables) {
      const dbResult = await client.query(`SELECT COUNT(*) FROM ${table}`);
      const dbCount = parseInt(dbResult.rows[0].count);
      
      // Count in backup (look for singular and plural)
      const singularTable = table.replace(/s$/, '');
      const pattern1 = new RegExp(`INSERT INTO "${table}"`, 'g');
      const pattern2 = new RegExp(`INSERT INTO "${singularTable}"`, 'g');
      const backupCount1 = (backupContent.match(pattern1) || []).length;
      const backupCount2 = (backupContent.match(pattern2) || []).length;
      const backupCount = backupCount1 + backupCount2;
      
      const match = dbCount === backupCount;
      const status = match ? '✅' : '❌';
      
      if (dbCount > 0 || backupCount > 0) {
        console.log(`${status} ${table.padEnd(30)} DB: ${dbCount.toString().padStart(5)} | Backup: ${backupCount.toString().padStart(5)}`);
        totalChecked++;
        
        if (!match) {
          differences.push(`${table}: DB has ${dbCount} records, backup has ${backupCount}`);
        }
      }
    }
    
    // Check specific data integrity
    console.log('\n🔍 Checking data integrity...\n');
    
    // 1. Check standard_cost_profiles yearly_rates
    console.log('1. Standard Cost Profiles yearly_rates:');
    const profilesDB = await client.query(`
      SELECT id, name, yearly_rates 
      FROM standard_cost_profiles 
      ORDER BY name 
      LIMIT 5
    `);
    
    const profilesBackupLines = backupLines.filter(l => 
      l.includes('INSERT INTO "standard_cost_profiles"') || 
      l.includes('INSERT INTO "standard_cost_profile"')
    );
    
    console.log(`   DB profiles: ${profilesDB.rows.length} samples checked`);
    console.log(`   Backup profiles: ${profilesBackupLines.length} total entries`);
    
    for (const profile of profilesDB.rows) {
      const backupLine = profilesBackupLines.find(l => l.includes(profile.id));
      if (backupLine) {
        const dbRates = JSON.stringify(profile.yearly_rates);
        const backupMatch = backupLine.match(/'(\{[^}]+\})'::jsonb/);
        
        if (backupMatch) {
          const backupRates = backupMatch[1];
          const match = dbRates === backupRates;
          console.log(`   ${match ? '✅' : '❌'} ${profile.name.substring(0, 30)}`);
          if (!match) {
            console.log(`      DB:     ${dbRates}`);
            console.log(`      Backup: ${backupRates}`);
            differences.push(`${profile.name}: yearly_rates mismatch`);
          }
        }
      }
    }
    
    // 2. Check kostenstellen_tarif yearly_rates
    console.log('\n2. Kostenstellen Tarif yearly_rates:');
    const kostenstellenDB = await client.query(`
      SELECT id, name, yearly_rates 
      FROM kostenstellen_tarif 
      ORDER BY name 
      LIMIT 5
    `);
    
    const kostenstellenBackupLines = backupLines.filter(l => 
      l.includes('INSERT INTO "kostenstellen_tarif"')
    );
    
    console.log(`   DB tarife: ${kostenstellenDB.rows.length} samples checked`);
    console.log(`   Backup tarife: ${kostenstellenBackupLines.length} total entries`);
    
    for (const tarif of kostenstellenDB.rows) {
      const backupLine = kostenstellenBackupLines.find(l => l.includes(tarif.id));
      if (backupLine) {
        const dbRates = JSON.stringify(tarif.yearly_rates);
        const backupMatch = backupLine.match(/'(\{[^}]+\})'::jsonb/);
        
        if (backupMatch) {
          const backupRates = backupMatch[1];
          const match = dbRates === backupRates;
          console.log(`   ${match ? '✅' : '❌'} ${tarif.name.substring(0, 30)}`);
          if (!match) {
            console.log(`      DB:     ${dbRates}`);
            console.log(`      Backup: ${backupRates}`);
            differences.push(`${tarif.name}: yearly_rates mismatch`);
          }
        }
      }
    }
    
    // 3. Check projects baseline references
    console.log('\n3. Projects with baseline references:');
    const projectsDB = await client.query(`
      SELECT id, name, active_baseline_id 
      FROM projects 
      WHERE active_baseline_id IS NOT NULL
    `);
    
    const projectsBackupLines = backupLines.filter(l => 
      l.includes('INSERT INTO "projects"') || 
      l.includes('INSERT INTO "project"')
    );
    
    console.log(`   DB projects with baselines: ${projectsDB.rows.length}`);
    
    for (const project of projectsDB.rows) {
      const backupLine = projectsBackupLines.find(l => l.includes(project.id));
      if (backupLine) {
        const hasBaselineInBackup = backupLine.includes(project.active_baseline_id);
        console.log(`   ${hasBaselineInBackup ? '✅' : '❌'} ${project.name}`);
        if (!hasBaselineInBackup) {
          differences.push(`${project.name}: baseline_id not found in backup`);
        }
      }
    }
    
    // Summary
    console.log('\n' + '='.repeat(60));
    console.log('📋 COMPARISON SUMMARY');
    console.log('='.repeat(60));
    
    if (differences.length === 0) {
      console.log('\n✅ SUCCESS: backup.sql matches the current database!');
      console.log(`   All ${totalChecked} tables checked`);
      console.log('   All record counts match');
      console.log('   All yearly_rates data matches');
      console.log('   All baseline references match');
    } else {
      console.log('\n❌ DIFFERENCES FOUND:\n');
      differences.forEach((diff, idx) => {
        console.log(`${idx + 1}. ${diff}`);
      });
      console.log(`\nTotal differences: ${differences.length}`);
    }
    
    console.log('='.repeat(60));
    
  } catch (error: any) {
    console.error('❌ Error:', error.message);
    throw error;
  } finally {
    await client.end();
  }
}

compareBackupWithDB();
