# KALK - System Architecture

**Last Updated:** January 20, 2025

---

## 1. HIGH-LEVEL ARCHITECTURE

### 1.1 Architecture Pattern
**Full-Stack Next.js 14 Application (App Router)**

```
┌─────────────────────────────────────────────────────────┐
│                     CLIENT BROWSER                      │
│  ┌───────────────────────────────────────────────────┐  │
│  │  React Components (TypeScript + Tailwind CSS)    │  │
│  │  - Server Components (default, for data fetch)   │  │
│  │  - Client Components ('use client', for UX)      │  │
│  └───────────────────────────────────────────────────┘  │
│                          ▲                              │
│                          │ Fetch API / HTTP            │
│                          ▼                              │
│  ┌───────────────────────────────────────────────────┐  │
│  │       Next.js Server (Node.js Runtime)           │  │
│  │  ┌─────────────────────────────────────────────┐ │  │
│  │  │    API Routes (app/api/**/route.ts)        │ │  │
│  │  │  - REST endpoints (GET/POST/PATCH/DELETE)  │ │  │
│  │  │  - Request validation (Zod schemas)        │ │  │
│  │  │  - Business logic layer                    │ │  │
│  │  └─────────────────────────────────────────────┘ │  │
│  │                      ▲                            │  │
│  │                      │ Prisma ORM                 │  │
│  │                      ▼                            │  │
│  │  ┌─────────────────────────────────────────────┐ │  │
│  │  │   Prisma Client (Generated)                │ │  │
│  │  │   Location: app/generated/prisma           │ │  │
│  │  └─────────────────────────────────────────────┘ │  │
│  └───────────────────────────────────────────────────┘  │
│                          ▲                              │
│                          │ SQL (TCP 5432)              │
│                          ▼                              │
│  ┌───────────────────────────────────────────────────┐  │
│  │         PostgreSQL Database                       │  │
│  │  - Schema defined in prisma/schema.prisma        │  │
│  │  - 26+ tables with complex relationships         │  │
│  │  - Enums for type safety                         │  │
│  └───────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────┘
```

### 1.2 Technology Stack

**Frontend:**
- React 18 (Server & Client Components)
- TypeScript 5 (strict mode)
- Tailwind CSS 3.4 (utility-first styling)
- Shadcn/ui (component library based on Radix UI)
- Lucide React (icon library)
- React Hook Form + Zod (form validation)
- date-fns (date manipulation)
- Recharts (charts and graphs)

**Backend:**
- Next.js 14.2 (App Router, API routes)
- Prisma ORM 6.19 (database access)
- PostgreSQL (relational database)
- Zod 4.1 (runtime validation)

**Development:**
- TypeScript strict mode
- ESLint (Next.js config)
- tsx (TypeScript execution for scripts)

---

## 2. PROJECT STRUCTURE

### 2.1 Directory Layout

