-- CreateEnum
CREATE TYPE "ProgramStatus" AS ENUM ('planning', 'active', 'on_hold', 'completed', 'cancelled');

-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('planning', 'active', 'on_hold', 'completed', 'cancelled');

-- CreateEnum
CREATE TYPE "Priority" AS ENUM ('low', 'medium', 'high', 'critical');

-- CreateEnum
CREATE TYPE "ProjectType" AS ENUM ('internal', 'customer');

-- CreateEnum
CREATE TYPE "EpicReleaseStatus" AS ENUM ('backlog', 'implementing', 'done');

-- CreateEnum
CREATE TYPE "EpicType" AS ENUM ('personal_team', 'personal_management', 'material');

-- CreateEnum
CREATE TYPE "CostPlanPeriodType" AS ENUM ('month', 'year', 'total');

-- CreateEnum
CREATE TYPE "CostPlanStatus" AS ENUM ('planned', 'accrued', 'invoiced');

-- CreateEnum
CREATE TYPE "BudgetStatus" AS ENUM ('planned', 'approved', 'rejected');

-- CreateEnum
CREATE TYPE "ServiceType" AS ENUM ('eigenleistung', 'fremdleistung');

-- CreateEnum
CREATE TYPE "PeriodType" AS ENUM ('total', 'year');

-- CreateEnum
CREATE TYPE "CostCenterType" AS ENUM ('LBC', 'SLA', 'Sonstiges');

-- CreateEnum
CREATE TYPE "ApprovalStatus" AS ENUM ('offen', 'freigegeben', 'abgeschlossen');

-- CreateEnum
CREATE TYPE "RateType" AS ENUM ('standard', 'epmz');

-- CreateEnum
CREATE TYPE "FteType" AS ENUM ('intern', 'extern');

-- CreateEnum
CREATE TYPE "BaselineType" AS ENUM ('projekt', 'pi');

-- CreateEnum
CREATE TYPE "CronRunStatus" AS ENUM ('success', 'error', 'running');

-- CreateEnum
CREATE TYPE "CronMode" AS ENUM ('combined', 'individual');

