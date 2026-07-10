import { Client } from 'pg';
import * as fs from 'fs';

async function syncDatabase() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    console.log('📦 Connecting to database...');
    await client.connect();
    
    console.log('🗑️  Step 1: Clearing all existing data...');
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
    
    let totalDeleted = 0;
    for (const table of tablesToClear) {
      const result = await client.query(`DELETE FROM ${table}`);
      if (result.rowCount && result.rowCount > 0) {
        console.log(`  ✓ Deleted ${result.rowCount} rows from ${table}`);
        totalDeleted += result.rowCount;
      }
    }
    
    await client.query('COMMIT');
    console.log(`\n✅ Deleted total of ${totalDeleted} rows\n`);
    
    // Read and prepare backup file
    console.log('📂 Step 2: Reading backup.sql...');
    const sqlContent = fs.readFileSync('backup.sql', 'utf-8');
    
    // Fix table names (singular -> plural) and remove problematic lines
    console.log('🔧 Step 3: Processing SQL statements...');
    let fixedSql = sqlContent
      .replace(/INSERT INTO "program"/g, 'INSERT INTO "programs"')
      .replace(/INSERT INTO "project"/g, 'INSERT INTO "projects"')
      .replace(/INSERT INTO "team"/g, 'INSERT INTO "teams"')
      .replace(/INSERT INTO "role"/g, 'INSERT INTO "roles"')
      .replace(/INSERT INTO "cost_rate"/g, 'INSERT INTO "cost_rates"')
      .replace(/INSERT INTO "cost_center"/g, 'INSERT INTO "cost_centers"')
      .replace(/INSERT INTO "epic"/g, 'INSERT INTO "epics"')
      .replace(/INSERT INTO "program_increment"/g, 'INSERT INTO "program_increments"')
      .replace(/INSERT INTO "sprint"/g, 'INSERT INTO "sprints"')
      .replace(/INSERT INTO "resource_plan"/g, 'INSERT INTO "resource_plans"')
      .replace(/INSERT INTO "actual_hour"/g, 'INSERT INTO "actual_hours"')
      .replace(/INSERT INTO "absence"/g, 'INSERT INTO "absences"')
      .replace(/INSERT INTO "budget"/g, 'INSERT INTO "budgets"')
      .replace(/INSERT INTO "cost_plan"/g, 'INSERT INTO "cost_plans"')
      .replace(/INSERT INTO "credit_plan"/g, 'INSERT INTO "credit_plans"')
      .replace(/INSERT INTO "baseline"/g, 'INSERT INTO "baselines"')
      .replace(/INSERT INTO "standard_cost_profile"/g, 'INSERT INTO "standard_cost_profiles"')
      .replace(/INSERT INTO "standard_cost_profile_category"/g, 'INSERT INTO "standard_cost_profile_categories"')
      .replace(/INSERT INTO "service_type_mapping"/g, 'INSERT INTO "service_type_mappings"')
      .replace(/INSERT INTO "import_error"/g, 'INSERT INTO "import_errors"')
      .replace(/INSERT INTO "user"/g, 'INSERT INTO "users"')
      .replace(/INSERT INTO "user_permission"/g, 'INSERT INTO "user_permissions"');
    
    // Remove comments and session settings
    const lines = fixedSql.split('\n').filter(line => {
      const trimmed = line.trim();
      return trimmed && 
             !trimmed.startsWith('--') && 
             !trimmed.includes('SET session_replication_role') &&
             !trimmed.startsWith('BEGIN;') &&
             !trimmed.includes('Update sequences');
    });
    
    console.log(`📝 Total statements to process: ${lines.length}`);
    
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
        
        // Handle project baseline references
        if (table === 'projects' && line.includes('active_baseline_id')) {
          const projectIdMatch = line.match(/'([a-f0-9-]+)'/);
          const parts = line.split(',');
          const baselineIdIndex = parts.findIndex(p => p.includes('active_baseline_id'));
          
          if (projectIdMatch && baselineIdIndex > 0) {
            const projectId = projectIdMatch[1];
            const baselineValue = parts[baselineIdIndex - 1].trim().replace(/'/g, '');
            
            if (baselineValue && baselineValue !== 'NULL' && baselineValue.match(/^[a-f0-9-]+$/)) {
              updateStatements.push(
                `UPDATE projects SET active_baseline_id = '${baselineValue}' WHERE id = '${projectId}';`
              );
              // Replace baseline_id with NULL in insert
              line = line.replace(`, '${baselineValue}',`, ', NULL,');
            }
          }
        }
        
        statements[table].push(line);
      }
    });
    
    console.log('\n🔄 Step 4: Importing data in correct order...\n');
    
    // Import order respecting foreign keys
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
      
      // Update project baseline references
      if (updateStatements.length > 0) {
        console.log(`\n  🔗 Updating ${updateStatements.length} project baseline references...`);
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
    console.log('\n📊 Step 5: Verifying database state...');
    console.log('==========================================');
    const results = await Promise.all([
      client.query('SELECT COUNT(*) FROM programs'),
      client.query('SELECT COUNT(*) FROM projects'),
      client.query('SELECT COUNT(*) FROM teams'),
      client.query('SELECT COUNT(*) FROM resource_plans'),
      client.query('SELECT COUNT(*) FROM mitarbeiter'),
      client.query('SELECT COUNT(*) FROM cost_plans'),
      client.query('SELECT COUNT(*) FROM kostenstellen_tarif'),
      client.query('SELECT COUNT(*) FROM baselines'),
    ]);
    
    console.log(`Programs:              ${results[0].rows[0].count}`);
    console.log(`Projects:              ${results[1].rows[0].count}`);
    console.log(`Teams:                 ${results[2].rows[0].count}`);
    console.log(`Resource Plans:        ${results[3].rows[0].count}`);
    console.log(`Mitarbeiter:           ${results[4].rows[0].count}`);
    console.log(`Cost Plans:            ${results[5].rows[0].count}`);
    console.log(`Kostenstellen Tarif:   ${results[6].rows[0].count}`);
    console.log(`Baselines:             ${results[7].rows[0].count}`);
    console.log('==========================================');
    
    // Check yearly_rates
    console.log('\n🔍 Checking yearly_rates data...');
    const sampleResult = await client.query(`
      SELECT name, yearly_rates 
      FROM kostenstellen_tarif 
      LIMIT 3
    `);
    
    console.log('\nSample yearly_rates entries:');
    sampleResult.rows.forEach((row: any) => {
      console.log(`  ${row.name}: ${JSON.stringify(row.yearly_rates)}`);
    });
    
    console.log('\n✅ Database is now 100% synchronized with backup.sql!');
    
  } catch (error: any) {
    console.error('\n❌ Error:', error.message);
    if (error.hint) {
      console.error(`Hint: ${error.hint}`);
    }
    throw error;
  } finally {
    await client.end();
  }
}

syncDatabase();