```
/tmp/ai-project-6dfada0b-5895-4b29-9313-0a77c93953db/
├── app/                          # Next.js App Router
│   ├── api/                      # API routes (backend)
│   │   ├── absences/
│   │   ├── cost-centers/         # Cost center CRUD
│   │   │   ├── route.ts          # GET (list), POST (create)
│   │   │   └── [id]/
│   │   │       └── route.ts      # GET (detail), PATCH (update), DELETE
│   │   ├── cost-plans/
│   │   ├── cost-rates/
│   │   ├── epics/
│   │   ├── mitarbeiter/
│   │   ├── programs/
│   │   ├── projects/
│   │   ├── resource-plans/
│   │   ├── sprints/
│   │   ├── teams/
│   │   └── ... (25+ API route groups)
│   │
│   ├── generated/                # Generated Prisma Client
│   │   └── prisma/
│   │
│   ├── budgets/                  # Budget planning page
│   │   └── page.tsx
│   ├── programme/                # Program management
│   │   ├── page.tsx              # Program list
│   │   └── [id]/
│   │       └── page.tsx          # Program detail/config
│   ├── ressourcenplanung/        # Resource planning page
│   │   └── page.tsx
│   ├── istdaten/                 # Actual hours tracking
│   │   └── page.tsx
│   ├── dashboard/
│   ├── mitarbeiterverwaltung/    # Employee management
│   ├── abwesenheitsplanung/      # Absence planning
│   └── ... (15+ page routes)
│
├── components/                   # React components
│   ├── ui/                       # Shadcn UI components
│   │   ├── button.tsx
│   │   ├── card.tsx
│   │   ├── dialog.tsx
│   │   ├── form.tsx
│   │   ├── table.tsx
│   │   └── ... (30+ UI components)
│   │
│   ├── budgets/                  # Budget-specific components
│   │   ├── budget-cost-centers-tab.tsx
│   │   └── budget-epics-tab.tsx
│   │
│   ├── programs/                 # Program-specific components
│   │   ├── program-form.tsx
│   │   └── tabs/
│   │       ├── projects-tab.tsx
│   │       ├── teams-tab.tsx
│   │       ├── cost-rates-tab.tsx
│   │       ├── iterations-tab.tsx
│   │       └── validation-tab.tsx
│   │
│   ├── app-layout.tsx            # Main app shell (nav, sidebar)
│   └── ... (other component groups)
│
├── lib/                          # Shared utilities & configs
│   ├── prisma.ts                 # Prisma client singleton
│   ├── types.ts                  # TypeScript types & DTOs
│   ├── api.ts                    # Frontend API utilities
│   ├── formatters.ts             # Number/currency formatting
│   ├── utils.ts                  # General utilities (cn, etc.)
│   └── auth.ts                   # Auth helpers (minimal)
│
├── prisma/                       # Database layer
│   ├── schema.prisma             # Database schema (814 lines)
│   └── prisma.config.ts          # Prisma configuration
│
├── scripts/                      # Utility scripts
│   ├── show-stats.ts             # Database statistics
│   ├── reset-resource-plans.ts
│   └── create-snapshot.ts
│
├── public/                       # Static assets
├── .next/                        # Next.js build output (gitignored)
├── node_modules/                 # Dependencies (gitignored)
│
├── package.json                  # Dependencies & scripts
├── tsconfig.json                 # TypeScript configuration
├── tailwind.config.ts            # Tailwind CSS configuration
├── next.config.js                # Next.js configuration
├── KNOWLEDGE.md                  # This AI's knowledge base
└── ARCHITECTURE.md               # This file
```

### 2.2 Key Files Explained

**`prisma/schema.prisma`**
- Defines all database tables, relationships, enums
- 26+ models (Program, Project, Team, CostCenter, etc.)
- Uses custom output path: `output = "../app/generated/prisma"`
- Single source of truth for data structure

**`lib/prisma.ts`**
- Creates singleton Prisma client instance
- Prevents multiple instances in development (hot reload issue)
- **CRITICAL:** Imports from `@/app/generated/prisma`, NOT `@prisma/client`

**`lib/types.ts`**
- All TypeScript interfaces and types
- Zod schemas for runtime validation
- DTO (Data Transfer Object) definitions with snake_case
- Internal types with camelCase

**`lib/api.ts`**
- Frontend utility: `fetchAPI<T>()` function
- Handles API calls with validation
- Throws errors that components can catch
- Uses Zod schemas to validate responses

**`components/app-layout.tsx`**
- Main application shell
- Navigation sidebar with all page links
- Responsive layout
- Theme provider integration

**`app/layout.tsx`**
- Root layout for entire app
- Loads fonts, global CSS
- Wraps app with theme and toast providers

---

## 3. DATA FLOW

### 3.1 Create Operation Flow

```
User fills form in UI Component (Client)
          ↓
Validates with react-hook-form + Zod
          ↓
Submits via fetch() to API route
          ↓
API Route: app/api/[entity]/route.ts POST
          ↓
Validates request body with Zod (again)
          ↓
Converts DTO (snake_case, undefined) → Prisma format (camelCase, null)
          ↓
Prisma Client: prisma.[entity].create()
          ↓
PostgreSQL: INSERT INTO ...
          ↓
Returns database row
          ↓
Converts back: Prisma (camelCase, null) → DTO (snake_case, undefined)
          ↓
API returns JSON with DTO
          ↓
UI Component receives response
          ↓
Updates local state with useState
          ↓
Shows success toast notification
          ↓
Refreshes data list
```

### 3.2 Read Operation Flow

