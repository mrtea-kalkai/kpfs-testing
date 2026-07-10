import { Client } from 'pg';

async function checkTables() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    await client.connect();
    
    const result = await client.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      ORDER BY table_name
    `);
    
    console.log('Tables in database:');
    result.rows.forEach((row: any) => {
      console.log(`  - ${row.table_name}`);
    });
    console.log(`\nTotal tables: ${result.rows.length}`);
    
  } finally {
    await client.end();
  }
}

checkTables();
