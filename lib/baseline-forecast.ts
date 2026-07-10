/**
 * Read-only helpers for the Basisplanung (Baseline) page.
 *
 * The Basisplanung page does NOT own any planning data. It only READS the
 * live forecast data that belongs to the other planning pages, via the
 * canonical /api/reports/data-dump endpoint (the same data emitted in the
 * Datendump). From those rows it derives:
 *   - the Personal / Sachmittel / Total Forecast costs
 *   - the effective start/end date (first/last day with Plan- or Ist-values)
 *   - whether Plan/Ist values exist outside the project runtime
 *
 * Nothing here writes planning data; it is purely a read + aggregate layer.
 */

export interface BaselineDumpRow {
  kostentyp?: "Personal" | "Sachmittel" | string | null;
  kostenIst: number | null;
  kostenPlan: number | null;
  jahr: number;
  monat: number | null;
  tag: number | null;
}

interface PaginatedDataDumpResponse {
  success: boolean;
  data: BaselineDumpRow[];
  meta: { page: number; pageSize: number; totalPages: number };
  error?: string;
}

/**
 * Fetch ALL live Forecast data-dump rows for a single project, paginating
 * until the API reports no more pages. This is the read-only source for the
 * Basisplanung page.
 */
export async function fetchProjectForecastRows(params: {
  programId: string;
  projectId: string;
}): Promise<BaselineDumpRow[]> {
  const { programId, projectId } = params;
  const pageSize = 200;
  let page = 1;
  let totalPages = 1;
  const allRows: BaselineDumpRow[] = [];

  do {
    const qs = new URLSearchParams({
      programId,
      projectId,
      planungsversion: "Forecast",
      page: page.toString(),
      pageSize: pageSize.toString(),
    });

    const response = await fetch(`/api/reports/data-dump?${qs.toString()}`);
    if (!response.ok) {
      throw new Error(`Berichts-API lieferte Status ${response.status}`);
    }
    const data = (await response.json()) as PaginatedDataDumpResponse;
    if (!data.success) {
      throw new Error(data.error || "Unbekannter Fehler beim Laden der Forecast-Daten");
    }
    allRows.push(...(data.data || []));
    totalPages = data.meta?.totalPages ?? 1;
    page += 1;
  } while (page <= totalPages);

  return allRows;
}

/** UTC midnight timestamp for a row's (jahr, monat, tag) tuple. */
function rowTime(row: BaselineDumpRow): number {
  return Date.UTC(row.jahr, (row.monat || 1) - 1, row.tag || 1);
}

