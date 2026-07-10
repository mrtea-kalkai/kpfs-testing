import { Client } from 'pg';

async function addAssignments() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    console.log('📦 Connecting to database...');
    await client.connect();
    
    console.log('🔍 Checking current team_cost_rate_assignments...');
    const currentCount = await client.query('SELECT COUNT(*) FROM team_cost_rate_assignments');
    console.log(`   Current count: ${currentCount.rows[0].count}\n`);
    
    // The SQL statements (fixing table name from singular to plural)
    const assignments = [
      `INSERT INTO "team_cost_rate_assignments" ("id", "team_id", "cost_rate_id", "program_id", "is_active", "created_date", "updated_date") VALUES ('071d16e1-fdda-4dec-bb4f-020970a561fa', 'ebbeace9-feab-4bf5-bc72-5f0f16d37e48', 'd05f09b2-bed6-479a-9149-b44218483761', 'c17f1946-499d-4271-aff7-952a7e3a5aa9', TRUE, '2025-11-21T23:33:55.753Z', '2025-11-21T23:33:55.753Z');`,
      `INSERT INTO "team_cost_rate_assignments" ("id", "team_id", "cost_rate_id", "program_id", "is_active", "created_date", "updated_date") VALUES ('3c1aa099-4b5c-4d33-a11f-43cc248a8ed4', '949513e6-eeca-4da2-90cf-066edb0130f6', 'f590c707-9c0b-410f-9b82-bd6937aae3aa', 'c17f1946-499d-4271-aff7-952a7e3a5aa9', TRUE, '2025-11-21T23:34:07.835Z', '2025-11-21T23:34:07.835Z');`,
      `INSERT INTO "team_cost_rate_assignments" ("id", "team_id", "cost_rate_id", "program_id", "is_active", "created_date", "updated_date") VALUES ('971ebe56-9116-49a2-bac6-8cae4c7bb24d', '9335115b-376f-454e-a696-3c4e309bfc55', 'd05f09b2-bed6-479a-9149-b44218483761', 'c17f1946-499d-4271-aff7-952a7e3a5aa9', TRUE, '2025-11-21T23:34:23.313Z', '2025-11-21T23:34:23.313Z');`,
      `INSERT INTO "team_cost_rate_assignments" ("id", "team_id", "cost_rate_id", "program_id", "is_active", "created_date", "updated_date") VALUES ('a38a59d3-ec3c-4708-9ee3-0eada80ee7f2', 'b1545c4e-9fc0-4c34-bbaa-8e94c4293adb', 'cc11ba0c-4bfb-40f2-8a04-c281c15395f0', 'c17f1946-499d-4271-aff7-952a7e3a5aa9', TRUE, '2025-11-21T23:34:29.950Z', '2025-11-21T23:34:29.950Z');`,
      `INSERT INTO "team_cost_rate_assignments" ("id", "team_id", "cost_rate_id", "program_id", "is_active", "created_date", "updated_date") VALUES ('1c413f0b-813b-4a8e-9256-b74fd232fe5a', 'b1545c4e-9fc0-4c34-bbaa-8e94c4293adb', 'b5b66d91-bff4-42d0-9433-6aa38697bc4b', 'c17f1946-499d-4271-aff7-952a7e3a5aa9', TRUE, '2025-11-21T23:34:42.266Z', '2025-11-21T23:34:42.266Z');`,
      `INSERT INTO "team_cost_rate_assignments" ("id", "team_id", "cost_rate_id", "program_id", "is_active", "created_date", "updated_date") VALUES ('5b668341-9472-44fb-b625-cceb65da5fbb', 'b1545c4e-9fc0-4c34-bbaa-8e94c4293adb', '109e7c8d-bee1-4384-8837-47a070cdf4d6', 'c17f1946-499d-4271-aff7-952a7e3a5aa9', TRUE, '2025-11-21T23:34:49.890Z', '2025-11-21T23:34:49.890Z');`,
      `INSERT INTO "team_cost_rate_assignments" ("id", "team_id", "cost_rate_id", "program_id", "is_active", "created_date", "updated_date") VALUES ('2d55c905-e6e2-48f0-9c4e-d1d6f1d5511c', 'b1545c4e-9fc0-4c34-bbaa-8e94c4293adb', '3ada9805-a260-48f5-aa5c-891374bbef41', 'c17f1946-499d-4271-aff7-952a7e3a5aa9', TRUE, '2025-11-21T23:34:57.226Z', '2025-11-21T23:34:57.226Z');`,
      `INSERT INTO "team_cost_rate_assignments" ("id", "team_id", "cost_rate_id", "program_id", "is_active", "created_date", "updated_date") VALUES ('83f1e1ad-e747-4ef7-9a4e-394af0a42902', '949513e6-eeca-4da2-90cf-066edb0130f6', '3ada9805-a260-48f5-aa5c-891374bbef41', 'c17f1946-499d-4271-aff7-952a7e3a5aa9', TRUE, '2025-11-21T23:35:01.622Z', '2025-11-21T23:35:01.622Z');`,
      `INSERT INTO "team_cost_rate_assignments" ("id", "team_id", "cost_rate_id", "program_id", "is_active", "created_date", "updated_date") VALUES ('89e50709-ac22-4e3a-8509-d9012cea093f', '949513e6-eeca-4da2-90cf-066edb0130f6', '40f8133a-a770-4bdd-a8ed-8da05a25fc92', 'c17f1946-499d-4271-aff7-952a7e3a5aa9', TRUE, '2025-11-24T15:18:45.685Z', '2025-11-24T15:18:45.685Z');`
    ];
    
    console.log('📥 Inserting team cost rate assignments...\n');
    
    await client.query('BEGIN');
    
    try {
      let inserted = 0;
      let skipped = 0;
      
      for (const sql of assignments) {
        try {
          await client.query(sql);
          inserted++;
          console.log(`   ✅ Inserted assignment ${inserted}`);
        } catch (error: any) {
          if (error.code === '23505') { // Duplicate key
            skipped++;
            console.log(`   ⏭️  Skipped (already exists) ${skipped}`);
          } else {
            throw error;
          }
        }
      }
      
      await client.query('COMMIT');
      
      console.log('\n' + '='.repeat(50));
      console.log(`✅ Inserted: ${inserted} assignments`);
      console.log(`⏭️  Skipped: ${skipped} assignments (duplicates)`);
      console.log('='.repeat(50));
      
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
    
    // Verify
    const newCount = await client.query('SELECT COUNT(*) FROM team_cost_rate_assignments');
    console.log(`\n📊 New total count: ${newCount.rows[0].count}`);
    
    // Show details
    console.log('\n📋 Verifying assignments by team:\n');
    const teamSummary = await client.query(`
      SELECT 
        t.name as team_name,
        COUNT(tcra.id) as assignment_count
      FROM teams t
      LEFT JOIN team_cost_rate_assignments tcra ON t.id = tcra.team_id
      GROUP BY t.id, t.name
      ORDER BY t.name
    `);
    
    teamSummary.rows.forEach((row: any) => {
      console.log(`   ${row.team_name}: ${row.assignment_count} cost rate assignments`);
    });
    
    console.log('\n✅ Team cost rate assignments added successfully!');
    
  } catch (error: any) {
    console.error('❌ Error:', error.message);
    if (error.code) {
      console.error(`   Error code: ${error.code}`);
    }
    throw error;
  } finally {
    await client.end();
  }
}

addAssignments();
