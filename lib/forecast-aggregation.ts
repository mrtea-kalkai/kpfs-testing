/**
 * Shared helpers for the dashboard "Daten aktualisieren" workflow.
 *
 * The workflow paginates the /api/reports/data-dump endpoint, sums Ist-Kosten
 * up to the program's Stichtag (deadline) and persists the result in one of
 * the three actual-costs snapshot tables. The same shape is used by the
 * Projekte, Kostenträger and Epics tables on /steuerung/dashboard.
 */

// Subset of DataDumpRow that the forecast / snapshot logic needs. The real
// row has many more columns — we only declare what we actually read.
export interface ForecastDataDumpRow {
  jahr: number;
  monat: number | null;
  tag: number | null;
  psp: number | string | null;
  kostenIst: number | null;
  kostenPlan: number | null;
  /**
   * Cost type of the row, emitted by the data-dump API. Used to split the
   * "Plan nach Stichtag" portion of a forecast into its personnel
   * (Personalplanung) and material (Sachmittel) parts. Optional so callers
   * that don't need the breakdown keep working unchanged.
   */
  kostentyp?: "Personal" | "Sachmittel" | string | null;
}

interface PaginatedDataDumpResponse {
  success: boolean;
  data: ForecastDataDumpRow[];
  meta: {
    page: number;
    pageSize: number;
    totalCount: number;
    totalPages: number;
  };
  error?: string;
}

export interface ProgramDTO {
  id: string;
  deadline?: string | null;
}

/** Fetch the program's current Stichtag (deadline). */
export async function fetchProgramDeadline(
  programId: string
): Promise<string | null> {
  const res = await fetch("/api/programs");
  if (!res.ok) {
    throw new Error(`Programs API returned status ${res.status}`);
  }
  const programs = (await res.json()) as ProgramDTO[];
  const program = programs.find((p) => p.id === programId);
  return program?.deadline ?? null;
}

/**
 * Fetch ALL data-dump rows for a (programId [+ projectId]) combination.
 *
 * By default this makes a SINGLE request with `allRows=1`, which returns the
 * complete, already-filtered-and-sorted row set in one response. This is
 * byte-for-byte equivalent to paginating through every page (the server
 * builds the exact same `filteredRows` array either way and only slices it
 * for pagination) — but it runs the expensive server-side computation once
 * instead of once per page.
 *
 * Pass `paginate: true` to fall back to the legacy page-by-page fetch (kept
 * for safety / debugging); the returned rows are identical.
 */
export async function fetchAllDataDumpRows(params: {
  programId: string;
  projectId?: string;
  paginate?: boolean;
}): Promise<ForecastDataDumpRow[]> {
  const { programId, projectId, paginate } = params;

  // --- Single-shot path (default): one request, same rows, no per-page
  // recomputation on the server. ---
  if (!paginate) {
    const qs = new URLSearchParams({
      programId,
      planungsversion: "Forecast",
      allRows: "1",
    });
    if (projectId) qs.set("projectId", projectId);

    const response = await fetch(`/api/reports/data-dump?${qs.toString()}`);
    if (!response.ok) {
      throw new Error(`Berichts-API lieferte Status ${response.status}`);
    }
    const data = (await response.json()) as PaginatedDataDumpResponse;
    if (!data.success) {
      throw new Error(data.error || "Unbekannter Fehler beim Laden");
    }
    return data.data;
  }

  // --- Legacy pagination path (opt-in). ---
  const pageSize = 100;
  let page = 1;
  let totalPages = 1;
  const allRows: ForecastDataDumpRow[] = [];

  do {
    const qs = new URLSearchParams({
      programId,
      planungsversion: "Forecast",
      page: page.toString(),
      pageSize: pageSize.toString(),
    });
    if (projectId) qs.set("projectId", projectId);

    const response = await fetch(`/api/reports/data-dump?${qs.toString()}`);
    if (!response.ok) {
      throw new Error(`Berichts-API lieferte Status ${response.status}`);
    }
    const data = (await response.json()) as PaginatedDataDumpResponse;
    if (!data.success) {
      throw new Error(data.error || "Unbekannter Fehler beim Laden");
    }
    allRows.push(...data.data);
    totalPages = data.meta.totalPages;
    page += 1;
  } while (page <= totalPages);

  return allRows;
}

/**
 * Convert a Stichtag string ("YYYY-MM-DD" or ISO date) into a UTC midnight
 * timestamp so it can be compared with row timestamps. Returns null when
 * the program has no deadline configured.
 */
export function stichtagToTime(stichtag: string | null | undefined): number | null {
  if (!stichtag) return null;
  const parsed = new Date(stichtag);
  if (isNaN(parsed.getTime())) return null;
  return Date.UTC(
    parsed.getUTCFullYear(),
    parsed.getUTCMonth(),
    parsed.getUTCDate()
  );
}

/** UTC midnight timestamp for a data-dump row's (jahr, monat, tag) tuple. */
export function rowToTime(row: ForecastDataDumpRow): number {
  return Date.UTC(row.jahr, (row.monat || 1) - 1, row.tag || 1);
}

