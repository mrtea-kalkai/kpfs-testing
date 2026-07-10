/**
 * Types for the "Kostenübersicht" report tab
 * (Steuerung → Berichte-Übersicht → Kostenübersicht).
 *
 * The Kostenübersicht is computed LIVE from existing data:
 *   - Budget / Freigegebenes Budget  → budgets table (/konfiguration/budgets)
 *   - Basisplanung                    → basisplanung snapshot rows (active or chosen)
 *   - Istkosten / Plankosten / Forecast → current data-dump ("Aktuelle Planung")
 *   - Delta                           → Referenz − Forecast
 *
 * No new DB tables are introduced; everything is derived on the fly.
 */

// The report elements that can be toggled on/off in the UI.
export type KostenElement =
  | "budget"
  | "freigegebenes_budget"
  | "basisplanung"
  | "istkosten"
  | "plankosten"
  | "delta";

// "Forecast" is always computed (Delta reference), but not user-toggleable.
export type KostenRowKey = KostenElement | "forecast";

// The reference used to compute Delta (Referenz − Forecast).
export type DeltaReference =
  | "budget"
  | "freigegebenes_budget"
  | "basisplanung";

// Interval for the table columns.
export type KostenInterval = "year" | "month";

// Period presets.
export type KostenPeriodMode = "total" | "current_year" | "custom";

// One "block" in the table: a headline value plus the intern/extern split,
// each keyed by the column key (year "2024" or month "2024-07").
export interface KostenBlock {
  /** Total per column (intern + extern). */
  total: Record<string, number>;
  /** Eigenleistungen (intern) per column. */
  intern: Record<string, number>;
  /** Fremdleistungen (extern) per column. */
  extern: Record<string, number>;
}

// One column descriptor.
export interface KostenColumn {
  /** Stable key: "2024" for year interval, "2024-07" for month interval. */
  key: string;
  /** Display label: "2024" or "Jul 2024". */
  label: string;
  year: number;
  /** Only set for month interval. */
  month?: number;
}

// Full response payload for the Kostenübersicht endpoint.
export interface KostenuebersichtData {
  columns: KostenColumn[];
  blocks: {
    budget: KostenBlock;
    freigegebenes_budget: KostenBlock;
    basisplanung: KostenBlock;
    istkosten: KostenBlock;
    plankosten: KostenBlock;
    forecast: KostenBlock;
    delta: KostenBlock;
  };
  meta: {
    generatedAt: string;
    deltaReference: DeltaReference;
    interval: KostenInterval;
    /** Label describing which basisplanung was used (e.g. "Aktive Basis"). */
    basisplanungLabel: string;
    programNames: string[];
    projectNames: string[];
    /** Program Stichtag (deadline) as ISO yyyy-MM-dd, if available. */
    stichtag: string | null;
  };
}

// Row metadata for rendering (label + which block it belongs to).
export interface KostenRowDef {
  key: KostenRowKey;
  label: string;
}

export const KOSTEN_ROW_LABELS: Record<KostenRowKey, string> = {
  budget: "Budget",
  freigegebenes_budget: "Freigegebenes Budget",
  basisplanung: "Basisplanung",
  istkosten: "Istkosten",
  plankosten: "Plankosten",
  forecast: "Forecast",
  delta: "Delta",
};

export const INTERN_LABEL = "Eigenleistungen (intern)";
export const EXTERN_LABEL = "Fremdleistungen (extern)";

// Helper: create an empty block.
export function emptyBlock(): KostenBlock {
  return { total: {}, intern: {}, extern: {} };
}
