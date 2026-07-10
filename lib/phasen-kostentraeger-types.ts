import { z } from "zod";

/**
 * Zod-Schemas + Typen für die Kostenträger/Epics-Tabelle im Berichte-Tab
 * "Phasen / Kostenträger / Epics".
 */

export const PhasenEpicSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  budget: z.number(),
  actual_costs: z.number(),
  rest_budget: z.number(),
  budget_usage: z.number(),
});
export type PhasenEpic = z.infer<typeof PhasenEpicSchema>;

export const PhasenCostCenterSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  budget: z.number(),
  actual_costs: z.number(),
  rest_budget: z.number(),
  budget_usage: z.number(),
  delta: z.number(),
  epics: z.array(PhasenEpicSchema),
});
export type PhasenCostCenter = z.infer<typeof PhasenCostCenterSchema>;

export const PhasenTotalSchema = z.object({
  cost_center_budget: z.number(),
  actual_costs: z.number(),
  rest_budget: z.number(),
  program_project_budget: z.number(),
  delta: z.number(),
  budget_usage: z.number(),
});
export type PhasenTotal = z.infer<typeof PhasenTotalSchema>;

export const PhasenKostentraegerResponseSchema = z.object({
  cost_centers: z.array(PhasenCostCenterSchema),
  total: PhasenTotalSchema,
});
export type PhasenKostentraegerResponse = z.infer<
  typeof PhasenKostentraegerResponseSchema
>;

/** Deutsche Beschriftung für den Kostenträger-Typ (CostCenterType-Enum). */
export const COST_CENTER_TYPE_LABELS: Record<string, string> = {
  LBC: "LBC",
  SLA: "SLA",
  Sonstiges: "sonstige",
};

/** Deutsche Beschriftung für den Epic-Typ (EpicType-Enum). */
export const EPIC_TYPE_LABELS: Record<string, string> = {
  personal_team: "Personal (Team)",
  personal_management: "Personal (Führung)",
  material: "Sachmittel",
};
