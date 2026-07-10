import { MultiSelectOption } from "@/components/steuerung-dashboard/option-multi-select";

// Projekte-Tab: Status- und Phasen-Optionen.
export const PROJECT_STATUS_OPTIONS: MultiSelectOption[] = [
  { value: "planning", label: "Planung" },
  { value: "active", label: "Aktiv" },
  { value: "on_hold", label: "Pausiert" },
  { value: "completed", label: "Abgeschlossen" },
  { value: "cancelled", label: "Abgebrochen" },
];

export const PROJECT_PHASE_OPTIONS: MultiSelectOption[] = [
  { value: "initialisierung", label: "Initialisierung" },
  { value: "umsetzung", label: "Umsetzung" },
  { value: "abschluss", label: "Abschluss" },
  { value: "keine", label: "Ohne Phase" },
];

// Kostenträger-Tab: Status- und Typ-Optionen.
export const COST_CENTER_STATUS_OPTIONS: MultiSelectOption[] = [
  { value: "freigegeben", label: "Freigegeben" },
  { value: "offen", label: "Offen" },
  { value: "abgeschlossen", label: "Abgeschlossen" },
];

export const COST_CENTER_TYPE_OPTIONS: MultiSelectOption[] = [
  { value: "LBC", label: "LBC" },
  { value: "SLA", label: "SLA" },
  { value: "Sonstiges", label: "Sonstiges" },
];

// Epics-Tab: Status- und Typ-Optionen.
export const EPIC_STATUS_OPTIONS: MultiSelectOption[] = [
  { value: "backlog", label: "Backlog" },
  { value: "implementing", label: "Implementing" },
  { value: "done", label: "Done" },
];

export const EPIC_TYPE_OPTIONS: MultiSelectOption[] = [
  { value: "personal_team", label: "Personal (Team)" },
  { value: "personal_management", label: "Personal (Führung)" },
  { value: "material", label: "Sachmittel" },
];

/** Convenience: all values of an option list (used to default to "all selected"). */
export const allValues = (options: MultiSelectOption[]): string[] =>
  options.map((o) => o.value);