/**
 * Sum Ist-Kosten and Plan-Kosten across the supplied rows, applying the
 * Stichtag rule:
 *   - Ist: row.date <= Stichtag (inclusive)
 *   - Plan: row.date  > Stichtag (exclusive)
 * When `pspFilter` is provided, only rows whose `psp` (as string) is in
 * that set are considered. This is how Epic/Kostenträger filtering works
 * (PSP-Element -> Epic [-> CostCenter]).
 */
export function aggregateIstAndPlan(
  rows: ForecastDataDumpRow[],
  stichtagTime: number | null,
  pspFilter?: Set<string>
): { kostenIstTotal: number; kostenPlanTotal: number } {
  let kostenIstTotal = 0;
  let kostenPlanTotal = 0;

  for (const row of rows) {
    if (pspFilter) {
      // Defensive: data-dump can emit `psp` as string or number. Trim to
      // be robust against accidental whitespace in epic.pspElements.
      const psp = row.psp == null ? "" : String(row.psp).trim();
      if (!pspFilter.has(psp)) continue;
    }
    const rowTime = rowToTime(row);

    if (typeof row.kostenIst === "number" && row.kostenIst !== 0) {
      if (stichtagTime === null || rowTime <= stichtagTime) {
        kostenIstTotal += row.kostenIst;
      }
    }
    if (typeof row.kostenPlan === "number" && row.kostenPlan !== 0) {
      if (stichtagTime === null || rowTime > stichtagTime) {
        kostenPlanTotal += row.kostenPlan;
      }
    }
  }

  return { kostenIstTotal, kostenPlanTotal };
}

/**
 * Split the "Plan nach Stichtag" (> Stichtag) portion of a forecast into its
 * two cost types based on the row's `kostentyp`:
 *   - Personal     -> planCostsPersonal
 *   - Sachmittel    -> planCostsSachmittel
 *
 * Only Plan-Werte (row.date > Stichtag) are considered — Ist-Werte are
 * ignored here, matching the project's `cachedPlanCosts` decomposition:
 *   cachedPlanCosts = Ist (<= Stichtag) + planCostsPersonal + planCostsSachmittel
 *
 * Rows whose `kostentyp` is neither "Personal" nor "Sachmittel" are ignored
 * for the breakdown (they don't contribute a planned cost type we can
 * attribute). `pspFilter` works exactly as in {@link aggregateIstAndPlan}.
 */
export function aggregatePlanByKostentyp(
  rows: ForecastDataDumpRow[],
  stichtagTime: number | null,
  pspFilter?: Set<string>
): { planCostsPersonal: number; planCostsSachmittel: number } {
  let planCostsPersonal = 0;
  let planCostsSachmittel = 0;

  for (const row of rows) {
    if (pspFilter) {
      const psp = row.psp == null ? "" : String(row.psp).trim();
      if (!pspFilter.has(psp)) continue;
    }

    if (typeof row.kostenPlan !== "number" || row.kostenPlan === 0) continue;

    const rowTime = rowToTime(row);
    const isPlan = stichtagTime === null || rowTime > stichtagTime;
    if (!isPlan) continue;

    if (row.kostentyp === "Personal") {
      planCostsPersonal += row.kostenPlan;
    } else if (row.kostentyp === "Sachmittel") {
      planCostsSachmittel += row.kostenPlan;
    }
  }

  return { planCostsPersonal, planCostsSachmittel };
}

/**
 * Split the "Ist bis Stichtag" (<= Stichtag) portion of a forecast into its
 * two cost types based on the row's `kostentyp`:
 *   - Personal     -> istCostsPersonal
 *   - Sachmittel    -> istCostsSachmittel
 *
 * Only Ist-Werte (row.date <= Stichtag) are considered — Plan-Werte are
 * ignored here. This is the Ist counterpart of
 * {@link aggregatePlanByKostentyp} and, together with it, yields the full
 * decomposition the Personal- vs. Sachkosten chart needs:
 *   Personal (total) = istCostsPersonal + planCostsPersonal
 *   Sachmittel (total) = istCostsSachmittel + planCostsSachmittel
 *
 * Rows whose `kostentyp` is neither "Personal" nor "Sachmittel" are ignored
 * for the breakdown. `pspFilter` works exactly as in
 * {@link aggregateIstAndPlan}.
 */
export function aggregateIstByKostentyp(
  rows: ForecastDataDumpRow[],
  stichtagTime: number | null,
  pspFilter?: Set<string>
): { istCostsPersonal: number; istCostsSachmittel: number } {
  let istCostsPersonal = 0;
  let istCostsSachmittel = 0;

  for (const row of rows) {
    if (pspFilter) {
      const psp = row.psp == null ? "" : String(row.psp).trim();
      if (!pspFilter.has(psp)) continue;
    }

    if (typeof row.kostenIst !== "number" || row.kostenIst === 0) continue;

    const rowTime = rowToTime(row);
    const isIst = stichtagTime === null || rowTime <= stichtagTime;
    if (!isIst) continue;

    if (row.kostentyp === "Personal") {
      istCostsPersonal += row.kostenIst;
    } else if (row.kostentyp === "Sachmittel") {
      istCostsSachmittel += row.kostenIst;
    }
  }

  return { istCostsPersonal, istCostsSachmittel };
}
