# Database Management Scripts

This directory contains utility scripts for managing database data, particularly useful for E2E testing and data management.

## Quick Start

**View current database state:**
```bash
npm run db:stats
```

**Reset resource plans for E2E testing:**
```bash
npm run db:reset-plans-interactive  # Safe: asks for confirmation
# or
npm run db:reset-plans              # Direct: no confirmation
```

**Create backup before resetting:**
```bash
npm run db:snapshot
npm run db:reset-plans
```

---

## Available Scripts

### 1. Reset Resource Plans (Automatic)
Deletes all resource plans while preserving configuration data.

```bash
npm run db:reset-plans
```

**What it does:**
- ✅ Deletes ALL resource plans
- ✅ Preserves: Programs, Projects, Teams, Roles, Cost Rates, Cost Centers, Epics, Mitarbeiter, Sprints, PIs
- ✅ Shows summary of preserved data

**Use case:** Quick reset for E2E testing without confirmation prompts.

---

### 2. Reset Resource Plans (Interactive)
Same as above, but asks for confirmation before deleting.

```bash
npm run db:reset-plans-interactive
```

**What it does:**
- Shows current database state
- Asks for confirmation (yes/no)
- Deletes resource plans only after confirmation
- Shows summary of changes

**Use case:** Safer option when you want to review before deleting.

---

### 3. Create Database Snapshot
Creates a JSON backup of all database data.

```bash
npm run db:snapshot
```

**What it does:**
- Exports all data to JSON file
- Saves to `snapshots/` directory
- Includes timestamp in filename
- Shows file size and data counts

**Output example:**
```
snapshots/snapshot-2025-01-16T10-30-45-123Z.json
```

**Use case:** Create backups before running reset scripts or for data analysis.

---

## Typical E2E Testing Workflow

### Option A: With Backup
```bash
# 1. Create a snapshot (backup)
npm run db:snapshot

# 2. Reset resource plans
npm run db:reset-plans

# 3. Run your E2E tests
npm run test:e2e

# 4. If needed, restore from snapshot (manually or with custom script)
```

### Option B: Quick Reset
```bash
# 1. Reset resource plans directly
npm run db:reset-plans

# 2. Run your E2E tests
npm run test:e2e
```

### Option C: Interactive (Safe)
```bash
# 1. Reset with confirmation
npm run db:reset-plans-interactive

# 2. Review and confirm
# Enter 'yes' when prompted

# 3. Run your E2E tests
npm run test:e2e
```

---

## Data Preserved After Reset

All configuration and master data remains intact:

| Data Type | Status |
|-----------|--------|
| Programs | ✅ Preserved |
| Projects | ✅ Preserved |
| Teams | ✅ Preserved |
| Roles | ✅ Preserved |
| Cost Rates | ✅ Preserved |
| Cost Centers | ✅ Preserved |
| Standard Cost Profiles | ✅ Preserved |
| Epics | ✅ Preserved |
| Mitarbeiter | ✅ Preserved |
| Sprints | ✅ Preserved |
| Program Increments | ✅ Preserved |
| **Resource Plans** | ❌ **DELETED** |
| Cost Plans | ✅ Preserved |
| Budgets | ✅ Preserved |
| Baselines | ✅ Preserved |

---

## Safety Features

### Confirmation Prompt (Interactive Mode)
The interactive script shows:
- Current resource plan count
- Configuration data counts
- Warning message
- Confirmation prompt

### No Accidental Deletions
- Direct script only deletes resource plans
- All configuration data is preserved
- Transaction-based deletion (all or nothing)

### Backup Option
- Snapshot script creates complete backup
- JSON format for easy restoration
- Timestamp-based filenames prevent overwriting

---

## Troubleshooting

### Script Fails to Run
```bash
# Ensure tsx is installed
npm install -D tsx

# Try running directly
npx tsx scripts/reset-resource-plans.ts
```

### Permission Errors
```bash
# Ensure snapshots directory exists
mkdir -p snapshots

# Check directory permissions
ls -la snapshots/
```

### Database Connection Issues
- Check `.env` file for DATABASE_URL
- Ensure Prisma client is generated: `npx prisma generate`
- Verify database is accessible

---

## Advanced Usage

### Running Scripts Directly
```bash
# Without npm scripts
npx tsx scripts/reset-resource-plans.ts
npx tsx scripts/reset-resource-plans-interactive.ts
npx tsx scripts/create-snapshot.ts
```

### Custom Modifications
All scripts are in TypeScript and can be modified:
- `scripts/reset-resource-plans.ts` - Automatic reset
- `scripts/reset-resource-plans-interactive.ts` - Interactive reset
- `scripts/create-snapshot.ts` - Snapshot creation

### Creating Custom Scripts
Use existing scripts as templates for:
- Resetting other data types
- Selective data deletion
- Data seeding
- Custom backups

---

## Notes

- **Always test in development first** before running in production
- **Create snapshots** before major data operations
- **Review logs** after running scripts to verify results
- **Snapshots are NOT automatically deleted** - manage the `snapshots/` directory manually

---

## Example Output

### Reset Script Output
```
🧹 Starting Resource Plans Reset...

📊 Current resource plans: 270

⚠️  WARNING: This will delete ALL resource plans!
   Configuration data (programs, projects, teams, etc.) will be preserved.

   Proceeding with deletion...

✅ Deleted 270 resource plans
📊 Remaining resource plans: 0

📋 Preserved Configuration Data:
   - Programs: 1
   - Projects: 3
   - Teams: 5
   - Roles: 8
   - Cost Rates: 12
   - Cost Centers: 4
   - Epics: 10
   - Mitarbeiter: 25
   - Sprints: 12
   - Program Increments: 4

✅ Resource Plans Reset Complete!
   Your configuration is ready for E2E testing.
```

### Snapshot Script Output
```
📸 Creating Database Snapshot...

📊 Fetching data...

✅ Snapshot Created Successfully!
📁 File: /path/to/project/snapshots/snapshot-2025-01-16T10-30-45-123Z.json

📊 Snapshot Contents:
   - programs: 1
   - projects: 3
   - teams: 5
   - roles: 8
   - resourcePlans: 270
   - costPlans: 150
   - budgets: 20

💾 File Size: 1250.45 KB
```
