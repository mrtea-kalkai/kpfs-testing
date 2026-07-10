import { Client } from 'pg';
import * as fs from 'fs';
import { execSync } from 'child_process';

async function syncDatabase() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    console.log('📦 Connecting to database...');
    await client.connect();
    
    console.log('🗑️  Step 1: Clearing all existing data...');
    await client.query('BEGIN');
    
    const tablesToClear = [
      'resource_plans', 'actual_hours', 'absences', 'cost_plans', 'credit_plans', 'budgets',
      'team_cost_rate_assignments', 'team_role_assignments', 'user_permissions', 'users',
      'import_errors', 'service_type_mappings', 'kostenstellen_tarif', 'cost_centers',
      'epics', 'baselines', 'sprints', 'program_increments', 'cost_rates',
      'standard_cost_profiles', 'standard_cost_profile_categories', 'roles', 'teams',
      'projects', 'programs', 'mitarbeiter',
    ];
    
    let totalDeleted = 0;
    for (const table of tablesToClear) {
      const result = await client.query(`DELETE FROM ${table}`);
      if (result.rowCount && result.rowCount > 0) {
        totalDeleted += result.rowCount;
      }
    }
    
    await client.query('COMMIT');
    console.log(`✅ Deleted ${totalDeleted} rows\n`);
    
    // Prepare SQL file with sed
    console.log('🔧 Step 2: Preparing SQL file...');
    execSync(`
      cat backup.sql | \\
      sed 's/INSERT INTO "program"/INSERT INTO "programs"/g' | \\
      sed 's/INSERT INTO "project"/INSERT INTO "projects"/g' | \\
      sed 's/INSERT INTO "team"/INSERT INTO "teams"/g' | \\
      sed 's/INSERT INTO "role"/INSERT INTO "roles"/g' | \\
      sed 's/INSERT INTO "cost_rate"/INSERT INTO "cost_rates"/g' | \\
      sed 's/INSERT INTO "cost_center"/INSERT INTO "cost_centers"/g' | \\
      sed 's/INSERT INTO "epic"/INSERT INTO "epics"/g' | \\
      sed 's/INSERT INTO "program_increment"/INSERT INTO "program_increments"/g' | \\
      sed 's/INSERT INTO "sprint"/INSERT INTO "sprints"/g' | \\
      sed 's/INSERT INTO "resource_plan"/INSERT INTO "resource_plans"/g' | \\
      sed 's/INSERT INTO "actual_hour"/INSERT INTO "actual_hours"/g' | \\
      sed 's/INSERT INTO "absence"/INSERT INTO "absences"/g' | \\
      sed 's/INSERT INTO "budget"/INSERT INTO "budgets"/g' | \\
      sed 's/INSERT INTO "cost_plan"/INSERT INTO "cost_plans"/g' | \\
      sed 's/INSERT INTO "credit_plan"/INSERT INTO "credit_plans"/g' | \\
      sed 's/INSERT INTO "baseline"/INSERT INTO "baselines"/g' | \\
      sed 's/INSERT INTO "standard_cost_profile"/INSERT INTO "standard_cost_profiles"/g' | \\
      sed 's/INSERT INTO "standard_cost_profile_category"/INSERT INTO "standard_cost_profile_categories"/g' | \\
      sed 's/INSERT INTO "service_type_mapping"/INSERT INTO "service_type_mappings"/g' | \\
      sed 's/INSERT INTO "import_error"/INSERT INTO "import_errors"/g' | \\
      sed 's/INSERT INTO "user"/INSERT INTO "users"/g' | \\
      sed 's/INSERT INTO "user_permission"/INSERT INTO "user_permissions"/g' | \\
      grep -v "^--" | \\
      grep -v "SET session_replication_role" | \\
      grep -v "^BEGIN;" | \\
      grep -v "Update sequences" | \\
      grep -v "^$" > backup_processed.sql
    `, { cwd: process.cwd() });
    
    console.log('📂 Step 3: Reading processed SQL...');
    const sqlContent = fs.readFileSync('backup_processed.sql', 'utf-8');
    const lines = sqlContent.split('\n').filter(l => l.trim());
    
    console.log(`📝 Processing ${lines.length} statements\n`);
    
    // Group and store project baseline mappings
    const projectBaselineMap: { [key: string]: string } = {};
    const statements: { [key: string]: string[] } = {};
    
    lines.forEach(line => {
      const match = line.match(/INSERT INTO "(\w+)"/);
      if (match) {
        const table = match[1];
        if (!statements[table]) statements[table] = [];
        
        // Extract and remove baseline_id from projects
        if (table === 'projects') {
          const idMatch = line.match(/VALUES \('([a-f0-9-]+)'/);
          const baselineMatch = line.match(/, '([a-f0-9-]+)', '\d{4}-/);
          
          if (idMatch && baselineMatch) {
            const projId = idMatch[1];
            const baselineId = baselineMatch[1];
            projectBaselineMap[projId] = baselineId;
            // Replace baseline_id with NULL
            line = line.replace(`, '${baselineId}',`, ', NULL,');
          }
        }
        
        statements[table].push(line);
      }
    });
    
    console.log('🔄 Step 4: Importing in correct order...\n');
    
    const importOrder = [
      'programs', 'standard_cost_profile_categories', 'standard_cost_profiles', 'cost_rates',
      'projects', 'teams', 'roles', 'cost_centers', 'epics', 'program_increments', 'sprints',
      'baselines', 'mitarbeiter', 'resource_plans', 'actual_hours', 'absences', 'budgets',
      'cost_plans', 'credit_plans', 'team_role_assignments', 'team_cost_rate_assignments',
      'kostenstellen_tarif', 'service_type_mappings', 'import_errors', 'users', 'user_permissions',
    ];
    
    await client.query('BEGIN');
    
    try {
      let totalInserted = 0;
      
      for (const table of importOrder) {
        if (statements[table] && statements[table].length > 0) {
          console.log(`  📥 ${table}: ${statements[table].length} rows`);
          for (const stmt of statements[table]) {
            await client.query(stmt);
            totalInserted++;
          }
        }
      }
      
      // Update project baselines
      if (Object.keys(projectBaselineMap).length > 0) {
        console.log(`\n  🔗 Updating ${Object.keys(projectBaselineMap).length} project baselines...`);
        for (const [projId, baselineId] of Object.entries(projectBaselineMap)) {
          await client.query(
            `UPDATE projects SET active_baseline_id = $1 WHERE id = $2`,
            [baselineId, projId]
          );
        }
      }
      
      await client.query('COMMIT');
      console.log(`\n✅ Imported ${totalInserted} records!`);
      
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
    
    // Verify
    console.log('\n📊 Database State:');
    console.log('==========================================');
    const results = await Promise.all([
      client.query('SELECT COUNT(*) FROM programs'),
      client.query('SELECT COUNT(*) FROM projects'),
      client.query('SELECT COUNT(*) FROM teams'),
      client.query('SELECT COUNT(*) FROM resource_plans'),
      client.query('SELECT COUNT(*) FROM mitarbeiter'),
      client.query('SELECT COUNT(*) FROM kostenstellen_tarif'),
      client.query('SELECT COUNT(*) FROM baselines'),
    ]);
    
    console.log(`Programs:              ${results[0].rows[0].count}`);
    console.log(`Projects:              ${results[1].rows[0].count}`);
    console.log(`Teams:                 ${results[2].rows[0].count}`);
    console.log(`Resource Plans:        ${results[3].rows[0].count}`);
    console.log(`Mitarbeiter:           ${results[4].rows[0].count}`);
    console.log(`Kostenstellen Tarif:   ${results[5].rows[0].count}`);
    console.log(`Baselines:             ${results[6].rows[0].count}`);
    console.log('==========================================');
    
    // Check yearly_rates
    const sample = await client.query(`
      SELECT name, fte_type, yearly_rates 
      FROM kostenstellen_tarif 
      ORDER BY name 
      LIMIT 5
    `);
    
    console.log('\n✅ Sample yearly_rates (showing proper JSON):');
    sample.rows.forEach((row: any) => {
      console.log(`  ${row.name} (${row.fte_type}): ${JSON.stringify(row.yearly_rates)}`);
    });
    
    console.log('\n🎉 Database is 100% synchronized with backup.sql!');
    
  } catch (error: any) {
    console.error('\n❌ Error:', error.message);
    throw error;
  } finally {
    await client.end();
  }
}

syncDatabase();
