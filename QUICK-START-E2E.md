# 🚀 Quick Start: E2E Testing Setup

## TL;DR - 3 Commands to Get Started

```bash
# 1. Check what you have
npm run db:stats

# 2. Reset to clean state (with confirmation)
npm run db:reset-plans-interactive

# 3. You're ready to test!
```

## 📝 What This Does

✅ **Keeps:** All your configuration (Programs, Projects, Teams, Roles, etc.)  
❌ **Deletes:** Only Resource Plans (the actual planning data)

## 🎯 Perfect For

- Starting E2E tests with a clean slate
- Testing the planning workflow from scratch
- Resetting between test runs
- Creating reproducible test scenarios

## 📚 Need More Info?

- **Quick commands:** See `.scripts-help.txt`
- **Full documentation:** See `scripts/README.md`
- **Visual guide:** See `scripts/VISUAL-GUIDE.md`
- **E2E workflow:** See `E2E-TESTING-SETUP.md`

## 🆘 Troubleshooting

**Scripts not working?**
```bash
npm install -D tsx
```

**Want to see what will be deleted first?**
```bash
npm run db:stats
```

**Made a mistake?**
```bash
# If you created a snapshot before:
# Restore from snapshots/ directory manually
```

## ⚡ Advanced Usage

```bash
# Create backup before reset
npm run db:snapshot && npm run db:reset-plans

# Quick reset without confirmation (for CI/CD)
npm run db:reset-plans

# Custom test setup
npx tsx scripts/examples/setup-test-data.ts
```

---

**Ready? Start testing!** 🎉