-- CreateTable
CREATE TABLE "programs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "program_shortcut" TEXT NOT NULL,
    "description" TEXT,
    "status" "ProgramStatus" NOT NULL DEFAULT 'planning',
    "start_date" DATE,
    "end_date" DATE,
    "initialization_start_date" DATE,
    "initialization_end_date" DATE,
    "execution_start_date" DATE,
    "execution_end_date" DATE,
    "closure_start_date" DATE,
    "closure_end_date" DATE,
    "total_budget" DECIMAL,
    "program_manager" TEXT,
    "priority" "Priority" NOT NULL DEFAULT 'medium',
    "attendance_factor" DECIMAL,
    "daily_hours" DECIMAL DEFAULT 8.4,
    "pi_cadence" INTEGER DEFAULT 10,
    "pmo" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deadline" DATE,

    CONSTRAINT "programs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "internal_id" TEXT NOT NULL,
    "description" TEXT,
    "program_id" UUID NOT NULL,
    "project_type" "ProjectType" NOT NULL DEFAULT 'internal',
    "status" "ProjectStatus" NOT NULL DEFAULT 'planning',
    "start_date" DATE,
    "end_date" DATE,
    "initialization_start_date" DATE,
    "initialization_end_date" DATE,
    "execution_start_date" DATE,
    "execution_end_date" DATE,
    "closure_start_date" DATE,
    "closure_end_date" DATE,
    "budget" DECIMAL,
    "project_manager" TEXT,
    "priority" "Priority" NOT NULL DEFAULT 'medium',
    "progress" INTEGER DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "active_baseline_id" UUID,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cached_plan_costs" DECIMAL,
    "plan_costs_updated_at" TIMESTAMPTZ(6),

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_actual_costs_snapshots" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "program_deadline" DATE,
    "actual_costs_to_deadline" DECIMAL NOT NULL,
    "calculated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "budget_reference" DECIMAL,
    "budget_usage" DECIMAL,

    CONSTRAINT "project_actual_costs_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_plan_costs_breakdowns" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "program_deadline" DATE,
    "plan_costs_personal" DECIMAL NOT NULL,
    "plan_costs_sachmittel" DECIMAL NOT NULL,
    "calculated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_plan_costs_breakdowns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_ist_costs_breakdowns" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "program_deadline" DATE,
    "ist_costs_personal" DECIMAL NOT NULL,
    "ist_costs_sachmittel" DECIMAL NOT NULL,
    "calculated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_ist_costs_breakdowns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cost_center_actual_costs_snapshots" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "cost_center_id" UUID NOT NULL,
    "program_deadline" DATE,
    "actual_costs_to_deadline" DECIMAL NOT NULL,
    "calculated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "budget_reference" DECIMAL,
    "budget_usage" DECIMAL,

    CONSTRAINT "cost_center_actual_costs_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "epic_actual_costs_snapshots" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "epic_id" UUID NOT NULL,
    "program_deadline" DATE,
    "actual_costs_to_deadline" DECIMAL NOT NULL,
    "calculated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "budget_reference" DECIMAL,
    "budget_usage" DECIMAL,

    CONSTRAINT "epic_actual_costs_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "teams" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "description" TEXT,
    "program_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "teams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "description" TEXT,
    "type" TEXT NOT NULL DEFAULT 'intern',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cost_rates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "program_id" UUID NOT NULL,
    "standard_cost_profile_id" UUID NOT NULL,
    "user_id" TEXT,
    "rate_type" "RateType" NOT NULL DEFAULT 'standard',
    "billing_rate" DECIMAL NOT NULL,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "is_epmz" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cost_rates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cost_centers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "description" TEXT,
    "type" "CostCenterType" NOT NULL DEFAULT 'LBC',
    "dlv" TEXT,
    "budget" DECIMAL DEFAULT 0,
    "currency" TEXT DEFAULT 'CHF',
    "approval_status" "ApprovalStatus" NOT NULL DEFAULT 'offen',
    "url_link" TEXT,
    "program_id" UUID NOT NULL,
    "project_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "end_date" DATE,
    "owner_id" UUID,
    "start_date" DATE,

    CONSTRAINT "cost_centers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "standard_cost_profiles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "internal_id" TEXT,
    "external_id" TEXT,
    "name" TEXT NOT NULL,
    "category" TEXT,
    "default_fte_type" TEXT NOT NULL DEFAULT 'extern',
    "yearly_rates" JSONB,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "standard_cost_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "standard_cost_profile_categories" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "description" TEXT,
    "order_index" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "standard_cost_profile_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kostenstellen_tarif" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "cost_center_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "main_department" TEXT NOT NULL,
    "yearly_rates" JSONB NOT NULL,
    "fte_type" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kostenstellen_tarif_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "epics" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "description" TEXT,
    "program_id" UUID NOT NULL,
    "project_id" UUID,
    "cost_center_id" UUID NOT NULL,
    "type" "EpicType" NOT NULL DEFAULT 'personal_team',
    "cost_accounting_circle" TEXT,
    "jira_id" TEXT,
    "jira_link" TEXT,
    "release_status" "EpicReleaseStatus" NOT NULL DEFAULT 'backlog',
    "start_date" DATE,
    "end_date" DATE,
    "budget" DECIMAL,
    "story_points" INTEGER,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "psp_elements" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "owner_id" UUID,

    CONSTRAINT "epics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "program_increments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "program_id" UUID NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "program_increments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sprints" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "program_increment_id" UUID NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sprints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resource_plans" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "program_id" UUID NOT NULL,
    "project_id" UUID,
    "team_id" UUID NOT NULL,
    "role_id" UUID,
    "cost_rate_id" UUID NOT NULL,
    "utilization_percentage" DOUBLE PRECISION DEFAULT 100,
    "planning_level" TEXT NOT NULL DEFAULT 'rough',
    "fte_type" TEXT,
    "mitarbeiter_id" UUID,
    "cost_center" TEXT,
    "planning_date" DATE,
    "sprint_id" UUID,
    "pi_id" UUID,
    "calculated_costs" DECIMAL,
    "baseline_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "resource_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "absences" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "user_name" TEXT NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "absence_percentage" INTEGER DEFAULT 100,
    "absence_type" TEXT NOT NULL DEFAULT 'Urlaub',
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'Eingereicht',
    "approved_by" TEXT,
    "approved_date" TIMESTAMPTZ(6),
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "absences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "standard_calendar_entries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "entry_type" TEXT NOT NULL,
    "description" TEXT,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "standard_calendar_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mitarbeiter" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "personal_number" TEXT NOT NULL,
    "last_name" TEXT NOT NULL,
    "first_name" TEXT NOT NULL,
    "email" TEXT,
    "anstellung" "FteType",
    "supplier" TEXT,
    "cost_centers" JSONB,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "departement" TEXT DEFAULT 'EFD',
    "verwaltungseinheit" TEXT DEFAULT 'BIT',

    CONSTRAINT "mitarbeiter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "actual_hours" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "program_id" UUID,
    "project_id" UUID,
    "booking_date" DATE NOT NULL,
    "employee_name" TEXT,
    "psp_element" TEXT,
    "epic_name" TEXT,
    "service_type" TEXT,
    "role_name" TEXT,
    "fte_type" TEXT,
    "hours" DECIMAL,
    "calculated_costs" DECIMAL,
    "has_errors" BOOLEAN DEFAULT false,
    "import_date" TIMESTAMPTZ(6),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accounting_text" TEXT,
    "long_text" TEXT,
    "personnel_number" TEXT,
    "sender_cost_center" TEXT,
    "service_type_code" TEXT,
    "short_text" TEXT,
    "status" TEXT,

    CONSTRAINT "actual_hours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "baselines" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "program_id" UUID,
    "project_id" UUID,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "baseline_date" DATE NOT NULL,
    "snapshot_data" JSONB,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "baselines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "basisplanungen" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "program_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "baseline_type" "BaselineType" NOT NULL DEFAULT 'projekt',
    "number" INTEGER NOT NULL,
    "pi_id" UUID,
    "baseline_date" DATE NOT NULL,
    "start_date" DATE,
    "end_date" DATE,
    "stichtag" DATE,
    "personal_costs" DECIMAL,
    "sachmittel_costs" DECIMAL,
    "total_costs" DECIMAL,
    "saved_by" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "basisplanungen_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "basisplanung_data_dump_rows" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "basisplanung_id" UUID NOT NULL,
    "name" TEXT,
    "personalnummer" TEXT,
    "anstellung" TEXT,
    "personaltyp" TEXT,
    "kostentyp" TEXT,
    "kostenart" TEXT,
    "lieferant" TEXT,
    "kostentraeger" TEXT,
    "epic" TEXT,
    "psp" TEXT,
    "jahr" INTEGER NOT NULL,
    "monat" INTEGER NOT NULL,
    "tag" INTEGER NOT NULL,
    "planungsversion" TEXT NOT NULL,
    "programm" TEXT NOT NULL,
    "pi" TEXT,
    "sprint" TEXT,
    "el_fl" TEXT,
    "projekt" TEXT,
    "projekttyp" TEXT,
    "team" TEXT,
    "rolle" TEXT,
    "einsatzprofil" TEXT,
    "kostenstelle" TEXT,
    "kostenstellenName" TEXT,
    "sachmittelstatus" TEXT,
    "investitionskosten" TEXT,
    "kostensatz" DECIMAL,
    "stundenIst" DECIMAL,
    "stundenPlan" DECIMAL,
    "stundenTotal" DECIMAL,
    "kostenIst" DECIMAL,
    "kostenPlan" DECIMAL,
    "kostenTotal" DECIMAL,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "basisplanung_data_dump_rows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "budgets" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "program_id" UUID,
    "project_id" UUID,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "amount" DECIMAL,
    "approved_amount" DECIMAL,
    "service_type" "ServiceType",
    "period_type" "PeriodType",
    "status" "BudgetStatus" DEFAULT 'planned',
    "fiscal_year" INTEGER,
    "year" INTEGER,
    "baseline_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "budgets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cost_plans" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "program_id" UUID,
    "project_id" UUID,
    "epic_id" UUID,
    "name" TEXT,
    "description" TEXT,
    "cost_category" TEXT,
    "supplier" TEXT,
    "subject" TEXT,
    "comment" TEXT,
    "contract_value" DECIMAL,
    "amount" DECIMAL,
    "period_type" "CostPlanPeriodType",
    "month" INTEGER,
    "year" INTEGER,
    "status" "CostPlanStatus" DEFAULT 'planned',
    "baseline_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_investment_cost" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "cost_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credit_plans" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "program_id" UUID,
    "project_id" UUID,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "planned_amount" DECIMAL,
    "planned_date" DATE,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "credit_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_type_mappings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "program_id" UUID,
    "service_type" TEXT NOT NULL,
    "role_id" UUID,
    "role_name" TEXT,
    "description" TEXT,
    "standard_cost_profile_id" UUID,
    "fte_type" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_type_mappings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_errors" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "program_id" UUID,
    "import_date" TIMESTAMPTZ(6) NOT NULL,
    "error_type" TEXT,
    "error_message" TEXT,
    "row_data" JSONB,
    "is_resolved" BOOLEAN DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "import_errors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_role_assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "team_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "program_id" UUID NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "team_role_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_cost_rate_assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "team_id" UUID NOT NULL,
    "cost_rate_id" UUID NOT NULL,
    "program_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "team_cost_rate_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "budget_change_history" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "entity_type" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "entity_name" TEXT NOT NULL,
    "budget" DECIMAL,
    "start_date" DATE,
    "end_date" DATE,
    "remark" TEXT NOT NULL,
    "changed_by" TEXT NOT NULL,
    "changed_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "budget_change_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" TEXT,
    "full_name" TEXT,
    "role" TEXT DEFAULT 'user',
    "default_program_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "keycloak_sub" TEXT,
    "app_role" TEXT,
    "assigned_program_id" UUID,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_permissions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "program_id" UUID,
    "project_id" UUID,
    "role" TEXT NOT NULL,
    "granted_by" UUID,
    "granted_date" TIMESTAMPTZ(6) DEFAULT CURRENT_TIMESTAMP,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cron_settings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "singleton" BOOLEAN NOT NULL DEFAULT true,
    "mode" "CronMode" NOT NULL DEFAULT 'individual',
    "combined_schedule" TEXT NOT NULL DEFAULT '0 3 * * *',
    "combined_enabled" BOOLEAN NOT NULL DEFAULT false,
    "combined_last_run_at" TIMESTAMPTZ(6),
    "combined_last_run_status" "CronRunStatus",
    "combined_last_run_message" TEXT,
    "combined_last_run_duration_ms" INTEGER,
    "combined_next_run_at" TIMESTAMPTZ(6),
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cron_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cron_jobs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "job_type" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "schedule" TEXT NOT NULL DEFAULT '0 3 * * *',
    "last_run_at" TIMESTAMPTZ(6),
    "last_run_status" "CronRunStatus",
    "last_run_message" TEXT,
    "last_run_duration_ms" INTEGER,
    "next_run_at" TIMESTAMPTZ(6),
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cron_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "absence_settings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "singleton" BOOLEAN NOT NULL DEFAULT true,
    "cutoff_date" DATE,
    "created_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "absence_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_programs_is_active" ON "programs"("is_active");

