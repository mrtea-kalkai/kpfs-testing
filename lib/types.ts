// Database entity types based on Prisma schema
import { z } from "zod";

export type ProjectStatus = "planning" | "active" | "on_hold" | "completed" | "cancelled";
export type ProjectType = "internal" | "customer";
export type Priority = "low" | "medium" | "high" | "critical";

// Zod schemas for runtime validation
export const ProjectStatusSchema = z.enum(["planning", "active", "on_hold", "completed", "cancelled"]);
export const ProjectTypeSchema = z.enum(["internal", "customer"]);
export const PrioritySchema = z.enum(["low", "medium", "high", "critical"]);

export interface Project {
  id: string;
  name: string;
  internalId: string;
  description: string | null;
  programId: string;
  projectType: ProjectType;
  status: ProjectStatus;
  startDate: Date | null;
  endDate: Date | null;
  initializationStartDate: Date | null;
  initializationEndDate: Date | null;
  executionStartDate: Date | null;
  executionEndDate: Date | null;
  closureStartDate: Date | null;
  closureEndDate: Date | null;
  budget: number | null;
  projectManager: string | null;
  priority: Priority;
  progress: number | null;
  isActive: boolean;
  createdDate: Date;
  updatedDate: Date;
}

export interface Program {
  id: string;
  name: string;
  programShortcut: string;
  description: string | null;
  status: string;
  isActive: boolean;
  createdDate: Date;
  updatedDate: Date;
}

export interface ResourcePlan {
  id: string;
  programId: string;
  projectId: string | null;
  teamId: string;
  roleId: string | null;
  costRateId: string;
  utilizationPercentage: number | null;
  planningLevel: string;
  fteType: string | null;
  mitarbeiterId: string | null;
  costCenter: string | null;
  planningDate: Date | null;
  sprintId: string | null;
  piId: string | null;
  calculatedCosts: number | null;
  baselineId: string | null;
  isActive: boolean;
  createdDate: Date;
  updatedDate: Date;
}

// API DTOs (Data Transfer Objects) - snake_case to match database
export interface ProjectDTO {
  id?: string;
  name: string;
  internal_id: string;
  description?: string | null;
  program_id: string;
  project_type: ProjectType;
  status: ProjectStatus;
  start_date?: string | null;
  end_date?: string | null;
  initialization_start_date?: string | null;
  initialization_end_date?: string | null;
  execution_start_date?: string | null;
  execution_end_date?: string | null;
  closure_start_date?: string | null;
  closure_end_date?: string | null;
  budget?: number | null;
  cached_plan_costs?: number | null;
  plan_costs_updated_at?: string | null;
  project_manager?: string | null;
  priority: Priority;
  progress?: number | null;
  is_active?: boolean;
}

export interface ProgramDTO {
  id?: string;
  name: string;
  program_shortcut: string;
  description?: string | null;
  status: ProjectStatus;
  start_date?: string | null;
  end_date?: string | null;
  initialization_start_date?: string | null;
  initialization_end_date?: string | null;
  execution_start_date?: string | null;
  execution_end_date?: string | null;
  closure_start_date?: string | null;
  closure_end_date?: string | null;
  total_budget?: number | null;
  program_manager?: string | null;
  priority: Priority;
  attendance_factor?: number | null;
  daily_hours?: number | null;
  pi_cadence?: number | null;
  deadline?: string | null;
  pmo?: string | null;
  is_active?: boolean;
  created_date?: string;
  updated_date?: string;
}

// Team types
export interface TeamDTO {
  id?: string;
  name: string;
  description?: string | null;
  program_id: string;
  project_id?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  is_active?: boolean;
  created_date?: string;
  updated_date?: string;
  // Whether the team has any resource plans (Plandaten) assigned via Personalplanung
  has_plan_data?: boolean;
}

// Cost Center types
export type CostCenterType = "LBC" | "SLA" | "Sonstiges";
export type ApprovalStatus = "offen" | "freigegeben" | "abgeschlossen";

export interface CostCenterDTO {
  id?: string;
  name: string;
  description?: string | null;
  type: CostCenterType;
  dlv?: string | null;
  budget?: number | null;
  currency?: string;
  approval_status: ApprovalStatus;
  url_link?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  owner_id?: string | null;
  owner?: {
    id: string;
    first_name: string;
    last_name: string;
  } | null;
  program_id: string;
  project_id?: string | null;
  project?: {
    id: string;
    name: string;
    internal_id: string;
    budget?: number | null;
  } | null;
  is_active?: boolean;
  created_date?: string;
  updated_date?: string;
}