**List View:**
```
Component mounts / user navigates
          ↓
useEffect() triggers
          ↓
fetchAPI<EntityDTO[]>('/api/entities?program_id=123', schema)
          ↓
API Route: app/api/[entity]/route.ts GET
          ↓
Parses query parameters (program_id, etc.)
          ↓
Prisma Client: prisma.[entity].findMany({ where: {...} })
          ↓
PostgreSQL: SELECT * FROM ...
          ↓
Returns array of database rows
          ↓
Maps each row: DB format → DTO format (null → undefined)
          ↓
API returns JSON array
          ↓
fetchAPI validates with Zod schema
          ↓
Component receives validated data
          ↓
setState([...data])
          ↓
React re-renders with data
          ↓
Table/list displays items
```

**Detail View:**
```
Similar flow but uses /api/[entity]/[id]
Prisma uses findUnique({ where: { id } })
Returns single object or 404 error
```

### 3.3 Update Operation Flow

```
User edits form
          ↓
Submits with PATCH method
          ↓
API Route: app/api/[entity]/[id]/route.ts PATCH
          ↓
Validates partial DTO (only changed fields)
          ↓
Converts undefined → null for SQL
          ↓
Prisma Client: prisma.[entity].update({ where: { id }, data: {...} })
          ↓
PostgreSQL: UPDATE ... SET ... WHERE id = ...
          ↓
Returns updated row
          ↓
Converts null → undefined for response
          ↓
Component receives updated DTO
          ↓
Updates local state
          ↓
Shows success toast
```

### 3.4 Delete Operation Flow

```
User clicks delete button
          ↓
Confirmation dialog appears
          ↓
User confirms
          ↓
DELETE request to /api/[entity]/[id]
          ↓
API Route: route.ts DELETE
          ↓
Checks for dependencies (optional, depends on entity)
          ↓
Prisma Client: prisma.[entity].delete({ where: { id } })
          ↓
PostgreSQL: DELETE FROM ... WHERE id = ...
          ↓
Returns success (or error if constraint violation)
          ↓
Component removes item from local state
          ↓
Shows success toast
```

---

## 4. DATABASE ARCHITECTURE

### 4.1 Schema Overview

**26 Main Models:**

1. **Program** - Top-level organizational unit
2. **Project** - Belongs to program
3. **Team** - Belongs to program, has roles
4. **Role** - Generic job function
5. **CostRate** - Pricing for team+role combination
6. **CostCenter** - Budget line item (LBC/SLA/Sonstiges)
7. **Epic** - Large work item
8. **ProgramIncrement (PI)** - Time period for planning
9. **Sprint** - 2-week iteration within PI
10. **ResourcePlan** - Allocation of person/role to work
11. **Mitarbeiter** - Employee
12. **ActualHour** - Real hours worked
13. **Absence** - Employee time off
14. **Budget** - Financial plan at program level
15. **CostPlan** - Detailed cost entries
16. **CreditPlan** - Credit/revenue planning
17. **Baseline** - Snapshot of plans
18. **StandardCostProfile** - Template for cost rates
19. **StandardCostProfileCategory** - Grouping for profiles
20. **KostenstellenTarif** - Cost center rates
21. **ServiceTypeMapping** - Maps services to types (Eigen/Fremd)
22. **ImportError** - Tracks data import issues
23. **TeamRoleAssignment** - Many-to-many: Team ↔ Role
24. **TeamCostRateAssignment** - Many-to-many: Team ↔ CostRate
25. **User** - System user
26. **UserPermission** - Access control

### 4.2 Core Relationships

**Primary Hierarchies:**

```
Program
  ├─► Projects (1:N)
  ├─► Teams (1:N)
  ├─► Cost Centers (1:N, program-level)
  ├─► Cost Rates (1:N)
  ├─► PIs (1:N)
  ├─► EPICs (1:N, via projects)
  └─► Resource Plans (1:N)

Project
  ├─► Cost Centers (1:N, project-specific)
  ├─► EPICs (1:N)
  ├─► Resource Plans (1:N)
  └─► Actual Hours (1:N)

Team
  ├─► Roles (N:N via TeamRoleAssignment)
  ├─► Cost Rates (N:N via TeamCostRateAssignment)
  └─► Resource Plans (1:N)

PI
  └─► Sprints (1:N)

Sprint
  └─► Resource Plans (1:N)
```

**Planning Relationships:**

