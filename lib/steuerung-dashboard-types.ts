import { z } from "zod";

// Dashboard Program
export interface DashboardProgram {
  id: string;
  name: string;
  shortcut: string;
}

// Project Statistics
export interface ProjectStats {
  byStatus: {
    planning: number;
    active: number;
    on_hold: number;
    completed: number;
    cancelled: number;
  };
  byPhase: {
    initialisierung: number;
    umsetzung: number;
    abschluss: number;
    keine: number;
  };
  total: number;
  totalBudget: number;
  approvedBudget: number;
}

// Cost Center Statistics
export interface CostCenterStats {
  byStatus: {
    offen: number;
    freigegeben: number;
    abgeschlossen: number;
  };
  byType: {
    LBC: number;
    SLA: number;
    Sonstiges: number;
  };
  total: number;
  totalBudget: number;
  releasedBudget: number;
  actualCosts: number;
  completed: number;
}

// Epic Statistics
export interface EpicStats {
  byStatus: {
    backlog: number;
    implementing: number;
    done: number;
  };
  byType: {
    personal_team: number;
    personal_management: number;
    material: number;
  };
  total: number;
  totalBudget: number;
  implementingBudget: number;
  actualCosts: number;
  completed: number;
}

// Budget Overview
export interface BudgetOverview {
  totalBudget: number;
  actualCosts: number;
  plannedCosts: number;
  totalCostCenterBudget: number;
  personalCosts: number;
  materialCosts: number;
  releasedBudget: number;
  totalForecast: number;
}

// Phase date range
export interface PhaseDate {
  start: string | null;
  end: string | null;
}

// Project List Item
export interface DashboardProject {
  id: string;
  name: string;
  internal_id: string;
  status: string;
  phase: string | null;
  project_budget: number;
  approved_budget: number;
  forecast: number;
  actual_costs: number;
  /**
   * Sum of Ist-Kosten of this project up to the program's Stichtag,
   * taken from the latest ProjectActualCostsSnapshot. Null when no
   * snapshot exists yet (the user hasn't triggered "Daten
   * aktualisieren" for this project). Used by the dashboard's
   * "Budgetverbrauch" column.
   */
  actual_costs_to_deadline: number | null;
  /**
   * Persisted Budgetverbrauch-Prozentsatz aus dem zuletzt berechneten
   * Snapshot (actual_costs_to_deadline / project_budget * 100). Null,
   * solange noch kein Snapshot existiert. Quelle der Wahrheit für die
   * Spalte "Budgetverbrauch" — keine Client-Berechnung mehr nötig.
   */
  budget_usage_snapshot: number | null;
  /**
   * Volle (Ist + Plan) Personalkosten dieses Projekts aus den persistierten
   * Breakdown-Tabellen. Quelle für die client-seitige Neuberechnung der
   * Personal- vs. Sachkosten-Grafik aus den gefilterten Projekten.
   */
  personal_costs: number;
  /** Volle (Ist + Plan) Sachmittelkosten dieses Projekts (siehe oben). */
  material_costs: number;
  progress: number;
  /**
   * Zeit-Fortschritt in Prozent (0-100), berechnet als
   * (Kalendertage vom Projektstart bis zum Stichtag des Programms)
   * / (Kalendertage der gesamten Projektlaufzeit) * 100.
   * Fehlt ein Stichtag, wird das aktuelle Datum verwendet.
   * null, wenn Start- oder Enddatum des Projekts fehlt.
   */
  time_progress: number | null;
  /** ISO-Datum: Startdatum des Projekts (Quelle für `time_progress`). */
  time_start: string | null;
  /** ISO-Datum: Enddatum des Projekts (Quelle für `time_progress`). */
  time_end: string | null;
  /**
   * ISO-Datum: tatsächlich verwendeter Stichtag für die Berechnung von
   * `time_progress` (Programm-Deadline oder Fallback heutiges Datum).
   */
  time_stichtag: string;
  project_manager: string | null;
  program: {
    id: string;
    name: string;
    shortcut: string;
  } | null;
  // Phase dates for dynamic phase calculation
  phases: {
    initialisierung: PhaseDate;
    umsetzung: PhaseDate;
    abschluss: PhaseDate;
  };
}

