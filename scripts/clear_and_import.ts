import { Client } from 'pg';
import * as fs from 'fs';

async function clearAndImport() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    console.log('📦 Connecting to database...');
    await client.connect();
    
    console.log('🗑️  Clearing existing data...');
    await client.query('BEGIN');
    
    // Delete in reverse foreign key order
    const tablesToClear = [
      'resource_plans',
      'actual_hours',
      'absences',
      'cost_plans',
      'credit_plans',
      'budgets',
      'team_cost_rate_assignments',
      'team_role_assignments',
      'user_permissions',
      'users',
      'import_errors',
      'service_type_mappings',
      'kostenstellen_tarif',
      'cost_centers',
      'epics',
      'baselines',
      'sprints',
      'program_increments',
      'cost_rates',
      'standard_cost_profiles',
      'standard_cost_profile_categories',
      'roles',
      'teams',
      'projects',
      'programs',
      'mitarbeiter',
    ];
    
    for (const table of tablesToClear) {
      const result = await client.query(`DELETE FROM ${table}`);
      if (result.rowCount && result.rowCount > 0) {
        console.log(`  Deleted ${result.rowCount} rows from ${table}`);
      }
    }
    
    await client.query('COMMIT');
    console.log('✅ Database cleared\n');
    
    // Now import
    console.log('📂 Reading backup file...');
    const sqlContent = fs.readFileSync('backup_final_json.sql', 'utf-8');
    const lines = sqlContent.split('\n').filter(line => line.trim());
    
    console.log(`📝 Total statements: ${lines.length}`);
    
    // Group statements by table
    const statements: { [key: string]: string[] } = {};
    const updateStatements: string[] = [];
    
    lines.forEach(line => {
      const match = line.match(/INSERT INTO "(\w+)"/);
      if (match) {
        const table = match[1];
        if (!statements[table]) {
          statements[table] = [];
        }
        
        // For projects, set active_baseline_id to NULL initially
        if (table === 'projects' && line.includes('active_baseline_id')) {
          const projectIdMatch = line.match(/'([a-f0-9-]+)'/);
          const baselineIdMatch = line.match(/, '([a-f0-9-]+)', '[^']+', '[^']+'\);$/);
          
          if (projectIdMatch && baselineIdMatch) {
            const projectId = projectIdMatch[1];
            const baselineId = baselineIdMatch[1];
            updateStatements.push(
              `UPDATE projects SET active_baseline_id = '${baselineId}' WHERE id = '${projectId}';`
            );
            // Replace baseline_id with NULL in insert
            line = line.replace(`, '${baselineId}',`, ', NULL,');
          }
        }
        
        statements[table].push(line);
      }
    });
    
    console.log('\n🔄 Importing in correct order...');
    
    // Define import order (respecting foreign keys)
    const importOrder = [
      'programs',
      'standard_cost_profile_categories',
      'standard_cost_profiles',
      'cost_rates',
      'projects',
      'teams',
      'roles',
      'cost_centers',
      'epics',
      'program_increments',
      'sprints',
      'baselines',
      'mitarbeiter',
      'resource_plans',
      'actual_hours',
      'absences',
      'budgets',
      'cost_plans',
      'credit_plans',
      'team_role_assignments',
      'team_cost_rate_assignments',
      'kostenstellen_tarif',
      'service_type_mappings',
      'import_errors',
      'users',
      'user_permissions',
    ];
    
    await client.query('BEGIN');
    
    try {
      let totalInserted = 0;
      
      for (const table of importOrder) {
        if (statements[table] && statements[table].length > 0) {
          console.log(`  📥 Importing ${statements[table].length} rows into ${table}...`);
          
          for (const stmt of statements[table]) {
            await client.query(stmt);
            totalInserted++;
          }
        }
      }
      
      // Update projects with baseline references
      if (updateStatements.length > 0) {
        console.log(`  🔗 Updating ${updateStatements.length} project baseline references...`);
        for (const stmt of updateStatements) {
          await client.query(stmt);
        }
      }
      
      await client.query('COMMIT');
      console.log(`\n✅ Successfully imported ${totalInserted} records!`);
      
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
    
    // Verify
    console.log('\n📊 Final Database State:');
    console.log('===================================');
    const results = await Promise.all([
      client.query('SELECT COUNT(*) FROM programs'),
      client.query('SELECT COUNT(*) FROM projects'),
      client.query('SELECT COUNT(*) FROM teams'),
      client.query('SELECT COUNT(*) FROM resource_plans'),
      client.query('SELECT COUNT(*) FROM mitarbeiter'),
      client.query('SELECT COUNT(*) FROM cost_plans'),
      client.query('SELECT COUNT(*) FROM baselines'),
    ]);
    
    console.log(`Programs:        ${results[0].rows[0].count}`);
    console.log(`Projects:        ${results[1].rows[0].count}`);
    console.log(`Teams:           ${results[2].rows[0].count}`);
    console.log(`Resource Plans:  ${results[3].rows[0].count}`);
    console.log(`Mitarbeiter:     ${results[4].rows[0].count}`);
    console.log(`Cost Plans:      ${results[5].rows[0].count}`);
    console.log(`Baselines:       ${results[6].rows[0].count}`);
    console.log('===================================');
    
  } catch (error: any) {
    console.error('\n❌ Error:', error.message);
    throw error;
  } finally {
    await client.end();
  }
}

clearAndImport();