```
ResourcePlan
  ├─► Program (N:1) - required
  ├─► Project (N:1) - optional
  ├─► Team (N:1) - required
  ├─► Role (N:1) - optional (if role-based planning)
  ├─► CostRate (N:1) - required for cost calculation
  ├─► Mitarbeiter (N:1) - optional (if employee-level planning)
  ├─► Sprint/PI (N:1) - optional (if time-boxed)
  └─► Baseline (N:1) - optional (if snapshotted)

CostPlan
  ├─► Program (N:1)
  ├─► Project (N:1) - optional
  ├─► CostCenter (N:1) - optional
  ├─► Epic (N:1) - optional
  └─► Baseline (N:1) - optional

ActualHour
  ├─► Mitarbeiter (N:1) - required (who worked)
  ├─► Project (N:1) - required (on what project)
  ├─► CostCenter (N:1) - optional (charged to which cost center)
  └─► Epic (N:1) - optional (toward which epic)
```

### 4.3 Important Enums

**Project/Program Status:**
- `planning` - Not started yet
- `active` - Currently running
- `on_hold` - Temporarily paused
- `completed` - Successfully finished
- `cancelled` - Terminated early

**Priority:**
- `low`, `medium`, `high`, `critical`

**ServiceType:**
- `eigenleistung` - Internal service (done by own employees)
- `fremdleistung` - External service (outsourced/purchased)

**CostCenterType:**
- `LBC` - Leistungsbegleitende Koordination (service coordination)
- `SLA` - Service Level Agreement
- `Sonstiges` - Other/miscellaneous

**ApprovalStatus:**
- `offen` - Open/pending approval
- `freigegeben` - Approved/released

**EpicReleaseStatus:**
- `backlog`, `implementing`, `done`

### 4.4 Key Constraints & Rules

**Uniqueness:**
- Program: `program_shortcut` is unique
- Project: `internal_id` is unique
- Team: `(program_id, name)` is unique
- CostCenter: `name` is unique within program
- Epic: `name` is unique within program

**Required Fields:**
- Almost all entities require: `id`, `created_date`, `updated_date`
- Most have `is_active` boolean (soft delete pattern)
- Programs/Projects require `name` and status
- Resource plans require `program_id`, `team_id`, `cost_rate_id`

**Optional Fields (commonly):**
- `description` - Many entities have optional description
- `project_id` - In multi-level entities (can be program or project level)
- `mitarbeiter_id` - In resource plans (role-based vs. employee-based)
- `baseline_id` - Most planning entities can be snapshotted

**Cascade Behaviors:**
- Most foreign keys use `onDelete: Cascade` (deleting parent deletes children)
- Some use `onDelete: SetNull` (e.g., optional project_id)
- Critical: Deleting a Program deletes ALL related data (projects, teams, plans)

---

## 5. API LAYER

### 5.1 REST API Conventions

**Endpoint Structure:**
```
/api/[entity-plural]/          - List (GET), Create (POST)
/api/[entity-plural]/[id]/     - Detail (GET), Update (PATCH), Delete (DELETE)
```

**Examples:**
```
GET    /api/programs                     - List all programs
POST   /api/programs                     - Create program
GET    /api/programs/[id]                - Get single program
PATCH  /api/programs/[id]                - Update program
DELETE /api/programs/[id]                - Delete program

GET    /api/cost-centers?program_id=xxx  - List cost centers for program
POST   /api/cost-centers                 - Create cost center
GET    /api/cost-centers/[id]            - Get cost center
PATCH  /api/cost-centers/[id]            - Update cost center
DELETE /api/cost-centers/[id]            - Delete cost center
```

### 5.2 Request/Response Patterns

**GET (List):**
```typescript
// Request
GET /api/projects?program_id=abc-123

// Response (200 OK)
[
  {
    "id": "proj-1",
    "name": "Project A",
    "program_id": "abc-123",
    "status": "active",
    "created_date": "2024-01-15T10:00:00.000Z",
    ...
  },
  ...
]
```

**POST (Create):**
```typescript
// Request
POST /api/projects
Content-Type: application/json

{
  "name": "New Project",
  "program_id": "abc-123",
  "project_type": "internal",
  "status": "planning"
}

// Response (200 OK or 201 Created)
{
  "id": "proj-new",
  "name": "New Project",
  "program_id": "abc-123",
  "project_type": "internal",
  "status": "planning",
  "created_date": "2025-01-20T12:00:00.000Z",
  "updated_date": "2025-01-20T12:00:00.000Z",
  ...
}
```