// Cost Center List Item
export interface DashboardCostCenter {
  id: string;
  name: string;
  type: string;
  approval_status: string;
  budget: number;
  actual_costs: number;
  /**
   * Sum of Ist-Kosten of this cost center up to the program's Stichtag,
   * taken from the latest CostCenterActualCostsSnapshot. Null when no
   * snapshot exists yet. Used by the dashboard's "Budgetverbrauch" column.
   */
  actual_costs_to_deadline: number | null;
  /** Persisted Budgetverbrauch-Prozentsatz aus dem zuletzt berechneten Snapshot. */
  budget_usage_snapshot: number | null;
  budget_usage: number;
  progress: number;
  /**
   * Zeit-Fortschritt in Prozent (0-100), berechnet als
   * (Kalendertage vom Start des Kostenträgers bis zum Stichtag)
   * / (Kalendertage der gesamten Laufzeit des Kostenträgers) * 100.
   * Fehlt ein Stichtag, wird das aktuelle Datum verwendet.
   * null, wenn Start- oder Enddatum des Kostenträgers fehlt.
   */
  time_progress: number | null;
  /** ISO-Datum: Startdatum des Kostenträgers (Quelle für `time_progress`). */
  time_start: string | null;
  /** ISO-Datum: Enddatum des Kostenträgers (Quelle für `time_progress`). */
  time_end: string | null;
  /**
   * ISO-Datum: tatsächlich verwendeter Stichtag für die Berechnung von
   * `time_progress` (Programm-Deadline oder Fallback heutiges Datum).
   */
  time_stichtag: string;
  owner: string | null;
  /** Program this cost center belongs to (needed for the data-dump call). */
  program_id: string | null;
  /**
   * Union of all PSP-Elements of all Epics attached to this cost center.
   * Used to filter data-dump rows when refreshing the snapshot.
   */
  psp_elements: string[];
  /** ID of the project this cost center belongs to (for the project filter). */
  project_id: string | null;
  project: {
    name: string;
    internal_id: string;
  } | null;
}

// Epic List Item
export interface DashboardEpic {
  id: string;
  name: string;
  type: string;
  release_status: string;
  budget: number;
  actual_costs: number;
  /**
   * Sum of Ist-Kosten of this epic up to the program's Stichtag, taken
   * from the latest EpicActualCostsSnapshot. Null when no snapshot exists
   * yet. Used by the dashboard's "Budgetverbrauch" column.
   */
  actual_costs_to_deadline: number | null;
  /** Persisted Budgetverbrauch-Prozentsatz aus dem zuletzt berechneten Snapshot. */
  budget_usage_snapshot: number | null;
  budget_usage: number;
  progress: number;
  /**
   * Zeit-Fortschritt in Prozent (0-100), berechnet als
   * (Kalendertage vom Epic-Start bis zum Stichtag)
   * / (Kalendertage der gesamten Epic-Laufzeit) * 100.
   * Fehlt ein Stichtag, wird das aktuelle Datum verwendet.
   * null, wenn Start- oder Enddatum des Epics fehlt.
   */
  time_progress: number | null;
  /** ISO-Datum: Startdatum des Epics (Quelle für `time_progress`). */
  time_start: string | null;
  /** ISO-Datum: Enddatum des Epics (Quelle für `time_progress`). */
  time_end: string | null;
  /**
   * ISO-Datum: tatsächlich verwendeter Stichtag für die Berechnung von
   * `time_progress` (Programm-Deadline oder Fallback heutiges Datum).
   */
  time_stichtag: string;
  owner: string | null;
  /** Program this epic belongs to (needed for the data-dump call). */
  program_id: string | null;
  /** PSP-Elements assigned to this epic (used to filter data-dump rows). */
  psp_elements: string[];
  /** ID of the project this epic belongs to (for the project filter). */
  project_id: string | null;
  project: {
    name: string;
    internal_id: string;
  } | null;
  cost_center: {
    id: string;
    name: string;
  } | null;
}

// Complete Dashboard Response
export interface SteuerungDashboardData {
  programs: DashboardProgram[];
  projectStats: ProjectStats;
  costCenterStats: CostCenterStats;
  epicStats: EpicStats;
  budgetOverview: BudgetOverview;
  projects: DashboardProject[];
  costCenters: DashboardCostCenter[];
  epics: DashboardEpic[];
}

// Zod Schemas for validation
export const DashboardProgramSchema = z.object({
  id: z.string(),
  name: z.string(),
  shortcut: z.string(),
});

export const ProjectStatsSchema = z.object({
  byStatus: z.object({
    planning: z.number(),
    active: z.number(),
    on_hold: z.number(),
    completed: z.number(),
    cancelled: z.number(),
  }),
  byPhase: z.object({
    initialisierung: z.number(),
    umsetzung: z.number(),
    abschluss: z.number(),
    keine: z.number(),
  }),
  total: z.number(),
  totalBudget: z.number(),
  approvedBudget: z.number(),
});

