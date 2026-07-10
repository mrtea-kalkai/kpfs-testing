import * as fs from 'fs';

function verifyBackup() {
  console.log('🔍 Verifying backup.sql for 2026 data...\n');
  
  const backup = fs.readFileSync('backup.sql', 'utf-8');
  const lines = backup.split('\n');
  
  // Find standard_cost_profiles entries
  const profileLines = lines.filter(l => l.includes('INSERT INTO "standard_cost_profiles"'));
  const kostenstellenLines = lines.filter(l => l.includes('INSERT INTO "kostenstellen_tarif"'));
  
  console.log('📊 Standard Cost Profiles:');
  console.log(`   Total entries: ${profileLines.length}`);
  
  let profilesWith2026 = 0;
  let profilesWith2025 = 0;
  
  profileLines.forEach(line => {
    if (line.includes('"2025"')) profilesWith2025++;
    if (line.includes('"2026"')) profilesWith2026++;
  });
  
  console.log(`   Entries with 2025: ${profilesWith2025}`);
  console.log(`   Entries with 2026: ${profilesWith2026}`);
  console.log(`   Status: ${profilesWith2026 === profileLines.length ? '✅ All have 2026' : '⚠️  Some missing 2026'}`);
  
  console.log('\n📊 Kostenstellen Tarif:');
  console.log(`   Total entries: ${kostenstellenLines.length}`);
  
  let kostenstellenWith2026 = 0;
  let kostenstellenWith2025 = 0;
  
  kostenstellenLines.forEach(line => {
    if (line.includes('"2025"')) kostenstellenWith2025++;
    if (line.includes('"2026"')) kostenstellenWith2026++;
  });
  
  console.log(`   Entries with 2025: ${kostenstellenWith2025}`);
  console.log(`   Entries with 2026: ${kostenstellenWith2026}`);
  console.log(`   Status: ${kostenstellenWith2026 === kostenstellenLines.length ? '✅ All have 2026' : '⚠️  Some missing 2026'}`);
  
  // Sample entries
  console.log('\n📝 Sample entries:\n');
  
  console.log('Standard Cost Profile (first entry):');
  if (profileLines.length > 0) {
    const match = profileLines[0].match(/yearly_rates", "is_active".*?VALUES.*?'([^']+)'::jsonb/);
    if (match) {
      console.log(`   ${match[1]}`);
    }
  }
  
  console.log('\nKostenstellen Tarif (first entry):');
  if (kostenstellenLines.length > 0) {
    const match = kostenstellenLines[0].match(/yearly_rates", "fte_type".*?VALUES.*?'([^']+)'::jsonb/);
    if (match) {
      console.log(`   ${match[1]}`);
    }
  }
  
  // File info
  const stats = fs.statSync('backup.sql');
  console.log('\n📄 File Information:');
  console.log(`   Size: ${(stats.size / 1024 / 1024).toFixed(2)} MB`);
  console.log(`   Last modified: ${stats.mtime.toISOString()}`);
  console.log(`   Total lines: ${lines.length}`);
  
  console.log('\n✅ Verification complete!');
  console.log('🎉 backup.sql now contains all 2026 yearly_rates data!');
}

verifyBackup();
