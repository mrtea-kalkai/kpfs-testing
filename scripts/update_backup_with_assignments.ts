import { Client } from 'pg';
import * as fs from 'fs';

async function updateBackup() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    console.log('📦 Creating updated backup...\n');
    await client.connect();
    
    // Read current backup
    const oldBackup = fs.readFileSync('backup.sql', 'utf-8');
    const oldLines = oldBackup.split('\n');
    
    // Find the position to insert team_cost_rate_assignments
    let insertPosition = -1;
    for (let i = 0; i < oldLines.length; i++) {
      if (oldLines[i].includes('-- No data in team_cost_rate_assignments') ||
          oldLines[i].includes('-- Data for team_cost_rate_assignments')) {
        insertPosition = i;
        break;
      }
    }
    
    // Get the new assignments
    const assignments = await client.query(`
      SELECT * FROM team_cost_rate_assignments ORDER BY created_date
    `);
    
    console.log(`Found ${assignments.rows.length} team cost rate assignments`);
    
    // Build new lines
    const newAssignmentLines = [
      '',
      `-- Data for team_cost_rate_assignments (${assignments.rows.length} records)`
    ];
    
    for (const row of assignments.rows) {
      const values = [
        `'${row.id}'`,
        `'${row.team_id}'`,
        `'${row.cost_rate_id}'`,
        `'${row.program_id}'`,
        row.is_active ? 'TRUE' : 'FALSE',
        `'${new Date(row.created_date).toISOString()}'`,
        `'${new Date(row.updated_date).toISOString()}'`
      ];
      
      newAssignmentLines.push(
        `INSERT INTO "team_cost_rate_assignments" ("id", "team_id", "cost_rate_id", "program_id", "is_active", "created_date", "updated_date") VALUES (${values.join(', ')});`
      );
    }
    
    // Replace or insert the lines
    let newBackupLines: string[];
    
    if (insertPosition >= 0) {
      // Remove old section
      let endPosition = insertPosition + 1;
      while (endPosition < oldLines.length && 
             !oldLines[endPosition].startsWith('-- No data in') &&
             !oldLines[endPosition].startsWith('-- Data for') &&
             oldLines[endPosition].trim() !== '') {
        endPosition++;
      }
      
      newBackupLines = [
        ...oldLines.slice(0, insertPosition),
        ...newAssignmentLines,
        ...oldLines.slice(endPosition)
      ];
    } else {
      // Find position before "Re-enable triggers"
      const triggerIndex = oldLines.findIndex(l => l.includes('Re-enable triggers'));
      if (triggerIndex > 0) {
        newBackupLines = [
          ...oldLines.slice(0, triggerIndex - 1),
          ...newAssignmentLines,
          '',
          ...oldLines.slice(triggerIndex - 1)
        ];
      } else {
        newBackupLines = [...oldLines, ...newAssignmentLines];
      }
    }
    
    // Write new backup
    fs.writeFileSync('backup.sql', newBackupLines.join('\n'), 'utf-8');
    
    const newStats = fs.statSync('backup.sql');
    console.log(`\n✅ Backup updated!`);
    console.log(`   New size: ${(newStats.size / 1024 / 1024).toFixed(2)} MB`);
    console.log(`   Lines: ${newBackupLines.length.toLocaleString()}`);
    
    // Verify
    const verifyBackup = fs.readFileSync('backup.sql', 'utf-8');
    const assignmentCount = (verifyBackup.match(/INSERT INTO "team_cost_rate_assignments"/g) || []).length;
    
    console.log(`\n📊 Verification:`);
    console.log(`   team_cost_rate_assignments in backup: ${assignmentCount}`);
    console.log(`   Status: ${assignmentCount === 9 ? '✅ Correct' : '❌ Mismatch'}`);
    
    console.log('\n🎉 backup.sql has been updated with team cost rate assignments!');
    
  } catch (error: any) {
    console.error('❌ Error:', error.message);
    throw error;
  } finally {
    await client.end();
  }
}

updateBackup();