**PATCH (Update):**
```typescript
// Request (partial DTO, only changed fields)
PATCH /api/projects/proj-1
Content-Type: application/json

{
  "name": "Updated Name",
  "status": "active"
}

// Response (200 OK)
{
  "id": "proj-1",
  "name": "Updated Name",
  "status": "active",
  "updated_date": "2025-01-20T13:00:00.000Z",
  ...
}
```

**DELETE:**
```typescript
// Request
DELETE /api/projects/proj-1

// Response (200 OK or 204 No Content)
{
  "message": "Project deleted successfully"
}
```

**Error Response:**
```typescript
// Response (400 Bad Request, 404 Not Found, 500 Internal Server Error)
{
  "error": "Error message here",
  "details": "Additional context (optional)"
}
```

### 5.3 Query Parameters

**Common Patterns:**
- `?program_id=xxx` - Filter by program
- `?project_id=xxx` - Filter by project
- `?team_id=xxx` - Filter by team
- `?is_active=true` - Filter active only
- `?baseline_id=xxx` - Filter by baseline snapshot

**Example:**
```
GET /api/resource-plans?program_id=abc&project_id=xyz&sprint_id=123
```

### 5.4 Special API Routes

**Raw SQL Routes:**
Some API routes use `$queryRawUnsafe` instead of Prisma ORM:
- `app/api/cost-centers/route.ts` (POST)
- `app/api/cost-centers/[id]/route.ts` (PATCH)

**Reason:** Bypassing Prisma client cache issues, more control over complex queries

**Pattern:**
```typescript
const values: any[] = [name, description || null, isActive];
const result = await prisma.$queryRawUnsafe(sql, ...values) as any[];
```

**DevTools Routes:**
- `/api/devtools/check` - Database health check
- `/api/devtools/seed` - Seed sample data
- `/api/devtools/reset` - Reset database (DANGEROUS)

### 5.5 API Route Force Dynamic

**All API routes include:**
```typescript
export const dynamic = "force-dynamic";
export const revalidate = 0;
```

**Purpose:**
- Disables Next.js static optimization
- Forces fresh data on every request
- Prevents caching issues in development

---

## 6. FRONTEND ARCHITECTURE

### 6.1 Component Hierarchy

```
app/layout.tsx (Root)
  └─► AppLayout (components/app-layout.tsx)
       ├─► Sidebar Navigation
       ├─► Header
       └─► Main Content Area
            └─► Page Component (app/[route]/page.tsx)
                 ├─► Tab Navigation (if multi-section)
                 │    └─► TabContent Components
                 │         ├─► Data Table
                 │         ├─► Form Dialogs
                 │         └─► Action Buttons
                 │
                 └─► Or Single-Section Layout
                      ├─► Cards (Shadcn Card)
                      ├─► Forms (Shadcn Form + react-hook-form)
                      └─► Tables (Shadcn Table)
```

### 6.2 Server vs Client Components

**Server Components (Default):**
- Pages that don't need interactivity
- Static content
- Can fetch data directly (not yet used in this project)

**Client Components ('use client'):**
- Pages with forms, tables, interactive UI
- Uses useState, useEffect hooks
- Event handlers (onClick, onChange)
- Most pages in this app are client components due to interactivity

**Example:**
```typescript
// app/programme/page.tsx
"use client";  // ← Makes entire page a client component

import { useState, useEffect } from 'react';
// ... rest of component
```

### 6.3 State Management

**Local State (useState):**
- Used for component-specific state
- Examples: `programs`, `isLoading`, `isDialogOpen`
- No global state library (Redux, Zustand, etc.)

**Server State:**
- Fetched from API routes
- Stored in local state
- Refreshed manually (no auto-sync)

**Form State:**
- Managed by `react-hook-form`
- Validation via Zod schemas
- Examples: Program form, project form, cost center form

**Pattern:**
```typescript
const [data, setData] = useState<DTO[]>([]);
const [isLoading, setIsLoading] = useState(true);
const [error, setError] = useState<string | null>(null);

useEffect(() => {
  fetchData();
}, [dependency]);

async function fetchData() {
  try {
    setIsLoading(true);
    const result = await fetchAPI<DTO[]>('/api/endpoint', schema);
    setData(result);
  } catch (err: any) {
    setError(err.message);
    toast.error('Failed to load data');
  } finally {
    setIsLoading(false);
  }
}
```

