/**
 * Data Dump Types für den Bereich Berichte
 *
 * Exakte Spaltenstruktur wie im XLSX-Sheet "Dump" der Referenzdatei
 * KPFS_Data-Dump_20260302.xlsx
 */

// =============================================================================
// Dump-Zeile: 32 Spalten (A–AF), exakte Reihenfolge
// =============================================================================

export interface DataDumpRow {
  /** A – Mitarbeiter-Name, Rollenname (generisch) oder Sachmittel-Thema */
  name: string | null;
  /** B – Personalnummer (nur Personal); "-" für generische Personalplanungs-Einträge */
  personalnummer: number | string | null;
  /** C – intern / extern */
  anstellung: string | null;
  /** D – Personaltyp: "Generisch" (kein Mitarbeiter), "Name" (Mitarbeiter), "-" (Sachmittel) */
  personaltyp: "Generisch" | "Name" | "-";
  /** E – Personal / Sachmittel */
  kostentyp: "Personal" | "Sachmittel";
  /** E – z.B. Lizenzen, Dienstleistung (nur Sachmittel) */
  kostenart: string | null;
  /** F – Lieferant (nur Sachmittel) */
  lieferant: string | null;
  /** G – LBC-Name / Kostenträger */
  kostentraeger: string | null;
  /** H – Epic-Name */
  epic: string | null;
  /** I – PSP-Element */
  psp: number | string | null;
  /** J */
  jahr: number;
  /** K */
  monat: number;
  /** L */
  tag: number;
  /**
   * M – Planungsversion. Mögliche Werte:
   *   - "Aktuelle Planung" – die aktuelle, im Planung-Tab ausgewertete
   *     Planung (ersetzt das frühere "Forecast"-Label, das nur noch intern
   *     als Filterwert verwendet wird).
   *   - "Basisplanung N" – Snapshot-Zeile einer konkreten Basisplanung
   *     mit der Nummer N (siehe lib/basisplanung-snapshot.ts). Die Zahl
   *     wird beim Erfassen des Snapshots in den Spaltenwert eingebrannt,
   *     damit ein einzelner XLSX-Export Zeilen aus mehreren Basisplanungen
   *     unterscheidbar nebeneinander auflisten kann.
   *   - "Basisplanung" – Legacy-Wert, der nur noch vom alten "baselines"-
   *     Tabellen-Pfad ausgegeben wird (siehe buildSachmittelRows mit
   *     isBaseline=true).
   */
  planungsversion: "Basisplanung" | "Aktuelle Planung" | `Basisplanung ${number}` | "Forecast";
  /** N – Programmkürzel */
  programm: string;
  /** O – PI-Nummer (z.B. 243) oder benutzerdefinierter PI-Name */
  pi: number | string | null;
  /** P – Sprint-Nummer (z.B. 23.1) oder benutzerdefinierter Name */
  sprint: number | string | null;
  /** Q – Eigenleistung / Fremdleistung */
  el_fl: "Eigenleistung" | "Fremdleistung" | null;
  /** R */
  projekt: string | null;
  /** S */
  projekttyp: string | null;
  /** T */
  team: string | null;
  /** U */
  rolle: string | null;
  /** V */
  einsatzprofil: string | null;
  /** W – Kostenstellennummer */
  kostenstelle: number | string | null;
  /** X */
  kostenstellenName: string | null;
  /** Y – Plan / Abgrenzung / Rechnung */
  sachmittelstatus: "Plan" | "Abgrenzung" | "Rechnung" | null;
  /** Z – Investitionskosten (nur Sachmittel) */
  investitionskosten: "Ja" | "Nein" | null;
  /** AA */
  kostensatz: number | null;
  /** AB */
  stundenIst: number | null;
  /** AC */
  stundenPlan: number | null;
  /** AD */
  stundenTotal: number | null;
  /** AE */
  kostenIst: number | null;
  /** AF */
  kostenPlan: number | null;
  /** AG */
  kostenTotal: number | null;
}