-- CreateIndex
CREATE INDEX "idx_programs_status" ON "programs"("status");

-- CreateIndex
CREATE INDEX "idx_programs_created_at" ON "programs"("created_date");

-- CreateIndex
CREATE INDEX "idx_projects_program_id" ON "projects"("program_id");

-- CreateIndex
CREATE INDEX "idx_projects_is_active" ON "projects"("is_active");

-- CreateIndex
CREATE INDEX "idx_projects_status" ON "projects"("status");

-- CreateIndex
CREATE UNIQUE INDEX "project_actual_costs_snapshots_project_id_key" ON "project_actual_costs_snapshots"("project_id");

-- CreateIndex
CREATE INDEX "idx_actual_costs_snapshot_project_id" ON "project_actual_costs_snapshots"("project_id");

-- CreateIndex
CREATE UNIQUE INDEX "project_plan_costs_breakdowns_project_id_key" ON "project_plan_costs_breakdowns"("project_id");

-- CreateIndex
CREATE INDEX "idx_plan_costs_breakdown_project_id" ON "project_plan_costs_breakdowns"("project_id");

-- CreateIndex
CREATE UNIQUE INDEX "project_ist_costs_breakdowns_project_id_key" ON "project_ist_costs_breakdowns"("project_id");

-- CreateIndex
CREATE INDEX "idx_ist_costs_breakdown_project_id" ON "project_ist_costs_breakdowns"("project_id");