/** Format a row's date as an ISO "YYYY-MM-DD" string. */
function rowDateISO(row: BaselineDumpRow): string {
  const y = row.jahr;
  const m = String(row.monat || 1).padStart(2, "0");
  const d = String(row.tag || 1).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function rowHasValue(row: BaselineDumpRow): boolean {
  return (
    (row.kostenPlan != null && row.kostenPlan !== 0) ||
    (row.kostenIst != null && row.kostenIst !== 0)
  );
}

export interface ForecastSummary {
  personalCosts: number;
  sachmittelCosts: number;
  totalCosts: number;
  /** First day with Plan- or Ist-values (ISO yyyy-mm-dd) or null. */
  firstDataDate: string | null;
  /** Last day with Plan- or Ist-values (ISO yyyy-mm-dd) or null. */
  lastDataDate: string | null;
  hasData: boolean;
}

/**
 * Aggregate Personal / Sachmittel / Total Forecast costs and derive the
 * effective data date range from the supplied data-dump rows. Optionally
 * restrict to a date window (used for PI-Baselines).
 */
export function summarizeForecast(
  rows: BaselineDumpRow[],
  window?: { startTime: number; endTime: number }
): ForecastSummary {
  let personalCosts = 0;
  let sachmittelCosts = 0;
  let firstTime: number | null = null;
  let lastTime: number | null = null;
  let firstISO: string | null = null;
  let lastISO: string | null = null;

  for (const row of rows) {
    if (window) {
      const t = rowTime(row);
      if (t < window.startTime || t > window.endTime) continue;
    }

    const cost = (row.kostenIst ?? 0) + (row.kostenPlan ?? 0);
    if (row.kostentyp === "Sachmittel") {
      sachmittelCosts += cost;
    } else {
      // Default to Personal for "Personal" and any other/unknown type.
      personalCosts += cost;
    }

    if (rowHasValue(row)) {
      const t = rowTime(row);
      if (firstTime === null || t < firstTime) {
        firstTime = t;
        firstISO = rowDateISO(row);
      }
      if (lastTime === null || t > lastTime) {
        lastTime = t;
        lastISO = rowDateISO(row);
      }
    }
  }

  return {
    personalCosts: Math.round(personalCosts),
    sachmittelCosts: Math.round(sachmittelCosts),
    totalCosts: Math.round(personalCosts + sachmittelCosts),
    firstDataDate: firstISO,
    lastDataDate: lastISO,
    hasData: firstTime !== null,
  };
}

/** Parse an ISO date / date-time string to a UTC-midnight timestamp. */
export function dateToTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const d = new Date(value);
  if (isNaN(d.getTime())) return null;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/** In which planning area (Personal / Sachmittel) out-of-range values exist. */
export interface RangeCategories {
  personal: boolean;
  sachmittel: boolean;
}

export interface RangeValidation {
  hasValuesBeforeStart: boolean;
  hasValuesAfterEnd: boolean;
  /** Which planning areas hold values before the project start. */
  beforeStartCategories: RangeCategories;
  /** Which planning areas hold values after the project end. */
  afterEndCategories: RangeCategories;
}

/**
 * Human-readable German suffix naming the planning area(s) in which the
 * out-of-range values were found, e.g. " in der Personalplanung" or
 * " in der Personal- und Sachmittelplanung". Returns an empty string when
 * neither area applies.
 */
export function categoriesLabel(categories: RangeCategories): string {
  if (categories.personal && categories.sachmittel) {
    return " in der Personal- und Sachmittelplanung";
  }
  if (categories.personal) {
    return " in der Personalplanung";
  }
  if (categories.sachmittel) {
    return " in der Sachmittelplanung";
  }
  return "";
}

/**
 * Check whether Plan- or Ist-values exist outside the project runtime
 * (before projectStart or after projectEnd), and record in which planning
 * area (Personal / Sachmittel) those out-of-range values were found.
 */
export function validateAgainstProjectRuntime(
  rows: BaselineDumpRow[],
  projectStart: string | null | undefined,
  projectEnd: string | null | undefined
): RangeValidation {
  const startTime = dateToTime(projectStart);
  const endTime = dateToTime(projectEnd);

  let hasValuesBeforeStart = false;
  let hasValuesAfterEnd = false;
  const beforeStartCategories: RangeCategories = { personal: false, sachmittel: false };
  const afterEndCategories: RangeCategories = { personal: false, sachmittel: false };

  for (const row of rows) {
    if (!rowHasValue(row)) continue;
    const t = rowTime(row);
    const isPersonal = row.kostentyp === "Personal";
    const isSachmittel = row.kostentyp === "Sachmittel";

    if (startTime !== null && t < startTime) {
      hasValuesBeforeStart = true;
      if (isPersonal) beforeStartCategories.personal = true;
      if (isSachmittel) beforeStartCategories.sachmittel = true;
    }
    if (endTime !== null && t > endTime) {
      hasValuesAfterEnd = true;
      if (isPersonal) afterEndCategories.personal = true;
      if (isSachmittel) afterEndCategories.sachmittel = true;
    }
  }

  return {
    hasValuesBeforeStart,
    hasValuesAfterEnd,
    beforeStartCategories,
    afterEndCategories,
  };
}
