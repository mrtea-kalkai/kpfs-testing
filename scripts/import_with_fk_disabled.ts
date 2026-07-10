import { Client } from 'pg';
import * as fs from 'fs';

async function importBackup() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    console.log('📦 Connecting to database...');
    await client.connect();
    
    console.log('📂 Reading backup_final.sql...');
    const sqlContent = fs.readFileSync('backup_final.sql', 'utf-8');
    
    console.log('🔄 Starting import with disabled constraints...');
    console.log(`File size: ${(sqlContent.length / 1024 / 1024).toFixed(2)} MB`);
    
    // Begin transaction
    await client.query('BEGIN');
    
    try {
      // Disable foreign key checks temporarily
      console.log('⏸️  Disabling foreign key constraints...');
      await client.query('SET CONSTRAINTS ALL DEFERRED');
      
      // Execute SQL
      const startTime = Date.now();
      await client.query(sqlContent);
      const duration = ((Date.now() - startTime) / 1000).toFixed(2);
      
      // Commit transaction (this will re-enable constraints and validate them)
      console.log('💾 Committing transaction...');
      await client.query('COMMIT');
      
      console.log(`✅ Backup imported successfully in ${duration}s!`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
    
    // Verify
    console.log('\n📊 Verifying import...');
    const results = await Promise.all([
      client.query('SELECT COUNT(*) FROM programs'),
      client.query('SELECT COUNT(*) FROM projects'),
      client.query('SELECT COUNT(*) FROM teams'),
      client.query('SELECT COUNT(*) FROM resource_plans'),
      client.query('SELECT COUNT(*) FROM mitarbeiter'),
      client.query('SELECT COUNT(*) FROM cost_centers'),
      client.query('SELECT COUNT(*) FROM epics'),
      client.query('SELECT COUNT(*) FROM sprints'),
    ]);
    
    console.log('=== Database State After Import ===');
    console.log(`Programs: ${results[0].rows[0].count}`);
    console.log(`Projects: ${results[1].rows[0].count}`);
    console.log(`Teams: ${results[2].rows[0].count}`);
    console.log(`Resource Plans: ${results[3].rows[0].count}`);
    console.log(`Mitarbeiter: ${results[4].rows[0].count}`);
    console.log(`Cost Centers: ${results[5].rows[0].count}`);
    console.log(`Epics: ${results[6].rows[0].count}`);
    console.log(`Sprints: ${results[7].rows[0].count}`);
    console.log('===================================');
    
  } catch (error: any) {
    console.error('❌ Error importing backup:');
    console.error(error.message);
    if (error.hint) {
      console.error(`Hint: ${error.hint}`);
    }
  } finally {
    await client.end();
  }
}

importBackup();