### 6.4 Form Handling

**Standard Form Pattern:**
```typescript
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

const formSchema = z.object({
  name: z.string().min(1, 'Name required'),
  status: z.enum(['planning', 'active', 'completed']),
});

type FormData = z.infer<typeof formSchema>;

function MyForm() {
  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: '',
      status: 'planning',
    },
  });
  
  async function onSubmit(data: FormData) {
    try {
      await fetchAPI('/api/entity', schema, {
        method: 'POST',
        body: JSON.stringify(data),
      });
      toast.success('Saved!');
      form.reset();
    } catch (err) {
      toast.error('Failed to save');
    }
  }
  
  return <Form {...form}>...</Form>;
}
```

### 6.5 Data Tables

**Standard Table Pattern:**
```typescript
<Table>
  <TableHeader>
    <TableRow>
      <TableHead>Name</TableHead>
      <TableHead>Status</TableHead>
      <TableHead>Actions</TableHead>
    </TableRow>
  </TableHeader>
  <TableBody>
    {items.length === 0 ? (
      <TableRow>
        <TableCell colSpan={3}>No data</TableCell>
      </TableRow>
    ) : (
      items.map(item => (
        <TableRow key={item.id}>
          <TableCell>{item.name}</TableCell>
          <TableCell>{item.status}</TableCell>
          <TableCell>
            <Button onClick={() => handleEdit(item)}>Edit</Button>
          </TableCell>
        </TableRow>
      ))
    )}
  </TableBody>
</Table>
```

**Loading State:**
```typescript
{isLoading ? (
  <Skeleton className="h-[200px]" />
) : (
  <Table>...</Table>
)}
```

### 6.6 Dialogs & Modals

**Create/Edit Pattern:**
```typescript
const [isDialogOpen, setIsDialogOpen] = useState(false);
const [editingItem, setEditingItem] = useState<DTO | null>(null);

function handleCreate() {
  setEditingItem(null);
  setIsDialogOpen(true);
}

function handleEdit(item: DTO) {
  setEditingItem(item);
  setIsDialogOpen(true);
}

<Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
  <DialogContent>
    <DialogHeader>
      <DialogTitle>
        {editingItem ? 'Edit' : 'Create'} Item
      </DialogTitle>
    </DialogHeader>
    <Form onSubmit={handleSubmit}>...</Form>
  </DialogContent>
</Dialog>
```

---

## 7. KEY DEPENDENCIES

### 7.1 Critical Libraries

**@prisma/client** (6.19.0)
- ORM for database access
- Generated from schema
- Custom output path: `app/generated/prisma`

**next** (14.2.35)
- React framework
- App Router (file-based routing)
- API routes
- Server/Client components

**react** & **react-dom** (18.x)
- UI library
- Hooks: useState, useEffect, useCallback, useMemo

**typescript** (5.x)
- Type safety
- Strict mode enabled

**tailwindcss** (3.4.1)
- Utility-first CSS
- Configured with custom theme

**zod** (4.1.12)
- Runtime validation
- TypeScript type inference
- Used for DTO validation

**react-hook-form** (7.66.1)
- Form state management
- Validation integration with Zod

**sonner** (2.0.7)
- Toast notifications
- Shows success/error messages

**date-fns** (4.1.0)
- Date manipulation
- Formatting: `dd.MM.yyyy`

**lucide-react** (0.553.0)
- Icon library
- Examples: User, Calendar, BarChart

### 7.2 Shadcn/ui Components

All Radix UI primitives wrapped with Tailwind:
- Button, Input, Label, Select, Checkbox, Switch
- Card, Dialog, AlertDialog, Sheet, Popover
- Table, Tabs, Accordion, Separator
- Form, Skeleton, Badge, Avatar
- DropdownMenu, ContextMenu, HoverCard
- Progress, Slider, RadioGroup
- Tooltip, ScrollArea

### 7.3 Scripts

**npm run dev** - Start development server (port 3000)
**npm run build** - Build for production
**npm run start** - Start production server
**next-check** - TypeScript compilation check (custom command)
**npm run db:stats** - Show database statistics
**npm run db:reset-plans** - Reset resource plans
**npm run db:snapshot** - Create baseline snapshot

---

## 8. CONFIGURATION FILES

