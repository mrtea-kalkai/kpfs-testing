# Visual Guide: Database Reset Process

## 🎯 What Gets Reset vs. Preserved

```
┌─────────────────────────────────────────────────────────────┐
│                    YOUR DATABASE                            │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  ✅ PRESERVED (Configuration Data)                         │
│  ┌───────────────────────────────────────────────────────┐ │
│  │  📁 Programs            [Kept]                        │ │
│  │  📁 Projects            [Kept]                        │ │
│  │  📁 Teams               [Kept]                        │ │
│  │  📁 Roles               [Kept]                        │ │
│  │  📁 Cost Rates          [Kept]                        │ │
│  │  📁 Cost Centers        [Kept]                        │ │
│  │  📁 Epics               [Kept]                        │ │
│  │  📁 Mitarbeiter         [Kept]                        │ │
│  │  📁 Sprints             [Kept]                        │ │
│  │  📁 Program Increments  [Kept]                        │ │
│  └───────────────────────────────────────────────────────┘ │
│                                                             │
│  ❌ DELETED (Planning Data)                                │
│  ┌───────────────────────────────────────────────────────┐ │
│  │  🗑️  Resource Plans     [DELETED]                    │ │
│  └───────────────────────────────────────────────────────┘ │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

## 📊 Before and After Reset

```
BEFORE RESET:
┌──────────────┐
│ Programs: 1  │ ✅ Configuration
├──────────────┤
│ Projects: 3  │ ✅ Configuration
├──────────────┤
│ Teams: 5     │ ✅ Configuration
├──────────────┤
│ Res Plans:   │
│    270       │ 📝 Planning Data
└──────────────┘

        ↓ npm run db:reset-plans
        
AFTER RESET:
┌──────────────┐
│ Programs: 1  │ ✅ Kept
├──────────────┤
│ Projects: 3  │ ✅ Kept
├──────────────┤
│ Teams: 5     │ ✅ Kept
├──────────────┤
│ Res Plans:   │
│    0         │ 🗑️  Deleted
└──────────────┘
```

## 🔄 E2E Testing Workflow

```
┌─────────────────────────────────────────────────────────┐
│  1. SETUP PHASE                                         │
│  ┌───────────────────────────────────────────────────┐  │
│  │  npm run db:stats          Check current state    │  │
│  │  npm run db:snapshot       Create backup          │  │
│  │  npm run db:reset-plans    Reset to clean state   │  │
│  └───────────────────────────────────────────────────┘  │
│                          ↓                              │
│  2. TEST PHASE                                          │
│  ┌───────────────────────────────────────────────────┐  │
│  │  - Add resource plans                             │  │
│  │  - Test calculations                              │  │
│  │  - Verify dashboard                               │  │
│  │  - Check validations                              │  │
│  └───────────────────────────────────────────────────┘  │
│                          ↓                              │
│  3. VERIFY PHASE                                        │
│  ┌───────────────────────────────────────────────────┐  │
│  │  npm run db:stats          Check results          │  │
│  │  - Review test logs                               │  │
│  │  - Verify data integrity                          │  │
│  └───────────────────────────────────────────────────┘  │
│                          ↓                              │
│  4. CLEANUP PHASE                                       │
│  ┌───────────────────────────────────────────────────┐  │
│  │  npm run db:reset-plans    Reset for next test    │  │
│  └───────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────┘
```

## 🎭 Script Decision Tree

```
                    Need to manage database?
                             │
                             ├─ YES
                             │
         ┌───────────────────┴───────────────────┐
         │                                       │
    Just viewing?                          Making changes?
         │                                       │
         ├─ YES                                  ├─ YES
         │                                       │
    npm run db:stats                    Need backup first?
         │                                       │
         └─ Shows:                      ┌────────┴────────┐
            - All counts                │                 │
            - Current state            YES               NO
            - Read only               │                 │
                               npm run db:snapshot    First time?
                                       │                 │
                                       │        ┌────────┴────────┐
                                       │        │                 │
                                       │       YES               NO
                                       │        │                 │
                                       │   npm run              npm run
                                       │   db:reset-plans-      db:reset-plans
                                       │   interactive          (direct)
                                       │        │                 │
                                       └────────┴─────────────────┘
                                                │
                                           ✅ Clean State!
