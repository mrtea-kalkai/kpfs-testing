# E2E Testing Setup Guide

This guide explains how to prepare your database for End-to-End testing.

## 🎯 Goal

Create a clean, consistent starting point for E2E tests by:
- ✅ Keeping all configuration data (Programs, Projects, Teams, etc.)
- ❌ Removing all Resource Plans (the actual planning data)

This gives you a "configured but empty" state, perfect for testing the planning workflow.

## 📋 Prerequisites

1. Database is set up with configuration data:
   - Programs created
   - Projects created
   - Teams created
   - Roles defined
   - Cost rates configured
   - Cost centers defined
   - Epics created (optional)

2. You want to test the resource planning process from scratch

## 🚀 Quick Setup (3 Steps)

### Step 1: Check Current State
```bash
npm run db:stats
```

This shows you what's currently in the database.

**Example output:**
```
📊 Database Statistics

📋 Configuration Data:
   - Programs: 1
   - Projects: 3
   - Teams: 5
   - Roles: 8
   ...

💰 Planning Data:
   - Resource Plans: 270  ← This is what we'll reset
   - Cost Plans: 150
   - Budgets: 20
```

### Step 2: Create Backup (Optional but Recommended)
```bash
npm run db:snapshot
```

This creates a JSON file in `snapshots/` with all your current data.

### Step 3: Reset Resource Plans
```bash
npm run db:reset-plans-interactive
```

Answer `yes` when prompted. This will:
- Delete all resource plans
- Keep all configuration data

**Result:** You now have a clean state ready for E2E testing!

## 📝 E2E Test Scenarios

With a clean state, you can now test:

### Scenario 1: Basic Resource Planning
1. Navigate to Ressourcenplanung
2. Select a program
3. Add a new planning row
4. Fill in: Team, Role, Cost Rate
5. Allocate to PI/Sprint
6. Save
7. Verify data appears in Dashboard

### Scenario 2: Multiple Team Planning
1. Create plans for Team A
2. Create plans for Team B
3. Verify totals are correct
4. Check cost calculations

### Scenario 3: Budget Validation
1. Create resource plans
2. Check against budget limits
3. Verify warnings/errors
4. Test baseline creation

## 🔄 Reset Between Test Runs

After each test run, reset to clean state:

```bash
npm run db:reset-plans
```

This is fast and doesn't require confirmation (good for automated testing).

## 📊 Verify Test State

At any point during testing, check the state:

```bash
npm run db:stats
```

This helps you verify:
- Configuration is still intact
- Resource plans are at expected count
- No data corruption

## 🎭 Advanced Scenarios

### Test with Existing Plans
If you want to test editing/deleting existing plans:

1. Run your test to create some plans
2. **Don't reset** - keep the plans
3. Run edit/delete tests
4. When done, reset: `npm run db:reset-plans`

### Test Baseline Creation
1. Start with clean state
2. Create resource plans
3. Create a baseline
4. Modify plans
5. Compare with baseline
6. Reset: `npm run db:reset-plans`

### Test Data Import
1. Start with clean state
2. Import resource plans from file
3. Verify import success
4. Reset: `npm run db:reset-plans`

## 🛡️ Safety Features

### What Gets Deleted
- ❌ Resource Plans ONLY

### What's Preserved
- ✅ Programs
- ✅ Projects
- ✅ Teams
- ✅ Roles
- ✅ Cost Rates
- ✅ Cost Centers
- ✅ Epics
- ✅ Mitarbeiter
- ✅ Sprints
- ✅ Program Increments
- ✅ Cost Plans
- ✅ Budgets
- ✅ Baselines

### Recovery Options
If you accidentally delete data:
1. Restore from snapshot (if created)
2. Re-run database seed/migration
3. Manually recreate configuration

## 🤖 Automated Testing Integration

### In CI/CD Pipeline
```yaml
# .github/workflows/e2e-tests.yml
- name: Setup Database
  run: |
    npm run db:reset-plans
    
- name: Run E2E Tests
  run: npm run test:e2e
```

### In Test Setup
```typescript
// e2e/setup.ts
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

export async function resetDatabase() {
  await execAsync('npm run db:reset-plans');
}

// Before all tests
beforeAll(async () => {
  await resetDatabase();
});
```

### In Package.json
```json
{
  "scripts": {
    "test:e2e": "npm run db:reset-plans && playwright test",
    "test:e2e:ui": "npm run db:reset-plans && playwright test --ui"
  }
}
```

## 📈 Monitoring Test Data

### Check After Each Test
```typescript
afterEach(async () => {
  const stats = await fetch('/api/resource-plans').then(r => r.json());
  console.log(`Resource plans after test: ${stats.length}`);
});
```

### Verify Clean State
```typescript
beforeEach(async () => {
  const stats = await fetch('/api/resource-plans').then(r => r.json());
  if (stats.length > 0) {
    console.warn('⚠️  Database not clean! Run npm run db:reset-plans');
  }
});
```

## 🔍 Troubleshooting

### Plans Not Deleting
```bash
# Check database connection
npm run db:stats

# Try interactive mode for more details
npm run db:reset-plans-interactive
```

### Unexpected Data After Reset
```bash
# Verify what was preserved
npm run db:stats

# Check for foreign key issues
# (Plans might be recreated by triggers/defaults)
```

### Permission Errors
```bash
# Ensure proper database permissions
# Check .env for correct DATABASE_URL
```

## 📚 Related Documentation

- **Full script documentation:** `scripts/README.md`
- **Database schema:** `prisma/schema.prisma`
- **API documentation:** `app/api/*/route.ts`

## 💡 Tips

1. **Always create a snapshot before major changes**
   ```bash
   npm run db:snapshot
   ```

2. **Use interactive mode when unsure**
   ```bash
   npm run db:reset-plans-interactive
   ```

3. **Check stats frequently during development**
   ```bash
   npm run db:stats
   ```

4. **Automate resets in test scripts**
   ```json
   "test:e2e": "npm run db:reset-plans && your-test-command"
   ```

5. **Keep snapshots organized**
   ```bash
   # Snapshots are timestamped automatically
   ls -lh snapshots/
   ```

## 🎉 You're Ready!

Your database is now configured for E2E testing. The scripts ensure:
- ✅ Consistent starting state
- ✅ Fast reset between tests
- ✅ Safe operations (config preserved)
- ✅ Easy verification (stats command)

Happy testing! 🚀