### 8.1 tsconfig.json
```json
{
  "compilerOptions": {
    "target": "ES2017",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,          // ← STRICT MODE (critical)
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": {
      "@/*": ["./*"]         // ← Import alias
    }
  }
}
```

### 8.2 next.config.js
```javascript
/** @type {import('next').NextConfig} */
const nextConfig = {};
module.exports = nextConfig;
```
(Minimal configuration, uses Next.js defaults)

### 8.3 tailwind.config.ts
- Extends default theme
- Custom colors for brand
- Includes Shadcn/ui customizations
- Animations via tailwindcss-animate plugin

### 8.4 prisma.config.ts
```typescript
export const config = {
  datasourceUrl: process.env.DATABASE_URL,
};
```

---

## 9. BUILD & DEPLOYMENT

### 9.1 Build Process

1. **Type Check:** `tsc --noEmit` (via next-check)
2. **Prisma Generate:** Generates client from schema
3. **Next.js Build:** Compiles pages and API routes
4. **Output:** `.next/` directory

**Critical for Build:**
- No TypeScript errors (strict mode)
- No ESLint errors
- Prisma client generated
- All imports resolve correctly

### 9.2 Known Build Issues & Fixes

**Issue 1: null vs undefined**
- Prisma returns `null`, DTOs use `undefined`
- Fix: Convert at API boundaries with `?? undefined` and `|| null`

**Issue 2: Set spread operator**
- Strict TS doesn't allow `[...new Set()]`
- Fix: Use `Array.from(new Set())`

**Issue 3: Boolean in SQL queries**
- `$queryRawUnsafe` types don't include boolean
- Fix: Type values array as `any[]`

### 9.3 Environment Variables

**Required:**
- `DATABASE_URL` - PostgreSQL connection string

**Optional:**
- `NEXT_PUBLIC_PROJECT_ID` - Project identifier
- `NEXT_PUBLIC_PROJECT_NAME` - Display name

---

## 10. TESTING & VERIFICATION

### 10.1 Manual Testing Workflow

1. **Check TypeScript:** `next-check`
2. **Check API:** Open browser dev tools, call endpoints
3. **Check UI:** Visual verification in browser
4. **Check Database:** Use Prisma Studio or SQL client

### 10.2 No Automated Tests

**Current State:**
- No unit tests
- No integration tests
- No E2E tests

**Manual verification is required for:**
- CRUD operations
- Form validation
- Data integrity
- UI responsiveness

---

## 11. PERFORMANCE CONSIDERATIONS

### 11.1 Current Bottlenecks

- No pagination (all lists load full dataset)
- No caching (every request hits database)
- No lazy loading of components
- No server-side rendering optimization

### 11.2 Database Query Patterns

- Mostly uses Prisma ORM (simple queries)
- Some raw SQL for complex joins
- No prepared statements or query optimization
- Relies on PostgreSQL default indexing

### 11.3 Frontend Performance

- Components re-render on state change
- No memoization (React.memo, useMemo)
- No virtual scrolling for large lists
- Standard React rendering

---

## 12. SECURITY

### 12.1 Current State

**Implemented:**
- Environment variables for secrets (DATABASE_URL)
- Zod validation for API inputs
- TypeScript type safety

**NOT Implemented:**
- Authentication (no login system)
- Authorization (no permission checks)
- CSRF protection
- Rate limiting
- Input sanitization beyond Zod
- SQL injection prevention (mostly handled by Prisma, but raw SQL exists)

**Assumption:** System is internal-only, behind corporate firewall

---

## 13. EXTENSION POINTS

### 13.1 Safe to Add

- New pages (create new folder in `app/`)
- New API routes (create new route group)
- New Shadcn components
- New database fields (update schema, generate, push)
- New validation schemas
- New utility functions in `lib/`

### 13.2 Requires Careful Consideration

- Changing existing database relationships
- Modifying DTO structures (breaks API contract)
- Changing cost calculation logic
- Adding authentication (affects all pages)
- Changing enum values (requires data migration)

### 13.3 Risky Changes

- Deleting database tables
- Changing primary keys
- Modifying Prisma client output location
- Changing TypeScript strict mode
- Modifying Next.js routing structure

---

**END OF ARCHITECTURE DOCUMENT**

This document should be updated when:
- New major features are added
- Architecture patterns change
- New dependencies are introduced
- Database schema significantly evolves