export const CostCenterStatsSchema = z.object({
  byStatus: z.object({
    offen: z.number(),
    freigegeben: z.number(),
    abgeschlossen: z.number(),
  }),
  byType: z.object({
    LBC: z.number(),
    SLA: z.number(),
    Sonstiges: z.number(),
  }),
  total: z.number(),
  totalBudget: z.number(),
  releasedBudget: z.number(),
  actualCosts: z.number(),
  completed: z.number(),
});

export const EpicStatsSchema = z.object({
  byStatus: z.object({
    backlog: z.number(),
    implementing: z.number(),
    done: z.number(),
  }),
  byType: z.object({
    personal_team: z.number(),
    personal_management: z.number(),
    material: z.number(),
  }),
  total: z.number(),
  totalBudget: z.number(),
  implementingBudget: z.number(),
  actualCosts: z.number(),
  completed: z.number(),
});

export const BudgetOverviewSchema = z.object({
  totalBudget: z.number(),
  actualCosts: z.number(),
  plannedCosts: z.number(),
  totalCostCenterBudget: z.number(),
  personalCosts: z.number(),
  materialCosts: z.number(),
  releasedBudget: z.number(),
  totalForecast: z.number(),
});

export const PhaseDateSchema = z.object({
  start: z.string().nullable(),
  end: z.string().nullable(),
});

export const DashboardProjectSchema = z.object({
  id: z.string(),
  name: z.string(),
  internal_id: z.string(),
  status: z.string(),
  phase: z.string().nullable(),
  project_budget: z.number(),
  approved_budget: z.number(),
  forecast: z.number(),
  actual_costs: z.number(),
  actual_costs_to_deadline: z.number().nullable(),
  budget_usage_snapshot: z.number().nullable(),
  personal_costs: z.number(),
  material_costs: z.number(),
  progress: z.number(),
  time_progress: z.number().nullable(),
  time_start: z.string().nullable(),
  time_end: z.string().nullable(),
  time_stichtag: z.string(),
  project_manager: z.string().nullable(),
  program: z
    .object({
      id: z.string(),
      name: z.string(),
      shortcut: z.string(),
    })
    .nullable(),
  phases: z.object({
    initialisierung: PhaseDateSchema,
    umsetzung: PhaseDateSchema,
    abschluss: PhaseDateSchema,
  }),
});

export const DashboardCostCenterSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  approval_status: z.string(),
  budget: z.number(),
  actual_costs: z.number(),
  actual_costs_to_deadline: z.number().nullable(),
  budget_usage_snapshot: z.number().nullable(),
  budget_usage: z.number(),
  progress: z.number(),
  time_progress: z.number().nullable(),
  time_start: z.string().nullable(),
  time_end: z.string().nullable(),
  time_stichtag: z.string(),
  owner: z.string().nullable(),
  program_id: z.string().nullable(),
  psp_elements: z.array(z.string()),
  project_id: z.string().nullable(),
  project: z
    .object({
      name: z.string(),
      internal_id: z.string(),
    })
    .nullable(),
});

export const DashboardEpicSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  release_status: z.string(),
  budget: z.number(),
  actual_costs: z.number(),
  actual_costs_to_deadline: z.number().nullable(),
  budget_usage_snapshot: z.number().nullable(),
  budget_usage: z.number(),
  progress: z.number(),
  time_progress: z.number().nullable(),
  time_start: z.string().nullable(),
  time_end: z.string().nullable(),
  time_stichtag: z.string(),
  owner: z.string().nullable(),
  program_id: z.string().nullable(),
  psp_elements: z.array(z.string()),
  project_id: z.string().nullable(),
  project: z
    .object({
      name: z.string(),
      internal_id: z.string(),
    })
    .nullable(),
  cost_center: z
    .object({
      id: z.string(),
      name: z.string(),
    })
    .nullable(),
});

export const SteuerungDashboardDataSchema = z.object({
  programs: z.array(DashboardProgramSchema),
  projectStats: ProjectStatsSchema,
  costCenterStats: CostCenterStatsSchema,
  epicStats: EpicStatsSchema,
  budgetOverview: BudgetOverviewSchema,
  projects: z.array(DashboardProjectSchema),
  costCenters: z.array(DashboardCostCenterSchema),
  epics: z.array(DashboardEpicSchema),
});