```

## 📈 Data Flow Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                    APPLICATION LIFECYCLE                        │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  INITIAL SETUP                                                  │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │  Database Migration → Seed Data → Configuration Setup     │  │
│  └──────────────────────────────────────────────────────────┘  │
│                          ↓                                      │
│  DEVELOPMENT PHASE                                              │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │  Users create:                                            │  │
│  │  - Programs, Projects, Teams                             │  │
│  │  │  - Resource Plans  ← Testing focuses here             │  │
│  │  - Cost Plans, Budgets                                   │  │
│  └──────────────────────────────────────────────────────────┘  │
│                          ↓                                      │
│  E2E TESTING                                                    │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │  1. Reset Resource Plans ← npm run db:reset-plans        │  │
│  │  2. Test Planning Process                                │  │
│  │  3. Verify Results                                       │  │
│  │  4. Reset Again                                          │  │
│  └──────────────────────────────────────────────────────────┘  │
│                          ↓                                      │
│  PRODUCTION                                                     │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │  Real data - DON'T use reset scripts!                    │  │
│  │  Use proper backup/restore procedures                    │  │
│  └──────────────────────────────────────────────────────────┘  │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

## 🔐 Safety Mechanisms

```
┌───────────────────────────────────────────────────────────┐
│  SAFETY LAYERS                                            │
├───────────────────────────────────────────────────────────┤
│                                                           │
│  Layer 1: Interactive Mode                               │
│  ┌─────────────────────────────────────────────────────┐ │
│  │  Shows counts → Asks confirmation → Requires 'yes'  │ │
│  └─────────────────────────────────────────────────────┘ │
│                                                           │
│  Layer 2: Snapshot Before Reset                          │
│  ┌─────────────────────────────────────────────────────┐ │
│  │  Create backup → Can restore if needed              │ │
│  └─────────────────────────────────────────────────────┘ │
│                                                           │
│  Layer 3: Scoped Deletion                                │
│  ┌─────────────────────────────────────────────────────┐ │
│  │  Only deletes Resource Plans → Config preserved     │ │
│  └─────────────────────────────────────────────────────┘ │
│                                                           │
│  Layer 4: Stats Verification                             │
│  ┌─────────────────────────────────────────────────────┐ │
│  │  Check before → Check after → Verify changes        │ │
│  └─────────────────────────────────────────────────────┘ │
│                                                           │
└───────────────────────────────────────────────────────────┘
```

## 💡 Quick Reference Chart

```
┌──────────────────┬─────────────────────┬──────────────────┐
│ Command          │ Safety Level        │ Use Case         │
├──────────────────┼─────────────────────┼──────────────────┤
│ db:stats         │ 🟢 100% Safe       │ View anytime     │
│                  │ (Read only)         │                  │
├──────────────────┼─────────────────────┼──────────────────┤
│ db:snapshot      │ 🟢 100% Safe       │ Create backup    │
│                  │ (Creates file)      │                  │
├──────────────────┼─────────────────────┼──────────────────┤
│ db:reset-plans-  │ 🟡 Safe            │ First time/      │
│ interactive      │ (Asks confirm)      │ Manual testing   │
├──────────────────┼─────────────────────┼──────────────────┤
│ db:reset-plans   │ 🟠 Caution         │ Automated tests/ │
│                  │ (No confirm)        │ CI/CD            │
└──────────────────┴─────────────────────┴──────────────────┘
```

## 🎯 Command Comparison

```
                   db:stats
                      │
                      ▼
        ┌─────────────────────────┐
        │  • Read only            │
        │  • Shows all counts     │
        │  • No changes made      │
        │  • Safe anytime         │
        └─────────────────────────┘


              db:snapshot
                      │
                      ▼
        ┌─────────────────────────┐
        │  • Creates JSON backup  │
        │  • Timestamped file     │
        │  • All data included    │
        │  • Recovery possible    │
        └─────────────────────────┘


        db:reset-plans-interactive
                      │
                      ▼
        ┌─────────────────────────┐
        │  • Shows confirmation   │
        │  • Requires 'yes'       │
        │  • Deletes res. plans   │
        │  • Keeps config         │
        └─────────────────────────┘


            db:reset-plans
                      │
                      ▼
        ┌─────────────────────────┐
        │  • No confirmation      │
        │  • Fast execution       │
        │  • Deletes res. plans   │
        │  • For automation       │
        └─────────────────────────┘
```