// Epic types
export type EpicType = "personal_team" | "personal_management" | "material";
export type ReleaseStatus = "backlog" | "implementing" | "done";

export interface EpicDTO {
  id?: string;
  name: string;
  description?: string | null;
  program_id: string;
  project_id?: string | null;
  cost_center_id: string;
  owner_id?: string | null;
  type: EpicType;
  psp_elements?: string[];
  cost_accounting_circle?: string | null;
  jira_id?: string | null;
  jira_link?: string | null;
  release_status: ReleaseStatus;
  start_date?: string | null;
  end_date?: string | null;
  budget?: number | null;
  story_points?: number | null;
  is_active?: boolean;
  created_date?: string;
  updated_date?: string;
  // Relations (populated by API)
  owner?: {
    id: string;
    first_name: string;
    last_name: string;
  } | null;
  project?: {
    id: string;
    name: string;
    internal_id: string;
  } | null;
  cost_center?: {
    id: string;
    name: string;
  } | null;
}

// Program Increment types
export interface ProgramIncrementDTO {
  id?: string;
  name: string;
  program_id: string;
  start_date: string;
  end_date: string;
  is_active?: boolean;
  created_date?: string;
  updated_date?: string;
}

// Sprint types
export interface SprintDTO {
  id?: string;
  name: string;
  program_increment_id: string;
  start_date: string;
  end_date: string;
  is_active?: boolean;
  created_date?: string;
  updated_date?: string;
}

// Cost Rate types
export type RateType = "standard" | "epmz";

export interface CostRateDTO {
  id?: string;
  name: string;
  program_id: string;
  role_id?: string | null;
  standard_cost_profile_id?: string | null;
  user_id?: string | null;
  rate_type: RateType;
  billing_rate: number;
  valid_from: string;
  valid_to?: string | null;
  is_epmz?: boolean;
  is_active?: boolean;
  created_date?: string;
  updated_date?: string;
}

// Team Cost Rate Assignment (junction table)
export interface TeamCostRateAssignmentDTO {
  id?: string;
  team_id: string;
  cost_rate_id: string;
  program_id?: string | null;
  is_active?: boolean;
  created_date?: string;
  updated_date?: string;
}

export interface ResourcePlanDTO {
  id: string;
  program_id: string;
  project_id: string | null;
  team_id: string;
  role_id: string | null;
  cost_rate_id: string;
  utilization_percentage: number | null;
  planning_level: string;
  fte_type: string | null;
  mitarbeiter_id: string | null;
  cost_center: string | null;
  planning_date: string | null;
  sprint_id: string | null;
  pi_id: string | null;
  calculated_costs: number | null;
  baseline_id: string | null;
  is_active: boolean;
  created_date: string;
  updated_date: string;
}

// Zod schemas for API response validation
export const ProjectDTOSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  internal_id: z.string(),
  description: z.string().nullable().optional(),
  program_id: z.string(),
  project_type: ProjectTypeSchema,
  status: ProjectStatusSchema,
  start_date: z.string().nullable().optional(),
  end_date: z.string().nullable().optional(),
  initialization_start_date: z.string().nullable().optional(),
  initialization_end_date: z.string().nullable().optional(),
  execution_start_date: z.string().nullable().optional(),
  execution_end_date: z.string().nullable().optional(),
  closure_start_date: z.string().nullable().optional(),
  closure_end_date: z.string().nullable().optional(),
  budget: z.number().nullable().optional(),
  cached_plan_costs: z.number().nullable().optional(),
  plan_costs_updated_at: z.string().nullable().optional(),
  project_manager: z.string().nullable().optional(),
  priority: PrioritySchema,
  progress: z.number().nullable().optional(),
  is_active: z.boolean().optional(),
  created_date: z.string().optional(),
  updated_date: z.string().optional(),
  has_plan_data: z.boolean().optional(),
});