-- CreateIndex
CREATE UNIQUE INDEX "cost_center_actual_costs_snapshots_cost_center_id_key" ON "cost_center_actual_costs_snapshots"("cost_center_id");

-- CreateIndex
CREATE INDEX "idx_actual_costs_snapshot_cost_center_id" ON "cost_center_actual_costs_snapshots"("cost_center_id");

-- CreateIndex
CREATE UNIQUE INDEX "epic_actual_costs_snapshots_epic_id_key" ON "epic_actual_costs_snapshots"("epic_id");

-- CreateIndex
CREATE INDEX "idx_actual_costs_snapshot_epic_id" ON "epic_actual_costs_snapshots"("epic_id");

-- CreateIndex
CREATE INDEX "idx_teams_program_id" ON "teams"("program_id");

-- CreateIndex
CREATE INDEX "idx_teams_project_id" ON "teams"("project_id");

-- CreateIndex
CREATE INDEX "idx_teams_is_active" ON "teams"("is_active");

-- CreateIndex
CREATE INDEX "idx_cost_rates_program_id" ON "cost_rates"("program_id");

-- CreateIndex
CREATE INDEX "idx_cost_rates_standard_cost_profile_id" ON "cost_rates"("standard_cost_profile_id");

-- CreateIndex
CREATE INDEX "idx_cost_rates_valid_from" ON "cost_rates"("valid_from");

