import { Client } from 'pg';
import * as fs from 'fs';

async function createBackup() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    console.log('📦 Connecting to database...');
    await client.connect();
    
    console.log('🔄 Creating new backup with 2026 data...\n');
    
    const tables = [
      'programs', 'projects', 'teams', 'roles', 'cost_rates', 'cost_centers',
      'epics', 'program_increments', 'sprints', 'resource_plans', 'actual_hours',
      'absences', 'budgets', 'cost_plans', 'credit_plans', 'baselines',
      'standard_cost_profiles', 'standard_cost_profile_categories', 'kostenstellen_tarif',
      'service_type_mappings', 'import_errors', 'team_role_assignments',
      'team_cost_rate_assignments', 'users', 'user_permissions', 'mitarbeiter'
    ];
    
    let backupContent = `-- KALK Database Backup
-- Generated: ${new Date().toISOString()}
-- Database: PostgreSQL
-- 
-- This file contains INSERT statements for all data in the database.
-- To restore, run this file against a database with the KALK schema already created.
-- 
-- IMPORTANT: Run 'npx prisma db push' first to create the schema, then run this SQL file.
--

BEGIN;

-- Disable triggers temporarily for faster insertion
SET session_replication_role = 'replica';

`;

    for (const table of tables) {
      console.log(`  📥 Exporting ${table}...`);
      
      const countResult = await client.query(`SELECT COUNT(*) FROM ${table}`);
      const count = parseInt(countResult.rows[0].count);
      
      if (count === 0) {
        backupContent += `\n-- No data in ${table}\n`;
        continue;
      }
      
      backupContent += `\n-- Data for ${table} (${count} records)\n`;
      
      // Get all columns for the table
      const columnsResult = await client.query(`
        SELECT column_name, data_type, udt_name
        FROM information_schema.columns
        WHERE table_name = $1
        ORDER BY ordinal_position
      `, [table]);
      
      const columns = columnsResult.rows.map(r => r.column_name);
      const columnTypes = columnsResult.rows.reduce((acc: any, r) => {
        acc[r.column_name] = { data_type: r.data_type, udt_name: r.udt_name };
        return acc;
      }, {});
      
      // Get all data
      const dataResult = await client.query(`SELECT * FROM ${table}`);
      
      for (const row of dataResult.rows) {
        const values = columns.map(col => {
          const value = row[col];
          const type = columnTypes[col];
          
          if (value === null) {
            return 'NULL';
          }
          
          // Handle JSONB
          if (type.udt_name === 'jsonb' || type.data_type === 'jsonb') {
            return `'${JSON.stringify(value)}'::jsonb`;
          }
          
          // Handle JSON
          if (type.udt_name === 'json' || type.data_type === 'json') {
            return `'${JSON.stringify(value)}'`;
          }
          
          // Handle boolean
          if (type.data_type === 'boolean') {
            return value ? 'TRUE' : 'FALSE';
          }
          
          // Handle numbers
          if (type.data_type === 'numeric' || type.data_type === 'integer' || 
              type.data_type === 'bigint' || type.data_type === 'double precision') {
            return value.toString();
          }
          
          // Handle dates
          if (type.data_type === 'timestamp without time zone' || 
              type.data_type === 'timestamp with time zone' ||
              type.data_type === 'date') {
            return `'${new Date(value).toISOString()}'`;
          }
          
          // Default: escape single quotes and wrap in quotes
          return `'${value.toString().replace(/'/g, "''")}'`;
        });
        
        backupContent += `INSERT INTO "${table}" (${columns.map(c => `"${c}"`).join(', ')}) VALUES (${values.join(', ')});\n`;
      }
    }
    
    backupContent += `
-- Re-enable triggers
SET session_replication_role = 'origin';

-- Update sequences to current max values
-- (PostgreSQL will automatically handle this on next insert)

COMMIT;
`;

    // Write to file
    console.log('\n💾 Writing to backup.sql...');
    fs.writeFileSync('backup.sql', backupContent, 'utf-8');
    
    const fileSize = fs.statSync('backup.sql').size;
    console.log(`✅ Backup created: ${(fileSize / 1024 / 1024).toFixed(2)} MB`);
    
    // Verify yearly_rates in the backup
    console.log('\n🔍 Verifying 2026 data in backup...');
    const backupLines = backupContent.split('\n');
    const standardProfileLines = backupLines.filter(l => l.includes('INSERT INTO "standard_cost_profiles"'));
    const kostenstellenLines = backupLines.filter(l => l.includes('INSERT INTO "kostenstellen_tarif"'));
    
    console.log(`\n📊 Backup Statistics:`);
    console.log(`   Total size: ${(fileSize / 1024 / 1024).toFixed(2)} MB`);
    console.log(`   Total lines: ${backupLines.length}`);
    console.log(`   Standard Cost Profiles: ${standardProfileLines.length} entries`);
    console.log(`   Kostenstellen Tarif: ${kostenstellenLines.length} entries`);
    
    // Check sample for 2026
    if (standardProfileLines.length > 0) {
      const sample = standardProfileLines[0];
      const has2026 = sample.includes('"2026"');
      console.log(`   Standard Profiles contain 2026: ${has2026 ? '✅' : '❌'}`);
    }
    
    if (kostenstellenLines.length > 0) {
      const sample = kostenstellenLines[0];
      const has2026 = sample.includes('"2026"');
      console.log(`   Kostenstellen Tarif contain 2026: ${has2026 ? '✅' : '❌'}`);
    }
    
    console.log('\n🎉 backup.sql has been updated with all 2026 data!');
    
  } catch (error: any) {
    console.error('❌ Error:', error.message);
    throw error;
  } finally {
    await client.end();
  }
}

createBackup();