export const ProgramDTOSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  program_shortcut: z.string(),
  description: z.string().nullable().optional(),
  status: ProjectStatusSchema,
  start_date: z.string().nullable().optional(),
  end_date: z.string().nullable().optional(),
  initialization_start_date: z.string().nullable().optional(),
  initialization_end_date: z.string().nullable().optional(),
  execution_start_date: z.string().nullable().optional(),
  execution_end_date: z.string().nullable().optional(),
  closure_start_date: z.string().nullable().optional(),
  closure_end_date: z.string().nullable().optional(),
  total_budget: z.number().nullable().optional(),
  program_manager: z.string().nullable().optional(),
  priority: PrioritySchema,
  attendance_factor: z.number().nullable().optional(),
  daily_hours: z.number().nullable().optional(),
  pi_cadence: z.number().nullable().optional(),
  deadline: z.string().nullable().optional(),
  pmo: z.string().nullable().optional(),
  is_active: z.boolean().optional(),
  created_date: z.string().optional(),
  updated_date: z.string().optional(),
  has_plan_data: z.boolean().optional(),
});

export const ResourcePlanDTOSchema = z.object({
  id: z.string(),
  program_id: z.string(),
  project_id: z.string().nullable(),
  team_id: z.string(),
  role_id: z.string().nullable(),
  cost_rate_id: z.string(),
  utilization_percentage: z.number().nullable(),
  planning_level: z.string(),
  fte_type: z.string().nullable(),
  mitarbeiter_id: z.string().nullable(),
  cost_center: z.string().nullable(),
  planning_date: z.string().nullable(),
  sprint_id: z.string().nullable(),
  pi_id: z.string().nullable(),
  calculated_costs: z.number().nullable(),
  baseline_id: z.string().nullable(),
  is_active: z.boolean(),
  created_date: z.string(),
  updated_date: z.string(),
});

// Additional entity schemas
export const CostCenterTypeSchema = z.enum(["LBC", "SLA", "Sonstiges"]);
export const ApprovalStatusSchema = z.enum(["offen", "freigegeben", "abgeschlossen"]);
export const EpicTypeSchema = z.enum(["personal_team", "personal_management", "material"]);
export const ReleaseStatusSchema = z.enum(["backlog", "implementing", "done"]);
export const RateTypeSchema = z.enum(["standard", "epmz"]);

export const TeamDTOSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  description: z.string().nullable().optional(),
  program_id: z.string(),
  project_id: z.string().nullable().optional(),
  start_date: z.string().nullable().optional(),
  end_date: z.string().nullable().optional(),
  is_active: z.boolean().optional(),
  created_date: z.string().optional(),
  updated_date: z.string().optional(),
  has_plan_data: z.boolean().optional(),
});

export const CostCenterDTOSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  description: z.string().nullable().optional(),
  type: CostCenterTypeSchema,
  dlv: z.string().nullable().optional(),
  budget: z.number().nullable().optional(),
  currency: z.string().optional(),
  approval_status: ApprovalStatusSchema,
  url_link: z.string().nullable().optional(),
  start_date: z.string().nullable().optional(),
  end_date: z.string().nullable().optional(),
  owner_id: z.string().nullable().optional(),
  owner: z.object({
    id: z.string(),
    first_name: z.string(),
    last_name: z.string(),
  }).nullable().optional(),
  program_id: z.string(),
  project_id: z.string().nullable().optional(),
  project: z.object({
    id: z.string(),
    name: z.string(),
    internal_id: z.string(),
    budget: z.number().nullable().optional(),
  }).nullable().optional(),
  is_active: z.boolean().optional(),
  created_date: z.string().optional(),
  updated_date: z.string().optional(),
  has_plan_data: z.boolean().optional(),
});

export const EpicDTOSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  description: z.string().nullable().optional(),
  program_id: z.string(),
  project_id: z.string().nullable().optional(),
  cost_center_id: z.string(),
  owner_id: z.string().nullable().optional(),
  type: EpicTypeSchema,
  psp_elements: z.array(z.string()).optional().default([]),
  cost_accounting_circle: z.string().nullable().optional(),
  jira_id: z.string().nullable().optional(),
  jira_link: z.string().nullable().optional(),
  release_status: ReleaseStatusSchema,
  start_date: z.string().nullable().optional(),
  end_date: z.string().nullable().optional(),
  budget: z.number().nullable().optional(),
  story_points: z.number().nullable().optional(),
  is_active: z.boolean().optional(),
  created_date: z.string().optional(),
  updated_date: z.string().optional(),
  // Relations (populated by API)
  owner: z.object({
    id: z.string(),
    first_name: z.string(),
    last_name: z.string(),
  }).nullable().optional(),
  project: z.object({
    id: z.string(),
    name: z.string(),
    internal_id: z.string(),
  }).nullable().optional(),
  cost_center: z.object({
    id: z.string(),
    name: z.string(),
  }).nullable().optional(),
});

