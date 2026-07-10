# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a **NextJS + Prisma** project created as a migration target from a Base44/Supabase application (located in the `ORIGINAL/` folder). The original application is a resource planning and cost management system with 24+ entities including programs, projects, teams, roles, cost rates, and resource allocations.

**Current State:** This is a skeleton NextJS project. The ORIGINAL folder contains a fully functional Vite + React + Supabase application that has been migrated from Base44.

## Migration Context

**IMPORTANT MIGRATION RULES:**

1. **TypeScript Only** - All code must be TypeScript, no JavaScript. Fix typing issues properly rather than using `any` or workarounds. Run `tsc --noEmit` to verify type correctness.

2. **Backend Architecture** - Create proper API endpoints (API routes in `app/api/`) for all database operations. No direct database queries from frontend components. This is different from the ORIGINAL app which had direct queries.

3. **Track Migration Status** - Always maintain clear documentation of what has been migrated and what remains. Use a migration tracking document or todo list.

## Commands

### Development
```bash
npm run dev          # Start Next.js dev server on http://localhost:3000
npm run build        # Build for production
npm run start        # Start production server
npm run lint         # Run ESLint
```

### TypeScript Validation
```bash
npx tsc --noEmit     # Type check without emitting files (CRITICAL for migration)
```

### Database (Prisma)
```bash
npx prisma generate  # Generate Prisma Client
npx prisma db push   # Push schema to database
npx prisma studio    # Open Prisma Studio GUI
npx prisma migrate dev --name <migration_name>  # Create and apply migration
```

## Architecture

### Current NextJS Project Structure
- **`app/`** - Next.js 14 App Router directory
  - `layout.tsx` - Root layout
  - `page.tsx` - Home page
  - `globals.css` - Global styles
  - `generated/prisma/` - Generated Prisma client output (from schema)

- **`prisma/`** - Database schema and migrations
  - `schema.prisma` - Prisma schema definition (currently minimal)

- **`lib/`** - Utility functions and shared code

- **`components.json`** - shadcn/ui configuration

- **`tsconfig.json`** - TypeScript configuration with strict mode enabled

### ORIGINAL Application Structure (Reference)

The ORIGINAL folder contains the source application with this structure:

**Frontend (Vite + React):**
- `src/pages/` - Route components (React Router)
- `src/components/` - UI components organized by domain:
  - `programs/`, `projects/`, `teams/`, `roles/`
  - `resource_planning/`, `absences/`
  - `kosten/` (cost), `kostenstellen/` (cost centers)
  - `mitarbeiter/` (employees), `standardprofile/`
  - `ui/` - shadcn/ui components

**Backend Integration:**
- `src/api/base44Client.js` - Supabase wrapper providing Base44-compatible API
- `src/api/entities.js` - Entity exports (24+ entities)
- Direct Supabase client calls in the wrapper

**Database (Supabase/PostgreSQL):**
- `supabase/migrations/` - 10+ migration files
- 18+ core tables documented in `ORIGINAL/MIGRATION_SCHEMAS.md`

**Key Entities (from ORIGINAL/MIGRATION_SCHEMAS.md):**
- Programs, Projects, Teams, Roles
- CostRates, CostCenters, Epics
- ProgramIncrements, Sprints
- ResourcePlans (PersonalPlanung), Absences
- Mitarbeiter (Employees), KostenstellenTarif
- StandardCostProfile, StandardCostProfileCategory
- TeamRoleAssignment, TeamCostRateAssignment (junction tables)
- UserPermission

### Database Schema Strategy

The Prisma schema should be built based on the comprehensive schema documentation in `ORIGINAL/MIGRATION_SCHEMAS.md`. All entity relationships, field types, enums, and constraints are documented there.

**Key Database Patterns:**
- All entities use UUID primary keys
- Timestamps: `created_date`, `updated_date` (timestamptz)
- Soft deletes via `is_active` boolean
- JSONB fields for flexible data (e.g., `yearly_rates`, `cost_centers`)
- Foreign key relationships with cascading rules
- Row Level Security (RLS) policies for multi-tenancy

### API Design Pattern

When migrating, create Next.js API routes following this pattern:

```
app/api/
  programs/
    route.ts          # GET (list), POST (create)
    [id]/
      route.ts        # GET (single), PATCH (update), DELETE (delete)
  projects/
    route.ts
    [id]/route.ts
  # ... etc for each entity
```

**API Route Guidelines:**
- Use Prisma Client for all database operations
- Implement proper error handling with appropriate HTTP status codes
- Validate input data with Zod schemas
- Handle authentication/authorization (check user sessions)
- Return consistent JSON response format

### Original API Patterns (for reference)

The ORIGINAL application used these patterns (Base44 API compatible):

**Entity Methods:**
- `.list(sortField)` - List all records
- `.filter({conditions}, sortField)` - Filter records
- `.get(id)` - Get single record
- `.create(data)` - Create new record
- `.update(id, data)` - Update record
- `.delete(id)` - Delete record
- `.bulkCreate([data])` - Bulk insert

**Auth Methods:**
- `.me()` - Get current user
- `.logout()` - Sign out
- `.signIn(email, password)` - Sign in
- `.updateMyUserData(data)` - Update profile

### Technology Stack

**Current NextJS Project:**
- Next.js 14 (App Router)
- React 18
- TypeScript 5 (strict mode)
- Prisma 6.19 (PostgreSQL)
- Tailwind CSS
- shadcn/ui components (Radix UI primitives)
- Lucide React icons

**ORIGINAL Application:**
- Vite + React 18
- React Router 7
- Supabase JS Client
- shadcn/ui (same component library)
- Extensive Radix UI components
- React Hook Form + Zod validation
- date-fns for date handling
- Recharts for data visualization

## Migration Reference Documentation

**CRITICAL: The actual code in ORIGINAL/ is the source of truth. The migration .md files may be outdated or incomplete. Always prioritize the real implementation over documentation.**

**Primary References (actual code):**
- **`ORIGINAL/supabase/current_schema.sql`** - **THE authoritative database schema** (latest, complete schema - not Supabase-specific despite folder name)
- **`ORIGINAL/src/api/entities.js`** - All 24+ entity exports (AUTHORITATIVE)
- **`ORIGINAL/src/api/base44Client.js`** - Supabase wrapper implementation (AUTHORITATIVE)
- **`ORIGINAL/src/components/`** - Actual component implementations with real data structures
- **`ORIGINAL/src/pages/`** - Page components showing actual usage patterns
- `ORIGINAL/supabase/migrations/*.sql` - Individual migration files (historical, use current_schema.sql instead)

**Secondary References (may be outdated):**
- `ORIGINAL/MIGRATION_SCHEMAS.md` - Database schema documentation (verify against migrations)
- `ORIGINAL/MIGRATION_PROGRESS.md` - Base44 → Supabase migration status (historical)
- `ORIGINAL/MIGRATION_PLAN.md` - Original migration strategy (historical)
- `ORIGINAL/MIGRATION_GUIDE.md` - Step-by-step guide (may be incomplete)

## Important Notes

### During Migration

1. **Discover Schema from Code** - Don't rely solely on markdown docs. Examine:
   - **`ORIGINAL/supabase/current_schema.sql`** - THE authoritative, complete database schema
   - Component usage in `ORIGINAL/src/components/` for real data structures and field usage
   - API client in `ORIGINAL/src/api/base44Client.js` for actual implementation patterns
   - Forms and pages to understand complete field usage, validation, and relationships

2. **Prisma Client Generation** - After modifying `prisma/schema.prisma`, always run `npx prisma generate` to update the client in `app/generated/prisma/`.

3. **Component Reuse** - Many UI components from ORIGINAL can be adapted but must be converted to TypeScript with proper typing.

4. **Path Aliases** - Use `@/*` path alias which maps to project root (configured in `tsconfig.json`).

5. **Environment Variables** - Database connection strings and API keys should be in `.env.local` (not committed).

6. **Authentication** - The ORIGINAL uses Supabase Auth. The NextJS version should implement similar authentication, likely using NextAuth.js or Supabase Auth with SSR.

### Type Safety Requirements

- Never use `any` type without a good reason and explicit comment
- All API responses should have defined TypeScript interfaces
- Use Prisma-generated types for database entities
- Validate all user input with Zod or similar before database operations
- Export shared types from a central location (e.g., `lib/types.ts`)