-- CreateIndex
CREATE INDEX "idx_cost_rates_is_active" ON "cost_rates"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "standard_cost_profile_categories_name_key" ON "standard_cost_profile_categories"("name");

-- CreateIndex
CREATE UNIQUE INDEX "kostenstellen_tarif_cost_center_id_key" ON "kostenstellen_tarif"("cost_center_id");

-- CreateIndex
CREATE INDEX "idx_kostenstellen_tarif_cost_center_id" ON "kostenstellen_tarif"("cost_center_id");

-- CreateIndex
CREATE INDEX "idx_kostenstellen_tarif_is_active" ON "kostenstellen_tarif"("is_active");

-- CreateIndex
CREATE INDEX "idx_epics_program_id" ON "epics"("program_id");

-- CreateIndex
CREATE INDEX "idx_epics_project_id" ON "epics"("project_id");

-- CreateIndex
CREATE INDEX "idx_epics_cost_center_id" ON "epics"("cost_center_id");

-- CreateIndex
CREATE INDEX "idx_epics_owner_id" ON "epics"("owner_id");

-- CreateIndex
CREATE INDEX "idx_epics_is_active" ON "epics"("is_active");

-- CreateIndex
CREATE INDEX "idx_program_increments_program_id" ON "program_increments"("program_id");

-- CreateIndex
CREATE INDEX "idx_program_increments_start_date" ON "program_increments"("start_date");

-- CreateIndex
CREATE INDEX "idx_sprints_program_increment_id" ON "sprints"("program_increment_id");

-- CreateIndex
CREATE INDEX "idx_sprints_start_date" ON "sprints"("start_date");

-- CreateIndex
CREATE INDEX "idx_resource_plans_program_id" ON "resource_plans"("program_id");

-- CreateIndex
CREATE INDEX "idx_resource_plans_project_id" ON "resource_plans"("project_id");

-- CreateIndex
CREATE INDEX "idx_resource_plans_team_id" ON "resource_plans"("team_id");

-- CreateIndex
CREATE INDEX "idx_resource_plans_fte_type" ON "resource_plans"("fte_type");

-- CreateIndex
CREATE INDEX "idx_resource_plans_mitarbeiter_id" ON "resource_plans"("mitarbeiter_id");

-- CreateIndex
CREATE INDEX "idx_resource_plans_cost_center" ON "resource_plans"("cost_center");

-- CreateIndex
CREATE INDEX "idx_resource_plans_planning_date" ON "resource_plans"("planning_date");

-- CreateIndex
CREATE INDEX "idx_resource_plans_sprint_id" ON "resource_plans"("sprint_id");

-- CreateIndex
CREATE INDEX "idx_resource_plans_pi_id" ON "resource_plans"("pi_id");

-- CreateIndex
CREATE INDEX "idx_resource_plans_baseline_id" ON "resource_plans"("baseline_id");

-- CreateIndex
CREATE INDEX "idx_resource_plans_is_active" ON "resource_plans"("is_active");

-- CreateIndex
CREATE INDEX "idx_absences_user_id" ON "absences"("user_id");

-- CreateIndex
CREATE INDEX "idx_absences_start_date" ON "absences"("start_date");

-- CreateIndex
CREATE INDEX "idx_absences_status" ON "absences"("status");

-- CreateIndex
CREATE INDEX "idx_standard_calendar_start_date" ON "standard_calendar_entries"("start_date");

-- CreateIndex
CREATE INDEX "idx_standard_calendar_entry_type" ON "standard_calendar_entries"("entry_type");

-- CreateIndex
CREATE UNIQUE INDEX "mitarbeiter_personal_number_key" ON "mitarbeiter"("personal_number");

-- CreateIndex
CREATE INDEX "idx_mitarbeiter_personal_number" ON "mitarbeiter"("personal_number");