export const ProgramIncrementDTOSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  program_id: z.string(),
  start_date: z.string(),
  end_date: z.string(),
  is_active: z.boolean().optional(),
  created_date: z.string().optional(),
  updated_date: z.string().optional(),
  has_plan_data: z.boolean().optional(),
});

export const SprintDTOSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  program_increment_id: z.string(),
  start_date: z.string(),
  end_date: z.string(),
  is_active: z.boolean().optional(),
  created_date: z.string().optional(),
  updated_date: z.string().optional(),
  has_plan_data: z.boolean().optional(),
});

export const CostRateDTOSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  program_id: z.string(),
  role_id: z.string().nullable().optional(),
  standard_cost_profile_id: z.string().nullable().optional(),
  user_id: z.string().nullable().optional(),
  rate_type: RateTypeSchema,
  billing_rate: z.number(),
  valid_from: z.string(),
  valid_to: z.string().nullable().optional(),
  is_epmz: z.boolean().optional(),
  is_active: z.boolean().optional(),
  created_date: z.string().optional(),
  updated_date: z.string().optional(),
  has_plan_data: z.boolean().optional(),
});

export const TeamCostRateAssignmentDTOSchema = z.object({
  id: z.string().optional(),
  team_id: z.string(),
  cost_rate_id: z.string(),
  program_id: z.string().nullable().optional(),
  is_active: z.boolean().optional(),
  created_date: z.string().optional(),
  updated_date: z.string().optional(),
  has_plan_data: z.boolean().optional(),
});

// Array schemas for list responses
export const ProjectDTOArraySchema = z.array(ProjectDTOSchema);
export const ProgramDTOArraySchema = z.array(ProgramDTOSchema);
export const ResourcePlanDTOArraySchema = z.array(ResourcePlanDTOSchema);
export const TeamDTOArraySchema = z.array(TeamDTOSchema);
export const CostCenterDTOArraySchema = z.array(CostCenterDTOSchema);
export const EpicDTOArraySchema = z.array(EpicDTOSchema);
export const ProgramIncrementDTOArraySchema = z.array(ProgramIncrementDTOSchema);
export const SprintDTOArraySchema = z.array(SprintDTOSchema);
export const CostRateDTOArraySchema = z.array(CostRateDTOSchema);
export const TeamCostRateAssignmentDTOArraySchema = z.array(TeamCostRateAssignmentDTOSchema);

// Kostenstellen Tarif types
export type FteType = "intern" | "extern";

export interface KostenstellenTarifDTO {
  id?: string;
  cost_center_id: string;
  name: string;
  main_department: string;
  yearly_rates?: Record<string, number>;
  fte_type?: FteType | null;
  is_active?: boolean;
  created_date?: string;
  updated_date?: string;
}

export const FteTypeSchema = z.enum(["intern", "extern"]);

export const KostenstellenTarifDTOSchema = z.object({
  id: z.string().optional(),
  cost_center_id: z.string(),
  name: z.string(),
  main_department: z.string(),
  yearly_rates: z.record(z.string(), z.number()).optional(),
  fte_type: FteTypeSchema.nullable().optional(),
  is_active: z.boolean().optional(),
  created_date: z.string().optional(),
  updated_date: z.string().optional(),
  has_plan_data: z.boolean().optional(),
});

export const KostenstellenTarifDTOArraySchema = z.array(KostenstellenTarifDTOSchema);

// Mitarbeiter types
export interface MitarbeiterDTO {
  id?: string;
  personal_number: string;
  last_name: string;
  first_name: string;
  email?: string | null;
  anstellung?: string | null;
  supplier?: string | null;
  departement?: string | null;
  verwaltungseinheit?: string | null;
  cost_centers?: Record<string, string>;
  is_active?: boolean;
  created_date?: string;
  updated_date?: string;
}

export const MitarbeiterDTOSchema = z.object({
  id: z.string().optional(),
  personal_number: z.string(),
  last_name: z.string(),
  first_name: z.string(),
  email: z.string().nullable().optional(),
  anstellung: z.string().nullable().optional(),
  supplier: z.string().nullable().optional(),
  departement: z.string().nullable().optional(),
  verwaltungseinheit: z.string().nullable().optional(),
  cost_centers: z.record(z.string(), z.string()).optional(),
  is_active: z.boolean().optional(),
  created_date: z.string().optional(),
  updated_date: z.string().optional(),
  has_plan_data: z.boolean().optional(),
});

export const MitarbeiterDTOArraySchema = z.array(MitarbeiterDTOSchema);

