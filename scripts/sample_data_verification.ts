import { Client } from 'pg';
import * as fs from 'fs';

async function sampleVerification() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    console.log('🔬 Sample Data Verification\n');
    await client.connect();
    
    const backupContent = fs.readFileSync('backup.sql', 'utf-8');
    
    // Test 1: Random standard_cost_profile
    console.log('1️⃣  Testing Standard Cost Profile (ICT-Architekt):');
    const profile = await client.query(`
      SELECT id, name, yearly_rates 
      FROM standard_cost_profiles 
      WHERE name = 'ICT-Architekt'
    `);
    
    if (profile.rows.length > 0) {
      const p = profile.rows[0];
      const dbData = JSON.stringify(p.yearly_rates);
      const backupLine = backupContent.split('\n').find(l => l.includes(p.id));
      
      if (backupLine) {
        const match = backupLine.match(/'(\{[^}]+\})'::jsonb/);
        if (match) {
          const backupData = match[1];
          const isMatch = dbData === backupData;
          
          console.log(`   Name: ${p.name}`);
          console.log(`   DB:     ${dbData}`);
          console.log(`   Backup: ${backupData}`);
          console.log(`   Status: ${isMatch ? '✅ Match' : '❌ Mismatch'}`);
        }
      }
    }
    
    // Test 2: Random kostenstellen_tarif
    console.log('\n2️⃣  Testing Kostenstellen Tarif (APMO):');
    const tarif = await client.query(`
      SELECT id, name, yearly_rates 
      FROM kostenstellen_tarif 
      WHERE name = 'APMO'
    `);
    
    if (tarif.rows.length > 0) {
      const t = tarif.rows[0];
      const dbData = JSON.stringify(t.yearly_rates);
      const backupLine = backupContent.split('\n').find(l => l.includes(t.id));
      
      if (backupLine) {
        const match = backupLine.match(/'(\{[^}]+\})'::jsonb/);
        if (match) {
          const backupData = match[1];
          const isMatch = dbData === backupData;
          
          console.log(`   Name: ${t.name}`);
          console.log(`   DB:     ${dbData}`);
          console.log(`   Backup: ${backupData}`);
          console.log(`   Status: ${isMatch ? '✅ Match' : '❌ Mismatch'}`);
        }
      }
    }
    
    // Test 3: Project with baseline
    console.log('\n3️⃣  Testing Project (KOP) with baseline:');
    const project = await client.query(`
      SELECT p.id, p.name, p.active_baseline_id, b.name as baseline_name
      FROM projects p
      LEFT JOIN baselines b ON p.active_baseline_id = b.id
      WHERE p.internal_id = 'KOP'
    `);
    
    if (project.rows.length > 0) {
      const proj = project.rows[0];
      const backupLine = backupContent.split('\n').find(l => 
        l.includes('INSERT INTO "projects"') && l.includes(proj.id)
      );
      
      if (backupLine) {
        const hasBaseline = backupLine.includes(proj.active_baseline_id);
        
        console.log(`   Project: ${proj.name}`);
        console.log(`   Baseline ID: ${proj.active_baseline_id}`);
        console.log(`   Baseline Name: ${proj.baseline_name}`);
        console.log(`   In Backup: ${hasBaseline ? '✅ Yes' : '❌ No'}`);
      }
    }
    
    // Test 4: Check mitarbeiter sample
    console.log('\n4️⃣  Testing Mitarbeiter (sample count):');
    const mitarbeiterCount = await client.query(`SELECT COUNT(*) FROM mitarbeiter`);
    const backupMitarbeiterCount = (backupContent.match(/INSERT INTO "mitarbeiter"/g) || []).length;
    
    console.log(`   DB Count: ${mitarbeiterCount.rows[0].count}`);
    console.log(`   Backup Count: ${backupMitarbeiterCount}`);
    console.log(`   Status: ${mitarbeiterCount.rows[0].count == backupMitarbeiterCount ? '✅ Match' : '❌ Mismatch'}`);
    
    console.log('\n' + '='.repeat(60));
    console.log('✅ Sample verification complete!');
    console.log('='.repeat(60));
    
  } catch (error: any) {
    console.error('❌ Error:', error.message);
    throw error;
  } finally {
    await client.end();
  }
}

sampleVerification();