// Die 33 Spaltenkeys in der Reihenfolge A–AG
export const DUMP_COLUMN_ORDER: (keyof DataDumpRow)[] = [
  "name",
  "personalnummer",
  "anstellung",
  "personaltyp",
  "kostentyp",
  "kostenart",
  "lieferant",
  "kostentraeger",
  "epic",
  "psp",
  "jahr",
  "monat",
  "tag",
  "planungsversion",
  "programm",
  "pi",
  "sprint",
  "el_fl",
  "projekt",
  "projekttyp",
  "team",
  "rolle",
  "einsatzprofil",
  "kostenstelle",
  "kostenstellenName",
  "sachmittelstatus",
  "investitionskosten",
  "kostensatz",
  "stundenIst",
  "stundenPlan",
  "stundenTotal",
  "kostenIst",
  "kostenPlan",
  "kostenTotal",
];

export const DUMP_COLUMN_HEADERS: Record<keyof DataDumpRow, string> = {
  name: "Name",
  personalnummer: "Personalnummer",
  anstellung: "Anstellung",
  personaltyp: "Personaltyp",
  kostentyp: "Kostentyp",
  kostenart: "Kostenart",
  lieferant: "Lieferant",
  kostentraeger: "Kostenträger",
  epic: "Epic",
  psp: "PSP",
  jahr: "Jahr",
  monat: "Monat",
  tag: "Tag",
  planungsversion: "Planungsversion",
  programm: "Programm",
  pi: "PI",
  sprint: "Sprint",
  el_fl: "EL/FL",
  projekt: "Projekt",
  projekttyp: "Projekttyp",
  team: "Team",
  rolle: "Rolle",
  einsatzprofil: "Einsatzprofil",
  kostenstelle: "Kostenstelle",
  kostenstellenName: "Kostenstellen-Name",
  sachmittelstatus: "Sachmittelstatus",
  investitionskosten: "Investitionskosten",
  kostensatz: "Kostensatz",
  stundenIst: "Stunden (Ist)",
  stundenPlan: "Stunden (Plan)",
  stundenTotal: "Stunden (Total)",
  kostenIst: "Kosten (Ist)",
  kostenPlan: "Kosten (Plan)",
  kostenTotal: "Kosten (Total)",
};

// =============================================================================
// Filter & Response
// =============================================================================

export interface DataDumpFilters {
  programId: string;
  /** Comma-separated program IDs or "__all__" for all programs */
  programIds?: string[];
  projectId?: string;
  planungsversion?: "Basisplanung" | "Aktuelle Planung" | "Forecast" | "all";
  kostentyp?: "Personal" | "Sachmittel" | "all";
  yearFrom?: number;
  yearTo?: number;
  monthFrom?: number;
  monthTo?: number;
  /** Date from filter (ISO date string YYYY-MM-DD) */
  dateFrom?: string;
  /** Date to filter (ISO date string YYYY-MM-DD) */
  dateTo?: string;
  /** Mitarbeiter filter (personal number) */
  mitarbeiter?: string;
  /** Search query for full-text search across all data */
  search?: string;
  /**
   * Optional: IDs of Basisplanungen whose snapshot rows should be merged
   * into the dump in addition to the current "Aktuelle Planung" rows.
   * When present, the resulting dump contains rows for both the current
   * planning and each selected Basisplanung's frozen state, so the two
   * can be compared row-by-row.
   */
  baselineIds?: string[];
}

export interface PaginatedDataDumpResponse {
  success: boolean;
  data: DataDumpRow[];
  meta: {
    totalRows: number;
    programName: string;
    programShortcut: string;
    projectName?: string;
    generatedAt: string;
    filters: DataDumpFilters;
    page: number;
    pageSize: number;
    totalPages: number;
  };
  error?: string;
}

export interface PaginatedDataDumpResponse {
  success: boolean;
  data: DataDumpRow[];
  meta: {
    totalRows: number;
    programName: string;
    programShortcut: string;
    projectName?: string;
    generatedAt: string;
    filters: DataDumpFilters;
    page: number;
    pageSize: number;
    totalPages: number;
  };
  error?: string;
}