// User DTO
export interface UserDTO {
  id: string;
  email?: string | null;
  full_name?: string | null;
  role?: string | null;
  app_role?: string | null;
  assigned_program_id?: string | null;
  default_program_id?: string | null;
  is_active?: boolean;
  created_date?: string;
  updated_date?: string;
}

export const UserDTOSchema = z.object({
  id: z.string(),
  email: z.string().nullable().optional(),
  full_name: z.string().nullable().optional(),
  role: z.string().nullable().optional(),
  app_role: z.string().nullable().optional(),
  assigned_program_id: z.string().nullable().optional(),
  default_program_id: z.string().nullable().optional(),
  is_active: z.boolean().optional(),
  created_date: z.string().optional(),
  updated_date: z.string().optional(),
  has_plan_data: z.boolean().optional(),
});

export const UserDTOArraySchema = z.array(UserDTOSchema);

// StandardCostProfile DTO
export interface StandardCostProfileDTO {
  id?: string;
  internal_id?: string | null;
  external_id?: string | null;
  name: string;
  category?: string | null;
  default_fte_type?: string;
  yearly_rates?: Record<string, number>;
  is_active?: boolean;
  created_date?: string;
  updated_date?: string;
}

export const StandardCostProfileDTOSchema = z.object({
  id: z.string().optional(),
  internal_id: z.string().nullable().optional(),
  external_id: z.string().nullable().optional(),
  name: z.string(),
  category: z.string().nullable().optional(),
  default_fte_type: z.string().optional(),
  yearly_rates: z.record(z.string(), z.number()).optional(),
  is_active: z.boolean().optional(),
  created_date: z.string().optional(),
  updated_date: z.string().optional(),
  has_plan_data: z.boolean().optional(),
});

export const StandardCostProfileDTOArraySchema = z.array(StandardCostProfileDTOSchema);

// StandardCostProfileCategory DTO
export interface StandardCostProfileCategoryDTO {
  id?: string;
  name: string;
  description?: string | null;
  order_index: number;
  is_active?: boolean;
  created_date?: string;
  updated_date?: string;
}

export const StandardCostProfileCategoryDTOSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  description: z.string().nullable().optional(),
  order_index: z.number(),
  is_active: z.boolean().optional(),
  created_date: z.string().optional(),
  updated_date: z.string().optional(),
  has_plan_data: z.boolean().optional(),
});

export const StandardCostProfileCategoryDTOArraySchema = z.array(StandardCostProfileCategoryDTOSchema);

// Generic DELETE response schema
export interface DeleteResponseDTO {
  success: boolean;
}

export const DeleteResponseDTOSchema = z.object({
  success: z.boolean(),
});

// Budget types
export type ServiceType = "eigenleistung" | "fremdleistung";
export type PeriodType = "total" | "year";
export type BudgetStatus = "planned" | "approved" | "rejected";

export interface BudgetDTO {
  id?: string;
  program_id?: string | null;
  project_id?: string | null;
  name: string;
  description?: string | null;
  amount?: number | null;
  approved_amount?: number | null;
  service_type?: ServiceType | null;
  period_type?: PeriodType | null;
  status?: BudgetStatus | null;
  fiscal_year?: number | null;
  year?: number | null;
  baseline_id?: string | null;
  is_active?: boolean;
  created_date?: string;
  updated_date?: string;
}

export const ServiceTypeSchema = z.enum(["eigenleistung", "fremdleistung"]);
export const PeriodTypeSchema = z.enum(["total", "year"]);
export const BudgetStatusSchema = z.enum(["planned", "approved", "rejected"]);

export const BudgetDTOSchema = z.object({
  id: z.string().optional(),
  program_id: z.string().nullable().optional(),
  project_id: z.string().nullable().optional(),
  name: z.string(),
  description: z.string().nullable().optional(),
  amount: z.number().nullable().optional(),
  approved_amount: z.number().nullable().optional(),
  service_type: ServiceTypeSchema.nullable().optional(),
  period_type: PeriodTypeSchema.nullable().optional(),
  status: BudgetStatusSchema.nullable().optional(),
  fiscal_year: z.number().nullable().optional(),
  year: z.number().nullable().optional(),
  baseline_id: z.string().nullable().optional(),
  is_active: z.boolean().optional(),
  created_date: z.string().optional(),
  updated_date: z.string().optional(),
  has_plan_data: z.boolean().optional(),
});

export const BudgetDTOArraySchema = z.array(BudgetDTOSchema);

