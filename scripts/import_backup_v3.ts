import { Client } from 'pg';
import * as fs from 'fs';

async function importBackup() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    console.log('📦 Connecting to database...');
    await client.connect();
    
    console.log('📂 Reading cleaned backup file...');
    const sqlContent = fs.readFileSync('backup_clean.sql', 'utf-8');
    
    console.log('🔄 Executing SQL import...');
    console.log(`File size: ${(sqlContent.length / 1024 / 1024).toFixed(2)} MB`);
    console.log(`Lines: ${sqlContent.split('\n').length}`);
    
    // Begin transaction
    await client.query('BEGIN');
    
    try {
      // Execute the SQL
      await client.query(sqlContent);
      
      // Commit transaction
      await client.query('COMMIT');
      
      console.log('✅ Backup imported successfully!');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
    
    // Verify
    const programResult = await client.query('SELECT COUNT(*) FROM program');
    const projectResult = await client.query('SELECT COUNT(*) FROM project');
    const teamResult = await client.query('SELECT COUNT(*) FROM team');
    const resourcePlanResult = await client.query('SELECT COUNT(*) FROM resource_plan');
    const mitarbeiterResult = await client.query('SELECT COUNT(*) FROM mitarbeiter');
    
    console.log('\n=== Database State After Import ===');
    console.log(`Programs: ${programResult.rows[0].count}`);
    console.log(`Projects: ${projectResult.rows[0].count}`);
    console.log(`Teams: ${teamResult.rows[0].count}`);
    console.log(`Resource Plans: ${resourcePlanResult.rows[0].count}`);
    console.log(`Mitarbeiter: ${mitarbeiterResult.rows[0].count}`);
    console.log('===================================');
    
  } catch (error: any) {
    console.error('❌ Error importing backup:', error.message);
    throw error;
  } finally {
    await client.end();
  }
}

importBackup();