export interface DataDumpResponse {
  success: boolean;
  data: DataDumpRow[];
  meta: {
    totalRows: number;
    programName: string;
    programShortcut: string;
    projectName?: string;
    generatedAt: string;
    filters: DataDumpFilters;
  };
  error?: string;
}

// =============================================================================
// Dokumentation
// =============================================================================

export interface FieldDescription {
  field: string;
  columnName: string;
  dataType: string;
  description: string;
  source: string;
  nullable: boolean;
}

export const FIELD_DESCRIPTIONS: FieldDescription[] = [
  { field: "name", columnName: "Name", dataType: "Text", description: "Mitarbeiter-Name (Nachname Vorname), Rollenname (generische Personalplanung) oder Sachmittel-Thema", source: "Mitarbeiter / ResourcePlan / CostPlan", nullable: false },
  { field: "personalnummer", columnName: "Personalnummer", dataType: "Zahl", description: "Personalnummer des Mitarbeiters (nur Personal); \"-\" wenn kein Mitarbeiter definiert ist", source: "Mitarbeiter", nullable: true },
  { field: "anstellung", columnName: "Anstellung", dataType: "Auswahl", description: "intern oder extern (nur Personal)", source: "Mitarbeiter", nullable: true },
  { field: "personaltyp", columnName: "Personaltyp", dataType: "Auswahl", description: "\"Generisch\" wenn kein Mitarbeiter definiert, \"Name\" bei konkretem Mitarbeiter, \"-\" bei Sachmittel", source: "Berechnet", nullable: false },
  { field: "kostentyp", columnName: "Kostentyp", dataType: "Auswahl", description: "Personal oder Sachmittel", source: "Berechnet", nullable: false },
  { field: "kostenart", columnName: "Kostenart", dataType: "Text", description: "Lizenzen, Dienstleistung, Software, etc. (nur Sachmittel)", source: "CostPlan", nullable: true },
  { field: "lieferant", columnName: "Lieferant", dataType: "Text", description: "Lieferant für Sachmittel (nur Sachmittel)", source: "CostPlan", nullable: true },
  { field: "kostentraeger", columnName: "Kostenträger", dataType: "Text", description: "LBC-Name / Kostenstellen-Name", source: "CostCenter / KostenstellenTarif", nullable: true },
  { field: "epic", columnName: "Epic", dataType: "Text", description: "Epic-Name", source: "Epic / ActualHour", nullable: true },
  { field: "psp", columnName: "PSP", dataType: "Text", description: "PSP-Element", source: "Epic / ActualHour", nullable: true },
  { field: "jahr", columnName: "Jahr", dataType: "Zahl", description: "Kalenderjahr", source: "BookingDate / CostPlan", nullable: false },
  { field: "monat", columnName: "Monat", dataType: "Zahl", description: "Monat (1–12)", source: "BookingDate / CostPlan", nullable: false },
  { field: "tag", columnName: "Tag", dataType: "Zahl", description: "Tag des Monats", source: "BookingDate / CostPlan", nullable: false },
  { field: "planungsversion", columnName: "Planungsversion", dataType: "Auswahl", description: "„Aktuelle Planung“ für die aktuelle Planung (ersetzt das frühere „Forecast“-Label), „Basisplanung N“ für eine konkrete Basisplanung oder „Basisplanung“ für Legacy-Snapshots", source: "Filter / Basisplanung-Snapshot", nullable: false },
  { field: "programm", columnName: "Programm", dataType: "Text", description: "Programmkürzel", source: "Program", nullable: false },
  { field: "pi", columnName: "PI", dataType: "Text", description: "Program Increment Nummer (z.B. 243) oder benutzerdefinierter PI-Name", source: "ProgramIncrement", nullable: true },
  { field: "sprint", columnName: "Sprint", dataType: "Zahl", description: "Sprint-Nummer", source: "Sprint", nullable: true },
  { field: "el_fl", columnName: "EL/FL", dataType: "Auswahl", description: "Eigenleistung (intern) / Fremdleistung (extern)", source: "Mitarbeiter.anstellung", nullable: true },
  { field: "projekt", columnName: "Projekt", dataType: "Text", description: "Projektname", source: "Project", nullable: true },
  { field: "projekttyp", columnName: "Projekttyp", dataType: "Text", description: "internes Vorhaben oder Kundenprojekt", source: "Project", nullable: true },
  { field: "team", columnName: "Team", dataType: "Text", description: "Teamname", source: "Team", nullable: true },
  { field: "rolle", columnName: "Rolle", dataType: "Text", description: "Rolle oder Leistungsart", source: "ActualHour.serviceType", nullable: true },
  { field: "einsatzprofil", columnName: "Einsatzprofil", dataType: "Text", description: "Leistungsart / Service Type", source: "ActualHour.serviceType", nullable: true },
  { field: "kostenstelle", columnName: "Kostenstelle", dataType: "Text", description: "Kostenstellennummer", source: "ActualHour.senderCostCenter", nullable: true },
  { field: "kostenstellenName", columnName: "Kostenstellen-Name", dataType: "Text", description: "Name der Kostenstelle", source: "KostenstellenTarif", nullable: true },
  { field: "sachmittelstatus", columnName: "Sachmittelstatus", dataType: "Auswahl", description: "Plan / Abgrenzung / Rechnung (nur Sachmittel)", source: "CostPlan.status", nullable: true },
  { field: "investitionskosten", columnName: "Investitionskosten", dataType: "Auswahl", description: "Ja / Nein - ob es sich um Investitionskosten handelt (nur Sachmittel)", source: "CostPlan.isInvestmentCost", nullable: true },
  { field: "kostensatz", columnName: "Kostensatz", dataType: "Dezimalzahl", description: "Stundensatz in CHF (nur Personal)", source: "KostenstellenTarif.yearlyRates", nullable: true },
  { field: "stundenIst", columnName: "Stunden (Ist)", dataType: "Dezimalzahl", description: "Gebuchte Ist-Stunden (nur Personal)", source: "ActualHour", nullable: true },
  { field: "stundenPlan", columnName: "Stunden (Plan)", dataType: "Dezimalzahl", description: "Geplante Stunden (nur Personal)", source: "Berechnet", nullable: true },
  { field: "stundenTotal", columnName: "Stunden (Total)", dataType: "Dezimalzahl", description: "Summe der Stunden (nur Personal)", source: "Berechnet", nullable: true },
  { field: "kostenIst", columnName: "Kosten (Ist)", dataType: "Dezimalzahl", description: "Istkosten in CHF", source: "Berechnet", nullable: true },
  { field: "kostenPlan", columnName: "Kosten (Plan)", dataType: "Dezimalzahl", description: "Plankosten in CHF", source: "Berechnet", nullable: true },
  { field: "kostenTotal", columnName: "Kosten (Total)", dataType: "Dezimalzahl", description: "Gesamtkosten in CHF", source: "Berechnet", nullable: true },
];

export const DATA_SOURCES = {
  personal: {
    description: "Personalkosten basierend auf gebuchten Ist-Stunden und Mitarbeiterdaten",
    tables: [
      "ActualHour – Gebuchte Ist-Stunden mit Datum, PSP-Element und Kostenstelle",
      "Mitarbeiter – Personalnummer, Name, Anstellung (intern/extern)",
      "KostenstellenTarif – Kostenstellen mit jährlichen Tarifsätzen",
    ],
  },
  sachmittel: {
    description: "Sachmittelkosten aus dem Kostenplan (Lizenzen, Dienstleistungen, etc.)",
    tables: [
      "CostPlan – Geplante Sachkosten mit Status (Plan/Abgrenzung/Rechnung)",
      "Epic – Zuordnung zu Epics mit PSP-Elementen",
      "CostCenter – Kostenträger (LBC)",
    ],
  },
};
