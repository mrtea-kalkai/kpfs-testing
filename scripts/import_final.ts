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
    
    console.log('🔄 Executing SQL import...');
    console.log(`File size: ${(sqlContent.length / 1024 / 1024).toFixed(2)} MB`);
    
    // Execute SQL
    const startTime = Date.now();
    await client.query(sqlContent);
    const duration = ((Date.now() - startTime) / 1000).toFixed(2);
    
    console.log(`✅ Backup imported successfully in ${duration}s!`);
    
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
    if (error.position) {
      console.error(`Position: ${error.position}`);
    }
  } finally {
    await client.end();
  }
}

importBackup();