// CostPlan types
export type CostPlanStatus = "planned" | "accrued" | "invoiced";
export type CostPlanPeriodType = "month" | "year" | "total";

export interface CostPlanDTO {
  id?: string;
  program_id?: string | null;
  project_id?: string | null;
  epic_id?: string | null;
  name?: string | null;
  description?: string | null;
  cost_category?: string | null;
  supplier?: string | null;
  subject?: string | null;
  comment?: string | null;
  contract_value?: number | null;
  amount?: number | null;
  period_type?: CostPlanPeriodType | null;
  month?: number | null;
  year?: number | null;
  status?: CostPlanStatus | null;
  is_investment_cost?: boolean;
  baseline_id?: string | null;
  is_active?: boolean;
  created_date?: string;
  updated_date?: string;
}

export const CostPlanStatusSchema = z.enum(["planned", "accrued", "invoiced"]);
export const CostPlanPeriodTypeSchema = z.enum(["month", "year", "total"]);

export const CostPlanDTOSchema = z.object({
  id: z.string().optional(),
  program_id: z.string().nullable().optional(),
  project_id: z.string().nullable().optional(),
  epic_id: z.string().nullable().optional(),
  name: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  cost_category: z.string().nullable().optional(),
  supplier: z.string().nullable().optional(),
  subject: z.string().nullable().optional(),
  comment: z.string().nullable().optional(),
  contract_value: z.number().nullable().optional(),
  amount: z.number().nullable().optional(),
  period_type: CostPlanPeriodTypeSchema.nullable().optional(),
  month: z.number().min(1).max(12).nullable().optional(),
  year: z.number().nullable().optional(),
  status: CostPlanStatusSchema.nullable().optional(),
  is_investment_cost: z.boolean().optional(),
  baseline_id: z.string().nullable().optional(),
  is_active: z.boolean().optional(),
  created_date: z.string().optional(),
  updated_date: z.string().optional(),
  has_plan_data: z.boolean().optional(),
});

export const CostPlanDTOArraySchema = z.array(CostPlanDTOSchema);

// Supplier types
export interface SupplierDTO {
  id?: string;
  name: string;
  description?: string | null;
  is_active?: boolean;
  created_date?: string;
  updated_date?: string;
}

export const SupplierDTOSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  description: z.string().nullable().optional(),
  is_active: z.boolean().optional(),
  created_date: z.string().optional(),
  updated_date: z.string().optional(),
  has_plan_data: z.boolean().optional(),
});

export const SupplierDTOArraySchema = z.array(SupplierDTOSchema);

// ServiceTypeMapping types
export interface ServiceTypeMappingDTO {
  id?: string;
  program_id?: string | null;
  service_type: string;
  role_id?: string | null;
  role_name?: string | null;
  standard_cost_profile_id?: string | null;
  fte_type?: string | null;
  description?: string | null;
  is_active?: boolean;
  created_date?: string;
  updated_date?: string;
}

export const ServiceTypeMappingDTOSchema = z.object({
  id: z.string().optional(),
  program_id: z.string().nullable().optional(),
  service_type: z.string(),
  role_id: z.string().nullable().optional(),
  role_name: z.string().nullable().optional(),
  standard_cost_profile_id: z.string().nullable().optional(),
  fte_type: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  is_active: z.boolean().optional(),
  created_date: z.string().optional(),
  updated_date: z.string().optional(),
  has_plan_data: z.boolean().optional(),
});

export const ServiceTypeMappingDTOArraySchema = z.array(ServiceTypeMappingDTOSchema);

// ============================================================
// Baseline Types
// ============================================================

export interface BaselineDTO {
  id?: string;
  program_id?: string | null;
  project_id?: string | null;
  name: string;
  description?: string | null;
  baseline_date: string;
  snapshot_data?: any | null;
  is_active?: boolean;
  baseline_type?: "projekt" | "pi";
  number?: number | null;
  pi_id?: string | null;
  pi_name?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  stichtag?: string | null;
  personal_costs?: number | null;
  sachmittel_costs?: number | null;
  total_costs?: number | null;
  saved_by?: string | null;
  created_date?: string;
  updated_date?: string;
  /**
   * Number of data-dump rows captured into basisplanung_data_dump_rows
   * when this Basisplanung was created. Populated only by the POST
   * response. Null means either no rows matched the filter set, or the
   * snapshot capture was skipped/failed (see snapshot_error).
   */
  snapshot_row_count?: number | null;
  /**
   * Non-null when the POST succeeded but the snapshot capture step
   * itself failed (the Basisplanung record is still persisted; the user
   * can re-trigger capture via POST /api/basisplanungen/{id}/snapshot).
   */
  snapshot_error?: string | null;
}

