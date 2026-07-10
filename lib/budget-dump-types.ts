// ============================================================================
// Types for the Budget Data Dump (Berichte → Budget tab)
// ============================================================================

export interface BudgetProgrammRow {
  programm: string; // Shortcut
  programmName: string;
  elFl: "Eigenleistungen" | "Fremdleistungen" | "Total";
  budgetTotal: number | null;
  budgetByYear: Record<number, number | null>;
  approvedTotal: number | null;
  approvedByYear: Record<number, number | null>;
}

export interface BudgetProjektRow {
  projekt: string; // internalId / shortcut
  projektName: string;
  programm: string; // program shortcut
  programmName: string;
  elFl: "Eigenleistungen" | "Fremdleistungen" | "Total";
  budgetTotal: number | null;
  budgetByYear: Record<number, number | null>;
  approvedTotal: number | null;
  approvedByYear: Record<number, number | null>;
  /**
   * Years that belong to this project's program runtime. The XLSX export
   * leaves cells for years outside this list empty (even if the Programme-
   * level union spans more years).
   */
  years: number[];
}

export interface BudgetKostentraegerRow {
  programm: string;
  programmName: string;
  projektKuerzel: string;
  projektName: string;
  name: string;
  typ: string; // LBC, SLA, Sonstiges
  budget: number | null;
  status: string;
  start: string | null; // ISO date (yyyy-MM-dd) – formatted to DD.MM.YYYY in XLSX
  ende: string | null;
  owner: string; // Without personal number
  link: string | null;
  dienstleistungsvereinbarung: string | null;
  beschreibung: string | null;
}

export interface BudgetEpicRow {
  programm: string;
  programmName: string;
  projektKuerzel: string;
  projektName: string;
  jiraId: string | null;
  name: string; // Epic Name
  typ: string;
  kostentraeger: string;
  budget: number | null;
  points: number | null;
  status: string;
  start: string | null;
  ende: string | null;
  owner: string; // Without personal number
  jiraLink: string | null;
  pspElement: string;
  kostenrechnungskreis: string | null;
  beschreibung: string | null;
}

export interface BudgetDumpData {
  programme: BudgetProgrammRow[];
  projekte: BudgetProjektRow[];
  kostentraeger: BudgetKostentraegerRow[];
  epics: BudgetEpicRow[];
  years: number[]; // Year columns for Programme + Projekte – derived from program runtime
  generatedAt: string;
  programName: string;
  programShortcut: string;
}

export interface BudgetDumpResponse {
  success: boolean;
  data?: BudgetDumpData;
  error?: string;
}

// Fallback year window if no program dates are available
export const BUDGET_YEAR_COLUMNS_FALLBACK: number[] = [
  2024, 2025, 2026, 2027, 2028, 2029, 2030, 2031, 2032,
];

// Map EpicType enum → German label as in the spec
export function epicTypeLabel(t: string | null | undefined): string {
  switch (t) {
    case "personal_team":
      return "Personal (Team)";
    case "personal_management":
      return "Personal (Management)";
    case "material":
      return "Sachmittel";
    default:
      return t ?? "";
  }
}

export function epicReleaseStatusLabel(s: string | null | undefined): string {
  switch (s) {
    case "backlog":
      return "Backlog";
    case "implementing":
      return "Implementing";
    case "done":
      return "Done";
    default:
      return s ?? "";
  }
}

export function costCenterApprovalStatusLabel(s: string | null | undefined): string {
  switch (s) {
    case "offen":
      return "Offen";
    case "freigegeben":
      return "Freigegeben";
    case "abgeschlossen":
      return "Abgeschlossen";
    default:
      return s ?? "";
  }
}
