import { Client } from 'pg';
import * as fs from 'fs';

async function importBackup() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    console.log('📦 Connecting to database...');
    await client.connect();
    
    console.log('📂 Reading backup.sql file...');
    const sqlContent = fs.readFileSync('backup.sql', 'utf-8');
    
    console.log('🔄 Executing SQL import...');
    console.log(`File size: ${(sqlContent.length / 1024 / 1024).toFixed(2)} MB`);
    
    // Execute the entire SQL as one transaction
    await client.query(sqlContent);
    
    console.log('✅ Backup imported successfully!');
    
    // Verify
    const programResult = await client.query('SELECT COUNT(*) FROM program');
    const projectResult = await client.query('SELECT COUNT(*) FROM project');
    const teamResult = await client.query('SELECT COUNT(*) FROM team');
    
    console.log('\n=== Database State After Import ===');
    console.log(`Programs: ${programResult.rows[0].count}`);
    console.log(`Projects: ${projectResult.rows[0].count}`);
    console.log(`Teams: ${teamResult.rows[0].count}`);
    console.log('===================================');
    
  } catch (error: any) {
    console.error('❌ Error importing backup:', error.message);
    throw error;
  } finally {
    await client.end();
  }
}

importBackup();
