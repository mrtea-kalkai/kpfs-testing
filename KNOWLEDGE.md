# KALK AI - Project Knowledge Base

**Last Updated:** January 20, 2025  
**Project Name:** KALK (Kosten- und Leistungskontrolle / Cost and Performance Control)  
**Project Type:** Enterprise Resource Planning & Portfolio Management System

---

## 1. PROJECT OVERVIEW

### 1.1 Project Identity
- **Name:** KALK (Kosten- und Leistungskontrolle)
- **English Translation:** Cost and Performance Control System
- **Domain:** Enterprise IT Portfolio & Resource Management
- **Language:** Primary UI language is German (Switzerland/Germany)
- **Technology Stack:** Next.js 14 (App Router), TypeScript, PostgreSQL, Prisma ORM
- **Target Region:** Swiss/German-speaking business environment

### 1.2 Primary Purpose
KALK is a comprehensive enterprise system for managing IT portfolios, programs, projects, and resources. It enables organizations to:
- Plan and track IT programs and projects hierarchically
- Manage human resources (employees/Mitarbeiter) and their allocations
- Plan and control costs at multiple levels (programs, projects, cost centers)
- Track actual work hours (Istdaten) against planned hours
- Create and manage budgets with approval workflows
- Generate financial reports and forecasts
- Handle employee absences and capacity planning

### 1.3 Core Problems Solved

**Problem 1: Hierarchical Portfolio Management**
- Organizations struggle to manage complex IT portfolios with programs containing multiple projects
- Solution: Hierarchical structure Program → Projects → Cost Centers/EPICs
- Each level has its own configuration, teams, and cost tracking

**Problem 2: Resource Planning & Allocation**
- Difficulty tracking who works on what and for how long
- Solution: Detailed resource planning (Ressourcenplanung) with:
  - Employee-level planning (Mitarbeiter)
  - Role-based planning (Teams with Roles)
  - Sprint/PI-based time allocation
  - FTE (Full-Time Equivalent) tracking

**Problem 3: Cost Planning & Budget Control**
- Need to plan costs at multiple organizational levels
- Solution: Multi-level cost planning:
  - Budget planning (Budgetplanung) at program level
  - Cost center management (Kostenträger/LBC)
  - Cost rates (Kostensätze) per team/role
  - Approval workflows (offen → freigegeben)

**Problem 4: Actual vs. Planned Tracking**
- No single source of truth for actual work done
- Solution: Actual hours tracking (Istdaten) with:
  - Manual entry of hours worked
  - Comparison against resource plans
  - Cost calculation based on actual hours × cost rates

**Problem 5: Time-Based Planning**
- Projects span multiple years with varying phases
- Solution: Flexible time planning:
  - Program Increments (PIs)
  - Sprints within PIs
  - Monthly/yearly budget periods
  - Baseline snapshots for version control

### 1.4 Target Users

**Primary User Roles:**
1. **Portfolio Managers** - Manage programs and high-level budgets
2. **Project Managers** - Configure projects, assign resources, track costs
3. **Resource Managers** - Plan employee allocations, manage absences
4. **Financial Controllers** - Review budgets, analyze costs, generate reports
5. **Team Leads** - Track team utilization, report actual hours
6. **Employees** - View assignments, report hours worked

**System Characteristics:**
- Multi-tenant: Different programs can be managed independently
- Role-based access: User permissions control visibility
- Approval-based: Changes require approval (especially budget-related)

### 1.5 Core Design Philosophy

**Principle 1: Hierarchical Data Model**
- Everything flows from Program → Project → lower levels
- Each level can inherit or override parent configuration
- Example: Cost centers can be program-level or project-specific