export const BaselineDTOSchema = z.object({
  id: z.string().optional(),
  program_id: z.string().nullable().optional(),
  project_id: z.string().nullable().optional(),
  name: z.string(),
  description: z.string().nullable().optional(),
  baseline_date: z.string(),
  snapshot_data: z.any().nullable().optional(),
  is_active: z.boolean().optional(),
  baseline_type: z.enum(["projekt", "pi"]).optional(),
  number: z.number().nullable().optional(),
  pi_id: z.string().nullable().optional(),
  pi_name: z.string().nullable().optional(),
  start_date: z.string().nullable().optional(),
  end_date: z.string().nullable().optional(),
  stichtag: z.string().nullable().optional(),
  personal_costs: z.number().nullable().optional(),
  sachmittel_costs: z.number().nullable().optional(),
  total_costs: z.number().nullable().optional(),
  saved_by: z.string().nullable().optional(),
  created_date: z.string().optional(),
  updated_date: z.string().optional(),
  has_plan_data: z.boolean().optional(),
  /**
   * Number of data-dump rows captured into basisplanung_data_dump_rows
   * when this Basisplanung was created. Populated only by the POST
   * response. Null means either no rows matched the filter set, or the
   * snapshot capture was skipped/failed (see snapshot_error).
   */
  snapshot_row_count: z.number().nullable().optional(),
  /**
   * Non-null when the POST succeeded but the snapshot capture step
   * itself failed (the Basisplanung record is still persisted; the user
   * can re-trigger capture via POST /api/basisplanungen/{id}/snapshot).
   */
  snapshot_error: z.string().nullable().optional(),
});

export const BaselineDTOArraySchema = z.array(BaselineDTOSchema);

// ============================================================================
// Absence Types
// ============================================================================

export interface AbsenceDTO {
  id?: string;
  user_id: string;
  user_name: string;
  start_date: string;
  end_date: string;
  absence_percentage?: number;
  absence_type: string;
  description?: string | null;
  status: string;
  approved_by?: string | null;
  approved_date?: string | null;
  created_date?: string;
  updated_date?: string;
}

export const AbsenceDTOSchema = z.object({
  id: z.string().uuid().optional(),
  user_id: z.string().uuid(),
  user_name: z.string(),
  start_date: z.string(),
  end_date: z.string(),
  absence_percentage: z.number().int().min(0).max(100).optional(),
  absence_type: z.enum(['Abwesenheit', 'Urlaub', 'Krankheit', 'Fortbildung', 'Sonstiges']),
  description: z.string().nullable().optional(),
  status: z.enum(['Eingereicht', 'Genehmigt', 'Abgelehnt']),
  approved_by: z.string().nullable().optional(),
  approved_date: z.string().nullable().optional(),
  created_date: z.string().optional(),
  updated_date: z.string().optional(),
});

export const AbsenceDTOArraySchema = z.array(AbsenceDTOSchema);

/**
 * Absence DTO enriched with the resolved Mitarbeiter (HR) id. Returned by the
 * absences API when `?resolve_mitarbeiter=true` is requested. Used by the
 * personnel planning to match approved absences to planning rows.
 */
export const ResolvedAbsenceDTOSchema = AbsenceDTOSchema.extend({
  mitarbeiter_id: z.string().uuid().nullable().optional(),
});

export const ResolvedAbsenceDTOArraySchema = z.array(ResolvedAbsenceDTOSchema);

export type ResolvedAbsenceDTO = z.infer<typeof ResolvedAbsenceDTOSchema>;

// ============================================================================
// StandardCalendar Types
// ============================================================================

export const StandardCalendarEntryDTOSchema = z.object({
  id: z.string().uuid().optional(),
  start_date: z.string(),
  end_date: z.string(),
  entry_type: z.enum(["Feiertag", "Abwesenheit"]),
  description: z.string().nullable().optional(),
  created_date: z.string().optional(),
  updated_date: z.string().optional(),
});

export const StandardCalendarEntryDTOArraySchema = z.array(
  StandardCalendarEntryDTOSchema
);

export type StandardCalendarEntryDTO = z.infer<
  typeof StandardCalendarEntryDTOSchema
>;

// ============================================================================
// AbsenceSettings Types (Grenztag / cutoff date)
// ============================================================================