-- CreateIndex
CREATE INDEX "idx_mitarbeiter_is_active" ON "mitarbeiter"("is_active");

-- CreateIndex
CREATE INDEX "idx_mitarbeiter_departement" ON "mitarbeiter"("departement");

-- CreateIndex
CREATE INDEX "idx_mitarbeiter_verwaltungseinheit" ON "mitarbeiter"("verwaltungseinheit");

-- CreateIndex
CREATE INDEX "idx_actual_hours_program_id" ON "actual_hours"("program_id");

-- CreateIndex
CREATE INDEX "idx_actual_hours_project_id" ON "actual_hours"("project_id");

-- CreateIndex
CREATE INDEX "idx_actual_hours_booking_date" ON "actual_hours"("booking_date");

-- CreateIndex
CREATE INDEX "idx_actual_hours_employee_name" ON "actual_hours"("employee_name");

-- CreateIndex
CREATE INDEX "idx_actual_hours_personnel_number" ON "actual_hours"("personnel_number");

-- CreateIndex
CREATE INDEX "idx_actual_hours_has_errors" ON "actual_hours"("has_errors");

-- CreateIndex
CREATE UNIQUE INDEX "actual_hours_personnel_number_booking_date_sender_cost_cent_key" ON "actual_hours"("personnel_number", "booking_date", "sender_cost_center", "service_type", "psp_element", "accounting_text", "short_text", "long_text");

-- CreateIndex
CREATE INDEX "idx_baselines_program_id" ON "baselines"("program_id");

-- CreateIndex
CREATE INDEX "idx_baselines_project_id" ON "baselines"("project_id");

-- CreateIndex
CREATE INDEX "idx_baselines_baseline_date" ON "baselines"("baseline_date");

-- CreateIndex
CREATE INDEX "idx_basisplanungen_program_id" ON "basisplanungen"("program_id");

-- CreateIndex
CREATE INDEX "idx_basisplanungen_project_id" ON "basisplanungen"("project_id");