**Principle 2: Swiss Financial Standards**
- Currency: CHF (Swiss Francs) as default
- Number formatting: Swiss locale (1'000.00)
- Approval processes: German terms (offen/freigegeben)
- Cost center types: LBC, SLA, Sonstiges

**Principle 3: Dual Planning Models**
- **Resource-based:** Plan by people/roles/teams
- **Cost-based:** Plan by cost centers and budgets
- These two models must reconcile and cross-validate

**Principle 4: Temporal Flexibility**
- Plans can be created for different time periods
- Baselines preserve historical states
- Actual data is time-stamped and immutable

**Principle 5: Real-time Calculation**
- Costs are calculated on-the-fly (not pre-computed)
- Formulas: `Cost = Hours × Rate` or `Cost = FTE × Rate`
- Aggregation happens at query time

---

## 2. CRITICAL CONCEPTS & TERMINOLOGY

### 2.1 German Business Terms (ESSENTIAL)

**Stammdaten** = Master Data
- Base configuration data (programs, projects, teams, roles)
- Changes infrequently, forms foundation for planning

**Kostenträger** = Cost Centers (LBC - Leistungsbegleitende Koordination)
- Budget line items for tracking costs
- Types: LBC (service coordination), SLA (service level agreements), Sonstiges (other)
- Can be program-level or project-specific

**Kostensätze** = Cost Rates
- Hourly or monthly rates for teams/roles
- Used to calculate costs from hours or FTE
- Can vary by program, project, or service type

**Mitarbeiter** = Employees
- Human resources that can be allocated to work
- Have roles, teams, and capacity (FTE)

**Ressourcenplanung** = Resource Planning
- Allocating people/roles to projects/cost centers
- Can be at different planning levels (employee, role, team)

**Istdaten** = Actual Data
- Real hours worked (as opposed to planned)
- Entered manually or imported
- Used for cost tracking and billing

**Budgetplanung** = Budget Planning
- Creating and approving budgets at program level
- Includes Eigenleistung (internal work) and Fremdleistung (external work)

**Abwesenheit** = Absence
- Employee vacation, sick leave, holidays
- Reduces available capacity for resource planning

**Freigabe** = Approval/Release
- Approval status for budgets, absences, cost centers
- States: offen (open/pending), freigegeben (approved/released)

**Baseline** = Snapshot
- Frozen state of plans at a point in time
- Used for comparison and version control

### 2.2 Key Data Entities

**Program (Programm)**
- Top-level organizational unit
- Contains multiple projects
- Has own teams, cost rates, iterations (PIs)
- Example: "SGC Foundation Program"

**Project (Projekt)**
- Belongs to one program
- Can be internal or customer-facing
- Has phases: initialization, execution, closure
- Has budget, manager, status

**Team**
- Group of employees with specific roles
- Belongs to a program
- Has assigned cost rates for each role

**Role (Rolle)**
- Job function within a team
- Examples: Developer, Architect, Tester
- Used for role-based resource planning

**Cost Rate (Kostensatz)**
- Price per hour or per FTE
- Assigned to team-role combinations
- Can be standard or EPMZ (special rate type)

**Cost Center (Kostenträger)**
- Budget line item for tracking costs
- Has type (LBC/SLA/Sonstiges), DLV code, budget amount
- Can be linked to a project or program-wide

**Epic**
- Large work item spanning multiple sprints
- Has type: personal_team, personal_management, material
- Has release status: backlog, implementing, done

**Program Increment (PI)**
- Time period containing multiple sprints (typically 8-12 weeks)
- SAFe methodology term
- Example: "PI 2024-1", "PI 2024-2"

**Sprint**
- 2-week iteration within a PI
- Employees plan hours within sprints
- Used for agile resource planning

**Resource Plan**
- Allocation of a person/role to work
- Links: program, project, team, role, cost rate, sprint/PI
- Has FTE or utilization percentage
- Calculates cost = hours × rate

**Budget**
- Financial plan at program level
- Contains cost breakdown by service type (Eigenleistung/Fremdleistung)
- Requires approval workflow

**Cost Plan (Kostenplan)**
- Detailed cost planning entries
- Links to cost centers, projects, EPICs
- Has period (month/year/total) and status (planned/accrued/invoiced)

**Actual Hours (Istdaten)**
- Real hours worked by employees
- Entered for specific dates
- Linked to project, cost center, epic (optional)

### 2.3 Critical Relationships

```
Program 1→N Projects
Program 1→N Teams
Program 1→N Cost Centers (program-level)
Program 1→N PIs
Program 1→N Cost Rates

Project N→1 Program
Project 1→N Cost Centers (project-specific)
Project 1→N EPICs
Project 1→N Resource Plans

Team N→1 Program
Team N→N Roles (via TeamRoleAssignment)
Team N→N Cost Rates (via TeamCostRateAssignment)

Resource Plan N→1 Program
Resource Plan N→1 Project (optional)
Resource Plan N→1 Team
Resource Plan N→1 Role (optional)
Resource Plan N→1 Cost Rate
Resource Plan N→1 Mitarbeiter (optional - if employee-level planning)
Resource Plan N→1 Sprint/PI (optional)

Actual Hours N→1 Mitarbeiter
Actual Hours N→1 Project
Actual Hours N→1 Cost Center (optional)
Actual Hours N→1 Epic (optional)
```

---

## 3. ALWAYS REMEMBER BEFORE MAKING CHANGES

### 3.1 Database & Prisma Rules

**CRITICAL: Custom Prisma Client Location**
- Prisma generates client to `./app/generated/prisma` (NOT default `node_modules`)
- **ALWAYS** import as: `import { PrismaClient } from '@/app/generated/prisma'`
- OR use the singleton: `import { prisma } from '@/lib/prisma'`
- **NEVER** import from '@prisma/client' - this will cause runtime errors

**Database Changes:**
- No migrations: Use `npx prisma db push` instead
- Schema file: `prisma/schema.prisma`
- After schema changes: Re-generate client with `npx prisma generate`
- **NEVER** run database reset commands without explicit user permission

**SQL Type Compatibility:**
- Prisma `$queryRawUnsafe()` accepts: `string | number | null | boolean`
- TypeScript DTOs use `undefined` for optional fields
- **ALWAYS convert:** `undefined → null` when passing to SQL
- **ALWAYS convert:** `null → undefined` when returning from SQL to DTOs
- Use `|| null` for SQL parameters, `?? undefined` for DTO returns

**Set/Array Operations:**
- **NEVER use spread on Set** in strict TypeScript mode
- **ALWAYS use:** `Array.from(new Set())` instead

### 3.2 TypeScript Strictness

**Zero Tolerance Policy:**
- **NEVER** use TypeScript error suppression directives
- **NEVER** modify `tsconfig.json` to loosen checks
- **ALWAYS** fix type errors properly with interfaces and generics
- Use `next-check` command to verify compilation (NOT `npm run build`)

**Type Conversion Rules:**
- Prisma Decimal → JavaScript: Use `.toNumber()` or `parseFloat()`
- Dates → ISO strings: Use `.toISOString()` for API responses
- String → Date: Use `new Date()` when saving to database
- Enums: Cast with `as` but ensure runtime validation

### 3.3 API Route Patterns

**Standard Pattern for GET:**
```typescript
export async function GET(request: NextRequest) {
  try {
    // 1. Parse query parameters
    const searchParams = request.nextUrl.searchParams;
    const programId = searchParams.get('program_id');
    
    // 2. Query database
    const items = await prisma.item.findMany({
      where: { programId },
    });
    
    // 3. Convert to DTOs (null → undefined for optional fields)
    const itemsDTO = items.map(item => ({
      id: item.id,
      name: item.name,
      description: item.description ?? undefined,
      optional_field: item.optionalField ?? undefined,
    }));
    
    // 4. Return JSON
    return NextResponse.json(itemsDTO);
  } catch (error) {
    console.error('[Context] Error:', error);
    return NextResponse.json({ error: 'Message' }, { status: 500 });
  }
}
```

**Standard Pattern for POST:**
```typescript
export async function POST(request: NextRequest) {
  try {
    // 1. Parse and validate body
    const body: ItemDTO = await request.json();
    
    if (!body.required_field) {
      return NextResponse.json({ error: 'Missing field' }, { status: 400 });
    }
    
    // 2. Create with Prisma (undefined → null for optional fields)
    const item = await prisma.item.create({
      data: {
        name: body.name,
        description: body.description || null,
        programId: body.program_id,
      },
    });
    
    // 3. Return DTO
    const itemDTO = {
      id: item.id,
      name: item.name,
      description: item.description ?? undefined,
    };
    
    return NextResponse.json(itemDTO);
  } catch (error) {
    console.error('[Context] Error:', error);
    return NextResponse.json({ error: 'Message' }, { status: 500 });
  }
}
```

**Raw SQL Pattern (when needed):**
```typescript
// Use raw SQL for complex queries or to bypass Prisma cache
const values: any[] = [
  body.name,
  body.description || null,
  body.is_active !== undefined ? body.is_active : true,
];

const result = await prisma.$queryRawUnsafe(sql, ...values) as any[];
```

### 3.4 Frontend Component Rules

**Server vs Client Components:**
- Default: Server Components (no 'use client')
- Use 'use client' ONLY when you need:
  - useState, useEffect, or other React hooks
  - Event handlers (onClick, onChange)
  - Browser APIs (localStorage, window)
  - Third-party libraries that use hooks

**Data Fetching Pattern:**
```typescript
// In Client Components
const [data, setData] = useState<ItemDTO[]>([]);
const [isLoading, setIsLoading] = useState(true);

useEffect(() => {
  async function fetchData() {
    try {
      const items = await fetchAPI<ItemDTO[]>(
        '/api/items?program_id=123',
        ItemDTOArraySchema
      );
      setData(items);
    } catch (error) {
      toast.error('Error loading data');
    } finally {
      setIsLoading(false);
    }
  }
  fetchData();
}, [dependencies]);
```

**Form Handling with Shadcn:**
- Use `react-hook-form` with Zod validation
- Use Shadcn Form components for consistent UI
- Always show loading states and error messages
- Use `toast` from 'sonner' for notifications

### 3.5 Naming Conventions

**Database (Prisma Schema):**
- Models: PascalCase (e.g., `Program`, `CostCenter`)
- Fields: camelCase (e.g., `programId`, `isActive`)
- Enums: PascalCase (e.g., `ProjectStatus`)

**API DTOs:**
- snake_case (e.g., `program_id`, `is_active`)
- Matches database column names in raw SQL
- Used in all API request/response bodies

**TypeScript/React:**
- Components: PascalCase (e.g., `ProjectForm`)
- Functions: camelCase (e.g., `fetchProjects`)
- Constants: SCREAMING_SNAKE_CASE (e.g., `API_BASE_URL`)
- Types/Interfaces: PascalCase (e.g., `ProjectDTO`)

**Files:**
- Pages: kebab-case (e.g., `ressourcenplanung/page.tsx`)
- Components: kebab-case (e.g., `project-form.tsx`)
- API routes: kebab-case (e.g., `cost-centers/route.ts`)

### 3.6 UI/UX Standards

**Shadcn Components (Primary UI Library):**
- Button, Input, Select, Dialog, Card, Table, Form, Tabs
- Already installed and configured
- Use these BEFORE creating custom components

**Icons:**
- Lucide React (already installed)
- Examples: `<User />`, `<Calendar />`, `<BarChart />`

**Styling:**
- Tailwind CSS utility classes
- Color scheme: Professional blue/gray
- Responsive: Mobile-first approach

**Swiss Number Formatting:**
```typescript
// Use formatters from lib/formatters.ts
formatCurrency(1000) // "CHF 1'000.00"
formatNumber(1000) // "1'000"
formatPercent(0.75) // "75%"
```

**Date Formatting:**
```typescript
import { format } from 'date-fns';
format(new Date(), 'dd.MM.yyyy') // Swiss format: 20.01.2025
```

---

## 4. RECENT ARCHITECTURAL DECISIONS

### 4.1 Removed Duplicate Tabs (December 2024)
**Problem:** Cost Centers and EPICs tabs existed in both:
- Program configuration (`app/programme/[id]/page.tsx`)
- Budget configuration (`app/budgets/page.tsx`)

**Decision:** Removed from program configuration, kept only in budget configuration
**Reason:** 
- Budget tabs have more functionality (project inheritance)
- Prevents data inconsistencies
- Clearer separation: Master data vs. budget data

**Impact:**
- Deleted: `components/programs/tabs/cost-centers-tab.tsx`
- Deleted: `components/programs/tabs/epics-tab.tsx`
- Modified: `app/programme/[id]/page.tsx` (removed tabs)

### 4.2 Renamed "Leistungsträger" to "Kostenträger" (January 2025)
**Problem:** Inconsistent terminology
**Decision:** Standardized on "Kostenträger" everywhere
**Files changed:**
- `app/budgets/page.tsx` - Tab name and icon (changed to BarChart)
- All references use "Kostenträger" now

### 4.3 Build Error Fixes (January 2025)
**Issue 1:** `null` vs `undefined` type mismatches
- Prisma returns `null` for optional fields
- DTOs use `undefined` for optional fields
- **Solution:** `?? undefined` when converting from DB, `|| null` when saving to DB

**Issue 2:** Spread operator on Set fails in strict TypeScript
- **Solution:** Use `Array.from(new Set())` instead

**Issue 3:** Boolean type in SQL queries
- `$queryRawUnsafe` type definition doesn't include boolean
- **Solution:** Type values array as `any[]` (booleans work at runtime)

**Files with these patterns:**
- `app/api/cost-centers/route.ts`
- `app/api/cost-centers/[id]/route.ts`
- `app/api/projects/route.ts`
- `app/api/projects/[id]/route.ts`

---

## 5. KEY ASSUMPTIONS

### 5.1 Business Logic Assumptions

**Assumption 1:** Programs are the top-level unit
- All planning flows from programs
- Projects MUST belong to a program
- Users typically work within one program at a time

**Assumption 2:** Cost calculation is deterministic
- Formula: `Cost = Hours × Rate` (for hourly rates)
- Formula: `Cost = FTE × Monthly Rate` (for FTE-based)
- No complex rounding or adjustment rules

**Assumption 3:** Approval workflows are binary
- Status: offen (open) → freigegeben (approved)
- No multi-stage approval process
- Once approved, items should not be easily modified

**Assumption 4:** Time periods don't overlap
- Sprints within a PI don't overlap
- Monthly cost plans are discrete
- Baselines represent distinct points in time

**Assumption 5:** Employees belong to teams
- All resource planning assumes team membership
- Roles are team-specific
- Cross-team allocation may need special handling

### 5.2 Technical Assumptions

**Assumption 1:** PostgreSQL is the database
- UUID primary keys everywhere
- Decimal type for money (precision required)
- Enums are database enums (not just TypeScript)

**Assumption 2:** No real-time collaboration
- No WebSocket or real-time sync
- Users refresh pages to see others' changes
- No optimistic updates beyond standard React state

**Assumption 3:** Single-region deployment
- Swiss locale and timezone assumed
- No multi-currency support (CHF only)
- German language only (no i18n)

**Assumption 4:** Authentication exists but is external
- No auth implementation in this codebase (yet)
- User permissions are referenced but not enforced
- `lib/auth.ts` exists but is minimal

**Assumption 5:** Data volume is moderate
- No pagination on most list views
- In-memory aggregation acceptable
- No specialized search/indexing beyond PostgreSQL

---

## 6. COMMON PITFALLS TO AVOID

### 6.1 Don't Break These

**NEVER:**
1. Import Prisma client from wrong location
2. Run `npx prisma migrate` (use `npx prisma db push`)
3. Use TypeScript error suppression directives
4. Modify `tsconfig.json` to loosen strictness
5. Delete data without user confirmation
6. Change database schema without updating DTOs
7. Use spread operator on Sets
8. Mix `null` and `undefined` inconsistently
9. Forget to handle loading and error states in UI
10. Assume data exists (always check for null/undefined)

### 6.2 Always Do These

**ALWAYS:**
1. Use `next-check` to verify TypeScript compilation
2. Convert `null ↔ undefined` at API boundaries
3. Validate input with Zod schemas
4. Show toast notifications for user actions
5. Log errors to console with context
6. Use Shadcn components for UI consistency
7. Format Swiss numbers with formatters
8. Handle both success and error cases in async calls
9. Provide loading skeletons during data fetch
10. Test CRUD operations after API changes

---

## 7. WHEN STARTING A NEW TASK

### 7.1 Checklist Before Coding

1. **Understand the domain:** What business process is affected?
2. **Check dependencies:** What other entities are involved?
3. **Review existing patterns:** Is there similar functionality to copy?
4. **Verify database schema:** Are the fields available? Correct types?
5. **Plan API contracts:** What DTOs are needed?
6. **Consider UI flow:** What components will be affected?
7. **Think about edge cases:** What can go wrong?

### 7.2 Implementation Order

1. **Database first:** Update Prisma schema if needed
2. **Generate client:** Run `npx prisma generate` and `npx prisma db push`
3. **Update types:** Add/modify DTOs in `lib/types.ts`
4. **Create API routes:** Implement GET, POST, PATCH, DELETE
5. **Test API:** Use `next-check` and manual testing
6. **Build UI components:** Forms, tables, dialogs
7. **Integrate:** Connect components to API
8. **Polish:** Loading states, error handling, validation
9. **Verify:** Test full workflow end-to-end

### 7.3 Questions to Ask

- Does this affect existing data? (Migration path?)
- Does this require approval workflow?
- Should this be program-level or project-level?
- What happens if parent entity is deleted?
- How does this display on mobile?
- What permissions are needed?
- Is this data sensitive?

---

## 8. PROJECT-SPECIFIC QUIRKS

### 8.1 Why Things Are The Way They Are

**Why custom Prisma client location?**
- Avoids conflicts with Next.js build process
- Keeps generated code out of node_modules
- Makes it explicit that it's generated code

**Why raw SQL in some API routes?**
- Prisma Client caching issues in development
- More control over complex queries
- Explicit about database operations

**Why snake_case in DTOs?**
- Matches PostgreSQL column naming
- Easier to map in raw SQL queries
- Consistent with database schema

**Why both Resource Plans and Cost Plans?**
- Different planning perspectives:
  - Resource Plans: Who works on what (people-centric)
  - Cost Plans: How much is spent where (finance-centric)
- Both feed into budget calculations

**Why Programs AND Projects?**
- Programs: Strategic multi-year initiatives
- Projects: Tactical work packages within programs
- Reflects SAFe (Scaled Agile Framework) methodology

### 8.2 Non-Obvious Behaviors

**Cost Center Inheritance:**
- Cost centers can be program-level (no project_id)
- Cost centers can be project-specific (has project_id)
- Project-specific ones "inherit" program context
- Budget tabs show inheritance UI

**FTE vs. Utilization:**
- FTE (Full-Time Equivalent): e.g., 0.5 = half time
- Utilization: Percentage of total capacity, e.g., 50%
- Sometimes these are the same, sometimes different
- Resource plans can use either

**Baseline Behavior:**
- Creating baseline copies current state
- Linked via `baselineId` foreign key
- Multiple entities reference baselines
- Baselines are never modified after creation

**Epic Release Status:**
- "backlog" = not started
- "implementing" = in progress
- "done" = completed
- EPICs can span multiple PIs

---

## 9. GLOSSARY OF ABBREVIATIONS

- **CHF** = Swiss Franc (currency)
- **FTE** = Full-Time Equivalent
- **LBC** = Leistungsbegleitende Koordination (service coordination cost center)
- **SLA** = Service Level Agreement
- **PI** = Program Increment (SAFe terminology)
- **SAFe** = Scaled Agile Framework
- **EPMZ** = Special cost rate type (exact meaning unclear, treat as enum value)
- **DLV** = Dienstleistungsvertrag (Service contract - field in cost centers)
- **DTO** = Data Transfer Object
- **CRUD** = Create, Read, Update, Delete

---

## 10. FOR FUTURE AI INSTANCES

### 10.1 How to Re-Orient Yourself

1. Read this KNOWLEDGE.md file completely
2. Read ARCHITECTURE.md for technical details
3. Review `prisma/schema.prisma` to understand data model
4. Look at `lib/types.ts` to see API contracts
5. Examine `app/budgets/page.tsx` as a complex example
6. Check recent chat history for context on current tasks

### 10.2 Critical Files to Understand

**Core Infrastructure:**
- `lib/prisma.ts` - Database connection singleton
- `lib/types.ts` - Type definitions and DTOs
- `lib/api.ts` - Frontend API client utilities
- `lib/formatters.ts` - Swiss number/currency formatting

**Key Pages:**
- `app/budgets/page.tsx` - Complex budget planning UI
- `app/ressourcenplanung/page.tsx` - Resource planning
- `app/istdaten/page.tsx` - Actual hours tracking
- `app/programme/[id]/page.tsx` - Program configuration

**Important Components:**
- `components/budgets/budget-cost-centers-tab.tsx` - Cost center management
- `components/budgets/budget-epics-tab.tsx` - Epic management
- `app-layout.tsx` - Main navigation and layout

### 10.3 Safe Areas to Modify

**Low Risk:**
- UI styling and layout (Tailwind classes)
- Adding new pages (create new route folders)
- Adding fields to existing forms
- Changing text labels and messages

**Medium Risk:**
- Adding new database fields (requires schema update)
- Modifying API routes (affects frontend)
- Changing validation rules
- Adding new components

**High Risk:**
- Changing database relationships
- Modifying core calculation logic
- Changing DTO structures (breaks API contract)
- Deleting or renaming database tables/columns

### 10.4 When You're Stuck

1. **Check the schema:** `prisma/schema.prisma` is the source of truth
2. **Look for patterns:** Find similar functionality and copy the pattern
3. **Use next-check:** Catch type errors early
4. **Test incrementally:** Don't write too much before testing
5. **Ask for clarification:** Some business logic is domain-specific

---

## 11. CURRENT STATE SNAPSHOT (January 20, 2025)

### 11.1 What Works
- ✅ Program and project management
- ✅ Team and role configuration
- ✅ Cost rate management
- ✅ Resource planning (multiple levels)
- ✅ Actual hours tracking
- ✅ Budget planning with approval workflow
- ✅ Cost center management (program and project level)
- ✅ Epic management
- ✅ Sprint/PI configuration
- ✅ Employee management (basic)
- ✅ Absence planning
- ✅ Database CRUD operations
- ✅ TypeScript strict mode compilation

### 11.2 Known Limitations
- ⚠️ No authentication/authorization enforcement
- ⚠️ No real-time updates (manual refresh needed)
- ⚠️ Limited reporting capabilities
- ⚠️ No export functionality (e.g., to Excel)
- ⚠️ No audit trail for changes
- ⚠️ No undo/redo functionality
- ⚠️ Baseline creation exists but limited usage
- ⚠️ No data validation at database level (only application level)
- ⚠️ No pagination on large lists
- ⚠️ German language only (no internationalization)

### 11.3 Recent Changes
- Removed duplicate cost center and epic tabs from program configuration
- Standardized terminology to "Kostenträger"
- Fixed build errors related to null/undefined type mismatches
- Fixed Set spread operator issues
- Fixed boolean types in SQL queries

### 11.4 Next Steps (Potential)
- Implement authentication and authorization
- Add reporting and analytics features
- Improve baseline usage for version comparison
- Add data export capabilities
- Implement pagination for large datasets
- Add audit logging
- Improve mobile responsiveness
- Add data import functionality
- Enhance validation and error messages

---

**END OF KNOWLEDGE BASE**

This document should be updated whenever significant changes are made to the project architecture, business logic, or technical implementation.