export const AbsenceSettingsDTOSchema = z.object({
  cutoff_date: z.string().nullable(),
});

export type AbsenceSettingsDTO = z.infer<typeof AbsenceSettingsDTOSchema>;

// ============================================================================
// UserPermission Types
// ============================================================================

export interface UserPermissionDTO {
  id?: string;
  user_id: string;
  user_email?: string; // For display purposes (joined from users table)
  program_id?: string | null;
  project_id?: string | null;
  role: string;
  granted_by?: string | null;
  granted_by_email?: string; // For display purposes (joined from users table)
  granted_date?: string | null;
  is_active?: boolean;
  created_date?: string;
  updated_date?: string;
}

export const UserPermissionDTOSchema = z.object({
  id: z.string().uuid().optional(),
  user_id: z.string().uuid(),
  user_email: z.string().optional(),
  program_id: z.string().uuid().nullable().optional(),
  project_id: z.string().uuid().nullable().optional(),
  role: z.string(),
  granted_by: z.string().uuid().nullable().optional(),
  granted_by_email: z.string().optional(),
  granted_date: z.string().nullable().optional(),
  is_active: z.boolean().optional(),
  created_date: z.string().optional(),
  updated_date: z.string().optional(),
  has_plan_data: z.boolean().optional(),
});

export const UserPermissionDTOArraySchema = z.array(UserPermissionDTOSchema);

// ============================================================================
// Actual Hours (Ist-Daten)
// ============================================================================

export interface ActualHourDTO {
  id?: string;
  program_id?: string | null;
  project_id?: string | null;
  booking_date: string;
  employee_name?: string | null;
  personnel_number?: string | null;
  psp_element?: string | null;
  epic_name?: string | null;
  service_type?: string | null;
  service_type_code?: string | null;
  role_name?: string | null;
  fte_type?: string | null;
  sender_cost_center?: string | null;
  accounting_text?: string | null;
  short_text?: string | null;
  long_text?: string | null;
  hours?: number | null;
  calculated_costs?: number | null;
  has_errors?: boolean;
  status?: string | null;
  import_date?: string | null;
  is_active?: boolean;
  created_date?: string;
  updated_date?: string;
}

export const ActualHourDTOSchema = z.object({
  id: z.string().uuid().optional(),
  program_id: z.string().uuid().nullable().optional(),
  project_id: z.string().uuid().nullable().optional(),
  booking_date: z.string(),
  employee_name: z.string().nullable().optional(),
  personnel_number: z.string().nullable().optional(),
  psp_element: z.string().nullable().optional(),
  epic_name: z.string().nullable().optional(),
  service_type: z.string().nullable().optional(),
  service_type_code: z.string().nullable().optional(),
  role_name: z.string().nullable().optional(),
  fte_type: z.string().nullable().optional(),
  sender_cost_center: z.string().nullable().optional(),
  accounting_text: z.string().nullable().optional(),
  short_text: z.string().nullable().optional(),
  long_text: z.string().nullable().optional(),
  hours: z.number().nullable().optional(),
  calculated_costs: z.number().nullable().optional(),
  has_errors: z.boolean().optional(),
  status: z.string().nullable().optional(),
  import_date: z.string().nullable().optional(),
  is_active: z.boolean().optional(),
  created_date: z.string().optional(),
  updated_date: z.string().optional(),
  has_plan_data: z.boolean().optional(),
});

export const ActualHourDTOArraySchema = z.array(ActualHourDTOSchema);

// Budget Change History DTO
export type BudgetChangeEntityType = 'cost_center' | 'epic';

export interface BudgetChangeHistoryDTO {
  id?: string;
  entity_type: BudgetChangeEntityType;
  entity_id: string;
  entity_name: string;
  budget?: number | null;
  start_date?: string | null;
  end_date?: string | null;
  remark: string;
  changed_by: string;
  changed_date?: string;
}

export const BudgetChangeHistoryDTOSchema = z.object({
  id: z.string().uuid().optional(),
  entity_type: z.enum(['cost_center', 'epic']),
  entity_id: z.string().uuid(),
  entity_name: z.string(),
  budget: z.number().nullable().optional(),
  start_date: z.string().nullable().optional(),
  end_date: z.string().nullable().optional(),
  remark: z.string(),
  changed_by: z.string(),
  changed_date: z.string().optional(),
});

export const BudgetChangeHistoryDTOArraySchema = z.array(BudgetChangeHistoryDTOSchema);