-- CreateIndex
CREATE INDEX "idx_basisplanungen_pi_id" ON "basisplanungen"("pi_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_basisplanungen_project_number" ON "basisplanungen"("project_id", "number");

-- CreateIndex
CREATE INDEX "idx_bpdump_basisplanung_id" ON "basisplanung_data_dump_rows"("basisplanung_id");

-- CreateIndex
CREATE INDEX "idx_bpdump_basisplanung_period" ON "basisplanung_data_dump_rows"("basisplanung_id", "jahr", "monat");

-- CreateIndex
CREATE INDEX "idx_bpdump_kostentyp" ON "basisplanung_data_dump_rows"("kostentyp");

-- CreateIndex
CREATE INDEX "idx_bpdump_planungsversion" ON "basisplanung_data_dump_rows"("planungsversion");

-- CreateIndex
CREATE INDEX "idx_budgets_program_id" ON "budgets"("program_id");

-- CreateIndex
CREATE INDEX "idx_budgets_project_id" ON "budgets"("project_id");

-- CreateIndex
CREATE INDEX "idx_budgets_service_type" ON "budgets"("service_type");

-- CreateIndex
CREATE INDEX "idx_budgets_period_type" ON "budgets"("period_type");

-- CreateIndex
CREATE INDEX "idx_budgets_status" ON "budgets"("status");

-- CreateIndex
CREATE INDEX "idx_budgets_year" ON "budgets"("year");

-- CreateIndex
CREATE INDEX "idx_budgets_baseline_id" ON "budgets"("baseline_id");

-- CreateIndex
CREATE INDEX "idx_budgets_is_active" ON "budgets"("is_active");

-- CreateIndex
CREATE INDEX "idx_cost_plans_program_id" ON "cost_plans"("program_id");

-- CreateIndex
CREATE INDEX "idx_cost_plans_project_id" ON "cost_plans"("project_id");

-- CreateIndex
CREATE INDEX "idx_cost_plans_epic_id" ON "cost_plans"("epic_id");

-- CreateIndex
CREATE INDEX "idx_cost_plans_cost_category" ON "cost_plans"("cost_category");

-- CreateIndex
CREATE INDEX "idx_cost_plans_year" ON "cost_plans"("year");

-- CreateIndex
CREATE INDEX "idx_cost_plans_month" ON "cost_plans"("month");

-- CreateIndex
CREATE INDEX "idx_cost_plans_status" ON "cost_plans"("status");

-- CreateIndex
CREATE INDEX "idx_cost_plans_baseline_id" ON "cost_plans"("baseline_id");

-- CreateIndex
CREATE INDEX "idx_cost_plans_is_active" ON "cost_plans"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_name_key" ON "suppliers"("name");

-- CreateIndex
CREATE INDEX "idx_suppliers_name" ON "suppliers"("name");

-- CreateIndex
CREATE INDEX "idx_suppliers_is_active" ON "suppliers"("is_active");

-- CreateIndex
CREATE INDEX "idx_credit_plans_program_id" ON "credit_plans"("program_id");

-- CreateIndex
CREATE INDEX "idx_credit_plans_project_id" ON "credit_plans"("project_id");

-- CreateIndex
CREATE INDEX "idx_credit_plans_planned_date" ON "credit_plans"("planned_date");

-- CreateIndex
CREATE INDEX "idx_service_type_mappings_program_id" ON "service_type_mappings"("program_id");

-- CreateIndex
CREATE INDEX "idx_service_type_mappings_role_id" ON "service_type_mappings"("role_id");

-- CreateIndex
CREATE INDEX "idx_service_type_mappings_service_type" ON "service_type_mappings"("service_type");

-- CreateIndex
CREATE INDEX "idx_service_type_mappings_standard_cost_profile_id" ON "service_type_mappings"("standard_cost_profile_id");

-- CreateIndex
CREATE INDEX "idx_import_errors_program_id" ON "import_errors"("program_id");

-- CreateIndex
CREATE INDEX "idx_import_errors_import_date" ON "import_errors"("import_date");

-- CreateIndex
CREATE INDEX "idx_import_errors_is_resolved" ON "import_errors"("is_resolved");

-- CreateIndex
CREATE INDEX "idx_team_role_assignments_program_id" ON "team_role_assignments"("program_id");

-- CreateIndex
CREATE UNIQUE INDEX "team_role_assignments_team_id_role_id_key" ON "team_role_assignments"("team_id", "role_id");

-- CreateIndex
CREATE INDEX "idx_team_cost_rate_assignments_program_id" ON "team_cost_rate_assignments"("program_id");

-- CreateIndex
CREATE UNIQUE INDEX "team_cost_rate_assignments_team_id_cost_rate_id_key" ON "team_cost_rate_assignments"("team_id", "cost_rate_id");

-- CreateIndex
CREATE INDEX "idx_budget_change_history_entity" ON "budget_change_history"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "idx_budget_change_history_date" ON "budget_change_history"("changed_date");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_keycloak_sub_key" ON "users"("keycloak_sub");

-- CreateIndex
CREATE INDEX "idx_users_is_active" ON "users"("is_active");

-- CreateIndex
CREATE INDEX "idx_user_permissions_user_id" ON "user_permissions"("user_id");

-- CreateIndex
CREATE INDEX "idx_user_permissions_program_id" ON "user_permissions"("program_id");

-- CreateIndex
CREATE INDEX "idx_user_permissions_project_id" ON "user_permissions"("project_id");

-- CreateIndex
CREATE INDEX "idx_user_permissions_is_active" ON "user_permissions"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "cron_settings_singleton_key" ON "cron_settings"("singleton");

-- CreateIndex
CREATE UNIQUE INDEX "cron_jobs_job_type_key" ON "cron_jobs"("job_type");

-- CreateIndex
CREATE UNIQUE INDEX "absence_settings_singleton_key" ON "absence_settings"("singleton");

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_active_baseline_id_fkey" FOREIGN KEY ("active_baseline_id") REFERENCES "baselines"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_actual_costs_snapshots" ADD CONSTRAINT "project_actual_costs_snapshots_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_plan_costs_breakdowns" ADD CONSTRAINT "project_plan_costs_breakdowns_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_ist_costs_breakdowns" ADD CONSTRAINT "project_ist_costs_breakdowns_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cost_center_actual_costs_snapshots" ADD CONSTRAINT "cost_center_actual_costs_snapshots_cost_center_id_fkey" FOREIGN KEY ("cost_center_id") REFERENCES "cost_centers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "epic_actual_costs_snapshots" ADD CONSTRAINT "epic_actual_costs_snapshots_epic_id_fkey" FOREIGN KEY ("epic_id") REFERENCES "epics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teams" ADD CONSTRAINT "teams_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teams" ADD CONSTRAINT "teams_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cost_rates" ADD CONSTRAINT "cost_rates_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cost_rates" ADD CONSTRAINT "cost_rates_standard_cost_profile_id_fkey" FOREIGN KEY ("standard_cost_profile_id") REFERENCES "standard_cost_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cost_centers" ADD CONSTRAINT "cost_centers_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "mitarbeiter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cost_centers" ADD CONSTRAINT "cost_centers_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cost_centers" ADD CONSTRAINT "cost_centers_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "epics" ADD CONSTRAINT "epics_cost_center_id_fkey" FOREIGN KEY ("cost_center_id") REFERENCES "cost_centers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "epics" ADD CONSTRAINT "epics_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "mitarbeiter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "epics" ADD CONSTRAINT "epics_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "epics" ADD CONSTRAINT "epics_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "program_increments" ADD CONSTRAINT "program_increments_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sprints" ADD CONSTRAINT "sprints_program_increment_id_fkey" FOREIGN KEY ("program_increment_id") REFERENCES "program_increments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resource_plans" ADD CONSTRAINT "resource_plans_baseline_id_fkey" FOREIGN KEY ("baseline_id") REFERENCES "baselines"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resource_plans" ADD CONSTRAINT "resource_plans_cost_rate_id_fkey" FOREIGN KEY ("cost_rate_id") REFERENCES "cost_rates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resource_plans" ADD CONSTRAINT "resource_plans_mitarbeiter_id_fkey" FOREIGN KEY ("mitarbeiter_id") REFERENCES "mitarbeiter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resource_plans" ADD CONSTRAINT "resource_plans_pi_id_fkey" FOREIGN KEY ("pi_id") REFERENCES "program_increments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resource_plans" ADD CONSTRAINT "resource_plans_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resource_plans" ADD CONSTRAINT "resource_plans_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resource_plans" ADD CONSTRAINT "resource_plans_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resource_plans" ADD CONSTRAINT "resource_plans_sprint_id_fkey" FOREIGN KEY ("sprint_id") REFERENCES "sprints"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resource_plans" ADD CONSTRAINT "resource_plans_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "actual_hours" ADD CONSTRAINT "actual_hours_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "actual_hours" ADD CONSTRAINT "actual_hours_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "baselines" ADD CONSTRAINT "baselines_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "baselines" ADD CONSTRAINT "baselines_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "basisplanungen" ADD CONSTRAINT "basisplanungen_pi_id_fkey" FOREIGN KEY ("pi_id") REFERENCES "program_increments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "basisplanungen" ADD CONSTRAINT "basisplanungen_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "basisplanungen" ADD CONSTRAINT "basisplanungen_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "basisplanung_data_dump_rows" ADD CONSTRAINT "basisplanung_data_dump_rows_basisplanung_id_fkey" FOREIGN KEY ("basisplanung_id") REFERENCES "basisplanungen"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_baseline_id_fkey" FOREIGN KEY ("baseline_id") REFERENCES "baselines"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cost_plans" ADD CONSTRAINT "cost_plans_baseline_id_fkey" FOREIGN KEY ("baseline_id") REFERENCES "baselines"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cost_plans" ADD CONSTRAINT "cost_plans_epic_id_fkey" FOREIGN KEY ("epic_id") REFERENCES "epics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cost_plans" ADD CONSTRAINT "cost_plans_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cost_plans" ADD CONSTRAINT "cost_plans_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_plans" ADD CONSTRAINT "credit_plans_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_plans" ADD CONSTRAINT "credit_plans_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_type_mappings" ADD CONSTRAINT "service_type_mappings_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_type_mappings" ADD CONSTRAINT "service_type_mappings_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_type_mappings" ADD CONSTRAINT "service_type_mappings_standard_cost_profile_id_fkey" FOREIGN KEY ("standard_cost_profile_id") REFERENCES "standard_cost_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_errors" ADD CONSTRAINT "import_errors_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_role_assignments" ADD CONSTRAINT "team_role_assignments_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_role_assignments" ADD CONSTRAINT "team_role_assignments_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_role_assignments" ADD CONSTRAINT "team_role_assignments_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_cost_rate_assignments" ADD CONSTRAINT "team_cost_rate_assignments_cost_rate_id_fkey" FOREIGN KEY ("cost_rate_id") REFERENCES "cost_rates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_cost_rate_assignments" ADD CONSTRAINT "team_cost_rate_assignments_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_cost_rate_assignments" ADD CONSTRAINT "team_cost_rate_assignments_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_granted_by_fkey" FOREIGN KEY ("granted_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

