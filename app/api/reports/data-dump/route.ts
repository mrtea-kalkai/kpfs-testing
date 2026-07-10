import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  DataDumpRow,
  PaginatedDataDumpResponse,
  DataDumpFilters,
  DUMP_COLUMN_ORDER,
  DUMP_COLUMN_HEADERS,
} from "@/lib/data-dump-types";
import ExcelJS from "exceljs";
import { PassThrough } from "stream";
import {
  buildAbsenceDayLookup,
  isPlanDayBlocked,
  type AbsenceDayLookup,
} from "@/lib/absence-capacity";
import { resolveUserIdsToMitarbeiterIds } from "@/lib/absence-resolution";

// Batch size for DB queries to avoid memory spikes
const DB_BATCH_SIZE = 5000;

// ─── GET /api/reports/data-dump ──────────────────────────────────────────────

async function _GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);

    const rawProgramId = searchParams.get("programId") || "";
    const fmt = searchParams.get("format") || "json";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const pageSize = Math.min(
      100,
      Math.max(10, parseInt(searchParams.get("pageSize") || "50", 10))
    );
    // Internal single-shot mode: return EVERY computed row in one response
    // instead of paginating. Building the full program dump is expensive
    // (see buildPersonalRowsFromActual), so callers that need all rows
    // (e.g. the cron "Daten aktualisieren" jobs) must not fetch page-by-page
    // — that would rebuild the entire program once per page. With
    // `allRows=1` the heavy computation runs exactly ONCE.
    const wantAllRows = searchParams.get("allRows") === "1";

    // Parse program IDs - support "__all__" or comma-separated IDs
    let programIds: string[] = [];
    let isAllPrograms = false;

    if (rawProgramId === "__all__") {
      isAllPrograms = true;
      // All programs are selectable, regardless of status
      const allPrograms = await prisma.program.findMany({
        where: {
          isActive: true,
        },
        select: { id: true },
      });
      programIds = allPrograms.map((p) => p.id);
    } else if (rawProgramId.includes(",")) {
      programIds = rawProgramId.split(",").filter(Boolean);
    } else if (rawProgramId) {
      programIds = [rawProgramId];
    }

    if (programIds.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Mindestens ein Programm muss ausgewählt werden",
        },
        { status: 400 }
      );
    }

    // Validate all program IDs exist
    const programs = await prisma.program.findMany({
      where: { id: { in: programIds } },
      select: { id: true, name: true, programShortcut: true },
    });

    if (programs.length === 0) {
      return NextResponse.json(
        { success: false, error: "Keine gültigen Programme gefunden" },
        { status: 404 }
      );
    }

    const programMap = new Map(programs.map((p) => [p.id, p]));

    // Parse project IDs - support "__all__" or comma-separated IDs
    const rawProjectId = searchParams.get("projectId") || "";
    let projectIds: string[] | undefined;
    if (rawProjectId && rawProjectId !== "__all__") {
      if (rawProjectId.includes(",")) {
        projectIds = rawProjectId.split(",").filter(Boolean);
      } else {
        projectIds = [rawProjectId];
      }
    }

    // Parse planungsversion - support comma-separated values or "all"
    const rawPlanungsversion = searchParams.get("planungsversion") || "all";
    let planungsversionFilter: ("Basisplanung" | "Forecast")[] | "all" = "all";
    if (rawPlanungsversion !== "all") {
      if (rawPlanungsversion.includes(",")) {
        planungsversionFilter = rawPlanungsversion.split(",").filter(Boolean) as ("Basisplanung" | "Forecast")[];
      } else {
        planungsversionFilter = [rawPlanungsversion as "Basisplanung" | "Forecast"];
      }
    }

    // Parse baselineIds - optional, comma-separated list of basisplanung IDs.
    // When at least one ID is present, the data-dump is extended by the
    // snapshot rows (basisplanung_data_dump_rows) of those basisplanungen.
    // Each selected basisplanung must be active and its program/project must
    // match the current program/project filter, otherwise it is silently
    // dropped (frontend already filters to current selection, but we
    // double-check server-side).
    const rawBaselineIds = searchParams.get("baselineIds") || "";
    const baselineIds = rawBaselineIds
      ? rawBaselineIds.split(",").filter(Boolean)
      : [];

    // Parse kostentyp - support comma-separated values or "all"
    const rawKostentyp = searchParams.get("kostentyp") || "all";
    let kostentypFilter: ("Personal" | "Sachmittel")[] | "all" = "all";
    if (rawKostentyp !== "all") {
      if (rawKostentyp.includes(",")) {
        kostentypFilter = rawKostentyp.split(",").filter(Boolean) as ("Personal" | "Sachmittel")[];
      } else {
        kostentypFilter = [rawKostentyp as "Personal" | "Sachmittel"];
      }
    }

    const filters: DataDumpFilters = {
      programId: rawProgramId,
      programIds,
      projectId: projectIds ? projectIds[0] : undefined,
      planungsversion:
        planungsversionFilter === "all" ? "all" : planungsversionFilter[0],
      kostentyp:
        kostentypFilter === "all" ? "all" : kostentypFilter[0],
      yearFrom: searchParams.get("yearFrom")
        ? parseInt(searchParams.get("yearFrom")!)
        : undefined,
      yearTo: searchParams.get("yearTo")
        ? parseInt(searchParams.get("yearTo")!)
        : undefined,
      monthFrom: searchParams.get("monthFrom")
        ? parseInt(searchParams.get("monthFrom")!)
        : undefined,
      monthTo: searchParams.get("monthTo")
        ? parseInt(searchParams.get("monthTo")!)
        : undefined,
      // New date filters (ISO date strings YYYY-MM-DD)
      dateFrom: searchParams.get("dateFrom") || undefined,
      dateTo: searchParams.get("dateTo") || undefined,
      // Mitarbeiter filter (personal number)
      mitarbeiter: searchParams.get("mitarbeiter") || undefined,
      // Search query for full-text search
      search: searchParams.get("search") || undefined,
      // Basisplanungen to merge into the dump
      baselineIds: baselineIds.length > 0 ? baselineIds : undefined,
    };

    let projectName: string | undefined;
    if (projectIds && projectIds.length === 1) {
      const p = await prisma.project.findUnique({
        where: { id: projectIds[0] },
        select: { name: true },
      });
      projectName = p?.name;
    } else if (projectIds && projectIds.length > 1) {
      projectName = `${projectIds.length} Projekte`;
    }

    // Build program shortcut lookup
    const shortcutForProgram = (pid: string | null | undefined): string => {
      if (!pid) return "";
      return programMap.get(pid)?.programShortcut ?? "";
    };

    // Determine which data to include based on filters
    // If a specific Mitarbeiter is selected, exclude Sachmittel (they are not person-related)
    const hasMitarbeiterFilter = Boolean(filters.mitarbeiter);
    const wP = kostentypFilter === "all" || (Array.isArray(kostentypFilter) && kostentypFilter.includes("Personal"));
    const wS = !hasMitarbeiterFilter && (kostentypFilter === "all" || (Array.isArray(kostentypFilter) && kostentypFilter.includes("Sachmittel")));
    const wF = planungsversionFilter === "all" || (Array.isArray(planungsversionFilter) && planungsversionFilter.includes("Forecast"));
    const wB = planungsversionFilter === "all" || (Array.isArray(planungsversionFilter) && planungsversionFilter.includes("Basisplanung"));

    // Build program display name
    const programName = isAllPrograms
      ? "Alle Programme"
      : programs.map((p) => p.name).join(", ");
    const programShortcut = isAllPrograms
      ? "ALLE"
      : programs.map((p) => p.programShortcut).join(", ");

    if (fmt === "xlsx") {
      // For XLSX export, use streaming approach for large datasets
      return generateXlsxStreaming(
        programIds,
        shortcutForProgram,
        filters,
        projectIds,
        wP,
        wS,
        wB,
        wF,
        programShortcut,
        baselineIds,
        kostentypFilter,
      );
    }

    // For JSON, we still need to build all rows and paginate
    // Build rows - process programs in batches of 3 for parallelism
    const allRows: DataDumpRow[] = [];

    for (let i = 0; i < programIds.length; i += 3) {
      const batch = programIds.slice(i, i + 3);
      const batchPromises: Promise<DataDumpRow[]>[] = [];

      for (const pid of batch) {
        const sc = shortcutForProgram(pid);
        const singleFilter: DataDumpFilters = {
          ...filters,
          programId: pid,
          programIds: [pid],
        };
        // Pass projectIds to the filter functions
        if (wP && wB)
          batchPromises.push(
            buildPersonalRowsFromActual(singleFilter, sc, true, projectIds)
          );
        if (wS && wB)
          batchPromises.push(buildSachmittelRows(singleFilter, sc, true, projectIds));
        if (wP && wF)
          batchPromises.push(
            buildPersonalRowsFromActual(singleFilter, sc, false, projectIds)
          );
        if (wS && wF)
          batchPromises.push(buildSachmittelRows(singleFilter, sc, false, projectIds));
      }

      const batchResults = await Promise.all(batchPromises);
      for (const rows of batchResults) {
        allRows.push(...rows);
      }
    }

    // When the user has selected one or more Basisplanungen in the new
    // multi-select dropdown, extend the dump with the snapshot rows of
    // those Basisplanungen (one row per XLSX row that the Planung tab
    // emitted when the Basisplanung was created). Each snapshot row
    // carries the Basisplanung's own planungsversion label (e.g.
    // "Basisplanung 3"), so the merged dump can be compared against the
    // current Aktuelle Planung row by row.
    if (baselineIds.length > 0) {
      const baselineRows = await fetchBaselineSnapshotRows(
        baselineIds,
        programIds,
        projectIds,
        filters.dateFrom,
        filters.dateTo,
        kostentypFilter,
        filters.mitarbeiter,
      );
      allRows.push(...baselineRows);
    }

    // Normalize the legacy "Forecast" label to the new "Aktuelle Planung"
    // label so the Planung tab (and the XLSX export) display the new
    // wording consistently. The internal type still allows "Forecast" for
    // backwards-compat with downstream consumers; we just swap the visible
    // string here.
    for (const row of allRows) {
      if (row.planungsversion === "Forecast") {
        row.planungsversion = "Aktuelle Planung" as DataDumpRow["planungsversion"];
      }
    }

    // Sort all rows. Primary sort key is the calendar date
    // (Jahr → Monat → Tag) as required for the comparison use case.
    // Secondary keys (Programm, Planungsversion, Kostentyp, Name) are
    // kept so the table stays readable when many rows share a date.
    allRows.sort((a, b) => {
      if (a.jahr !== b.jahr) return a.jahr - b.jahr;
      if (a.monat !== b.monat) return a.monat - b.monat;
      if (a.tag !== b.tag) return a.tag - b.tag;
      if (a.programm !== b.programm)
        return (a.programm ?? "").localeCompare(b.programm ?? "");
      if (a.planungsversion !== b.planungsversion)
        return (a.planungsversion ?? "").localeCompare(b.planungsversion ?? "");
      const ka = a.kostentyp === "Personal" ? 0 : 1;
      const kb = b.kostentyp === "Personal" ? 0 : 1;
      if (ka !== kb) return ka - kb;
      if ((a.name ?? "") !== (b.name ?? ""))
        return (a.name ?? "").localeCompare(b.name ?? "");
      return 0;
    });

    // Apply search filter if provided
    let filteredRows = allRows;
    if (filters.search && filters.search.trim()) {
      const searchLower = filters.search.toLowerCase().trim();
      filteredRows = allRows.filter((row) => {
        // Search across multiple fields
        const searchableFields = [
          row.name,
          row.personalnummer?.toString(),
          row.anstellung,
          row.personaltyp,
          row.kostentyp,
          row.kostenart,
          row.lieferant,
          row.kostentraeger,
          row.epic,
          row.psp,
          row.planungsversion,
          row.programm,
          row.pi,
          row.sprint,
          row.el_fl,
          row.projekt,
          row.projekttyp,
          row.team,
          row.rolle,
          row.einsatzprofil,
          row.kostenstelle,
          row.kostenstellenName,
          row.sachmittelstatus,
        ];
        return searchableFields.some(
          (field) => field && String(field).toLowerCase().includes(searchLower)
        );
      });
    }

    // For JSON: return server-side paginated result
    const totalRows = filteredRows.length;
    const totalPages = wantAllRows
      ? 1
      : Math.max(1, Math.ceil(totalRows / pageSize));
    const startIdx = wantAllRows ? 0 : (page - 1) * pageSize;
    const endIdx = wantAllRows
      ? totalRows
      : Math.min(startIdx + pageSize, totalRows);
    const pagedData = filteredRows.slice(startIdx, endIdx);

    const response: PaginatedDataDumpResponse = {
      success: true,
      data: pagedData,
      meta: {
        totalRows,
        programName,
        programShortcut,
        projectName,
        generatedAt: new Date().toISOString(),
        filters,
        page,
        pageSize,
        totalPages,
      },
    };
    return NextResponse.json(response);
  } catch (error) {
    console.error("Data Dump Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Fehler",
      },
      { status: 500 }
    );
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// Helper function to get valid PSP elements for filtering
// Chain: Programm → Projekt → Kostenträger (CostCenter) → Epic → PSP-Element
// ═════════════════════════════════════════════════════════════════════════════

async function getValidPspElementsForFilters(
  programIds: string[],
  projectIds?: string[]
): Promise<Set<string>> {
  // Build the where clause for CostCenters
  // CostCenter belongs to a Program (programId) and optionally to a Project (projectId)
  interface CostCenterWhereClause {
    isActive: boolean;
    programId: { in: string[] };
    projectId?: { in: string[] } | string;
  }
  
  const costCenterWhere: CostCenterWhereClause = {
    isActive: true,
    programId: { in: programIds },
  };
  
  // If project IDs are specified, filter by them
  if (projectIds && projectIds.length > 0) {
    if (projectIds.length === 1) {
      costCenterWhere.projectId = projectIds[0];
    } else {
      costCenterWhere.projectId = { in: projectIds };
    }
  }
  
  // Get all CostCenters matching the filters
  const costCenters = await prisma.costCenter.findMany({
    where: costCenterWhere,
    select: { id: true },
  });
  
  const costCenterIds = costCenters.map((cc) => cc.id);
  
  if (costCenterIds.length === 0) {
    return new Set();
  }
  
  // Get all Epics belonging to these CostCenters
  const epics = await prisma.epic.findMany({
    where: {
      isActive: true,
      costCenterId: { in: costCenterIds },
    },
    select: {
      pspElements: true,
    },
  });
  
  // Collect all PSP elements from the epics
  const pspElements = new Set<string>();
  for (const epic of epics) {
    if (epic.pspElements && Array.isArray(epic.pspElements)) {
      for (const psp of epic.pspElements) {
        if (psp) {
          pspElements.add(psp);
        }
      }
    }
  }
  
  return pspElements;
}

// ═════════════════════════════════════════════════════════════════════════════
// Build a map of PSP element to Epic/CostCenter/Project info for enriching rows
// ═════════════════════════════════════════════════════════════════════════════

interface PspElementInfo {
  epicName: string | null;
  costCenterName: string | null;
  projectId: string | null;
  projectName: string | null;
  projectType: string | null;
}

async function buildPspElementInfoMap(
  programIds: string[],
  projectIds?: string[]
): Promise<Map<string, PspElementInfo>> {
  // Build the where clause for CostCenters
  interface CostCenterWhereClause {
    isActive: boolean;
    programId: { in: string[] };
    projectId?: { in: string[] } | string;
  }
  
  const costCenterWhere: CostCenterWhereClause = {
    isActive: true,
    programId: { in: programIds },
  };
  
  if (projectIds && projectIds.length > 0) {
    if (projectIds.length === 1) {
      costCenterWhere.projectId = projectIds[0];
    } else {
      costCenterWhere.projectId = { in: projectIds };
    }
  }
  
  // Get all CostCenters with their related data
  const costCenters = await prisma.costCenter.findMany({
    where: costCenterWhere,
    select: {
      id: true,
      name: true,
      projectId: true,
      project: {
        select: {
          id: true,
          name: true,
          projectType: true,
        },
      },
    },
  });
  
  const costCenterIds = costCenters.map((cc) => cc.id);
  
  if (costCenterIds.length === 0) {
    return new Map();
  }
  
  // Create a CostCenter lookup map
  const costCenterMap = new Map(costCenters.map((cc) => [cc.id, cc]));
  
  // Get all Epics belonging to these CostCenters
  const epics = await prisma.epic.findMany({
    where: {
      isActive: true,
      costCenterId: { in: costCenterIds },
    },
    select: {
      name: true,
      pspElements: true,
      costCenterId: true,
    },
  });
  
  // Build the PSP element info map
  const pspInfoMap = new Map<string, PspElementInfo>();
  
  for (const epic of epics) {
    if (epic.pspElements && Array.isArray(epic.pspElements)) {
      const costCenter = costCenterMap.get(epic.costCenterId);
      
      for (const psp of epic.pspElements) {
        if (psp) {
          pspInfoMap.set(psp, {
            epicName: epic.name,
            costCenterName: costCenter?.name ?? null,
            projectId: costCenter?.projectId ?? null,
            projectName: costCenter?.project?.name ?? null,
            projectType: costCenter?.project?.projectType ?? null,
          });
        }
      }
    }
  }
  
  return pspInfoMap;
}

// ═════════════════════════════════════════════════════════════════════════════
// Personal rows from ActualHours AND ResourcePlan (Personalplanung)
// IMPORTANT: Filtering now works via PSP-Element chain, not directly via programId/projectId
// For Forecast:
// - If Ist-Daten exist for a day, use Ist values (Plan fields empty)
// - If only Plan-Daten exist for a day, use Plan values (Ist fields empty)
// Plan-Daten are generated from ResourcePlan entries for each working day in Sprint timeframes
// ═════════════════════════════════════════════════════════════════════════════

// Helper function to check if a date is a weekend (Saturday or Sunday)
function isWeekend(date: Date): boolean {
  const day = date.getDay();
  return day === 0 || day === 6; // 0 = Sunday, 6 = Saturday
}

// Helper: shape of the sprint records used by findSprintForDate
interface SprintLookupRecord {
  startDate: Date | null;
  endDate: Date | null;
  name: string | null;
  programIncrement: { name: string | null } | null;
}

// Helper to extract { piNumber, sprintValue } from a sprint record
function extractPiAndSprintFromSprint(sprint: SprintLookupRecord): {
  piNumber: number | string | null;
  sprintValue: number | string | null;
} {
  let piNumber: number | string | null = null;
  let sprintValue: number | string | null = null;

  // Extract PI number from PI name (e.g., "PI 24.3" -> 243 or similar).
  // If the PI name contains no parseable number (e.g. a fully custom name
  // like "PI Alpha"), fall back to the raw PI name so that the data dump
  // always carries the actual PI value instead of an empty cell.
  if (sprint.programIncrement?.name) {
    const piName = sprint.programIncrement.name;
    const piMatch = piName.match(/\d+\.?\d*/);
    if (piMatch) {
      const numStr = piMatch[0].replace(".", "");
      const parsed = parseInt(numStr, 10);
      if (!isNaN(parsed)) {
        piNumber = parsed;
      } else {
        piNumber = piName;
      }
    } else {
      // No numeric portion at all – use the custom PI name as-is.
      piNumber = piName;
    }
  }

  // Extract Sprint value - either numeric or custom name
  if (sprint.name) {
    // Pattern 1: "Sprint X.Y" or "Sprint X" format
    const sprintPrefixMatch = sprint.name.match(/^Sprint\s+(\d+\.?\d*)$/i);
    if (sprintPrefixMatch) {
      const parsedNumber = parseFloat(sprintPrefixMatch[1]);
      if (!isNaN(parsedNumber)) {
        sprintValue = parsedNumber;
      } else {
        sprintValue = sprint.name;
      }
    }
    // Pattern 2: Pure number like "23.1" or "1"
    else if (/^\d+\.?\d*$/.test(sprint.name.trim())) {
      const parsedNumber = parseFloat(sprint.name.trim());
      if (!isNaN(parsedNumber)) {
        sprintValue = parsedNumber;
      } else {
        sprintValue = sprint.name;
      }
    }
    // Otherwise: Use the custom sprint name as-is (e.g., "Januar", "Q1 2024")
    else {
      sprintValue = sprint.name;
    }
  }

  return { piNumber, sprintValue };
}

// Find the sprint that contains a given date by direct range comparison
function findSprintByExactDate(
  sprints: SprintLookupRecord[],
  date: Date
): SprintLookupRecord | null {
  const dateTime = date.getTime();
  for (const sprint of sprints) {
    if (!sprint.startDate || !sprint.endDate) continue;
    const sprintStart = new Date(sprint.startDate);
    sprintStart.setHours(0, 0, 0, 0);
    const sprintEnd = new Date(sprint.endDate);
    sprintEnd.setHours(23, 59, 59, 999);
    if (
      dateTime >= sprintStart.getTime() &&
      dateTime <= sprintEnd.getTime()
    ) {
      return sprint;
    }
  }
  return null;
}

// Resolve PI/Sprint for a given date with weekend-aware fallbacks.
// 1. Try the date directly.
// 2. If the date is a weekend (Sat/Sun) and no sprint matches, snap to the
//    surrounding workdays so that weekend bookings inherit the PI/Sprint of
//    the bracketing week. We prefer the preceding Friday (typical convention
//    that weekend overtime belongs to the just-finished work week), and if
//    that still does not match, fall back to the following Monday.
function resolvePiAndSprintForDate(
  sprints: SprintLookupRecord[],
  date: Date
): { piNumber: number | string | null; sprintValue: number | string | null } {
  // Direct match first
  let match = findSprintByExactDate(sprints, date);
  if (match) return extractPiAndSprintFromSprint(match);

  // Weekend fallback: try adjacent workdays
  if (isWeekend(date)) {
    const day = date.getDay(); // 0 = Sunday, 6 = Saturday

    // Step back to the most recent Friday (Sat -> -1 day, Sun -> -2 days)
    const prevFriday = new Date(date);
    prevFriday.setHours(0, 0, 0, 0);
    prevFriday.setDate(prevFriday.getDate() - (day === 6 ? 1 : 2));
    match = findSprintByExactDate(sprints, prevFriday);
    if (match) return extractPiAndSprintFromSprint(match);

    // Step forward to the next Monday (Sat -> +2 days, Sun -> +1 day)
    const nextMonday = new Date(date);
    nextMonday.setHours(0, 0, 0, 0);
    nextMonday.setDate(nextMonday.getDate() + (day === 6 ? 2 : 1));
    match = findSprintByExactDate(sprints, nextMonday);
    if (match) return extractPiAndSprintFromSprint(match);
  }

  return { piNumber: null, sprintValue: null };
}

// Helper function to generate all working days between two dates (inclusive)
function getWorkingDaysBetween(startDate: Date, endDate: Date): Date[] {
  const workingDays: Date[] = [];
  const current = new Date(startDate);
  current.setHours(0, 0, 0, 0);
  const end = new Date(endDate);
  end.setHours(23, 59, 59, 999);
  
  while (current <= end) {
    if (!isWeekend(current)) {
      workingDays.push(new Date(current));
    }
    current.setDate(current.getDate() + 1);
  }
  
  return workingDays;
}

// Helper: Look up a yearly rate value with fallback to the most recent
// previous year if no rate exists for the target year. Returns null if
// no value exists for any year up to and including the target year.
//
// Behaviour:
//   - If yearlyRates[targetYear] exists → return it.
//   - Otherwise, look for the highest year <= targetYear that has a value
//     and return that one.
//   - If no such year exists, return null (caller may treat null as 0).
function lookupYearlyRateWithFallback(
  yearlyRates: Record<string, number> | null | undefined,
  targetYear: number,
): number | null {
  if (!yearlyRates) return null;

  const direct = yearlyRates[targetYear.toString()];
  if (direct != null) return direct;

  // Collect all years that have a value and that are <= targetYear
  let bestYear = -Infinity;
  let bestValue: number | null = null;
  for (const key of Object.keys(yearlyRates)) {
    const y = Number(key);
    if (!Number.isFinite(y)) continue;
    const v = yearlyRates[key];
    if (v == null) continue;
    if (y <= targetYear && y > bestYear) {
      bestYear = y;
      bestValue = v;
    }
  }

  return bestValue;
}

// Resolve EL/FL strictly based on the "Anstellung" value
//   intern → Eigenleistung
//   extern → Fremdleistung
//   anything else (null/unknown) → null
function elFlFromAnstellung(
  anstellung: string | null,
): "Eigenleistung" | "Fremdleistung" | null {
  if (anstellung === "intern") return "Eigenleistung";
  if (anstellung === "extern") return "Fremdleistung";
  return null;
}

async function buildPersonalRowsFromActual(
  filters: DataDumpFilters,
  shortcut: string,
  isBaseline: boolean,
  projectIds?: string[]
): Promise<DataDumpRow[]> {
  const rows: DataDumpRow[] = [];

  // Get valid PSP elements for the program/project filter
  const programIds = filters.programIds ?? (filters.programId ? [filters.programId] : []);
  const validPspElements = await getValidPspElementsForFilters(programIds, projectIds);
  
  // Build PSP element info map for enriching rows with correct project info
  const pspInfoMap = await buildPspElementInfoMap(programIds, projectIds);

  // Build project filter for ResourcePlan queries
  type ProjectFilter = { projectId: string } | { projectId: { in: string[] } } | Record<string, never>;
  let rpProjectFilter: ProjectFilter = {};
  if (projectIds && projectIds.length > 0) {
    if (projectIds.length === 1) {
      rpProjectFilter = { projectId: projectIds[0] };
    } else {
      rpProjectFilter = { projectId: { in: projectIds } };
    }
  }

  // Load mitarbeiter data, tarife, team mappings, program data, sprint data, and cost centers in parallel
  const [mitarbeiterList, tarife, teamResourcePlans, programData, sprintsData, costCentersData, calendarEntries, approvedAbsences] = await Promise.all([
    prisma.mitarbeiter.findMany({
      where: { isActive: true },
      select: {
        id: true,
        personalNumber: true,
        firstName: true,
        lastName: true,
        anstellung: true,
        costCenters: true,
        email: true,
      },
    }),
    // NOTE: Do NOT filter by `isActive` here.
    // A KostenstellenTarif may be flagged inactive in Stammdaten purely for
    // administrative reasons (to keep the list tidy), but its Tarif still
    // needs to be applied to cost calculations (Ist, Plan, internes Vorhaben).
    // Filtering inactive Kostenstellen out would cause missing Kostensätze
    // and zero-cost rows in the Planung-Tab and its XLSX-Export.
    prisma.kostenstellenTarif.findMany({
      select: {
        costCenterId: true,
        name: true,
        yearlyRates: true,
      },
    }),
    // Load resource plans with team names for mapping mitarbeiter+project -> team
    prisma.resourcePlan.findMany({
      where: {
        isActive: true,
        mitarbeiterId: { not: null },
        projectId: { not: null },
      },
      select: {
        mitarbeiterId: true,
        projectId: true,
        team: {
          select: {
            name: true,
          },
        },
      },
    }),
    // Load program data for dailyHours and attendanceFactor
    filters.programId
      ? prisma.program.findUnique({
          where: { id: filters.programId },
          select: {
            dailyHours: true,
            attendanceFactor: true,
            // Stichtag of the program. Until and including this date Ist-Daten
            // are taken into account; from the day AFTER the Stichtag Plan-Daten
            // (ResourcePlan) are used. If null, the current date is used as
            // Stichtag (see logic further down).
            deadline: true,
          },
        })
      : null,
    // Load sprints for the program (needed for generating daily plan rows)
    filters.programId
      ? prisma.sprint.findMany({
          where: {
            isActive: true,
            programIncrement: {
              programId: filters.programId,
              isActive: true,
            },
          },
          include: {
            programIncrement: {
              select: {
                id: true,
                name: true,
              },
            },
          },
          orderBy: { startDate: "asc" },
        })
      : [],
    // Load cost centers for the program (for Kostenträger name lookup)
    filters.programId
      ? prisma.costCenter.findMany({
          where: {
            programId: filters.programId,
            isActive: true,
          },
          select: {
            id: true,
            name: true,
            programId: true,
            projectId: true,
          },
        })
      : [],
    // Load ALL standard calendar entries (Feiertage + Standardkalender-
    // Abwesenheiten). These block Plan rows for ALL employees on the
    // affected days. Only relevant for the Forecast (Plan) path.
    !isBaseline && filters.programId
      ? prisma.standardCalendarEntry.findMany({
          select: {
            startDate: true,
            endDate: true,
            entryType: true,
          },
        })
      : [],
    // Load APPROVED employee absences. These block Plan rows for the specific
    // employee on the affected days. The absence percentage is intentionally
    // ignored (any approved absence blocks the whole day). Only relevant for
    // the Forecast (Plan) path.
    !isBaseline && filters.programId
      ? prisma.absence.findMany({
          where: { status: "Genehmigt" },
          select: {
            userId: true,
            startDate: true,
            endDate: true,
            status: true,
          },
        })
      : [],
  ]);

  // Build mitarbeiter map (by personalNumber AND by id)
  const mitarbeiterMap = new Map<
    string,
    {
      id: string;
      firstName: string;
      lastName: string;
      personalNumber: string;
      anstellung: string | null;
      costCenters: Record<string, string> | null;
    }
  >();
  const mitarbeiterById = new Map<
    string,
    {
      id: string;
      firstName: string;
      lastName: string;
      personalNumber: string;
      anstellung: string | null;
      costCenters: Record<string, string> | null;
    }
  >();
  for (const m of mitarbeiterList) {
    const mitData = {
      id: m.id,
      firstName: m.firstName,
      lastName: m.lastName,
      personalNumber: m.personalNumber,
      anstellung: m.anstellung,
      costCenters: m.costCenters as Record<string, string> | null,
    };
    mitarbeiterMap.set(m.personalNumber, mitData);
    mitarbeiterById.set(m.id, mitData);
  }

  const tarifByNumber = new Map(tarife.map((t) => [t.costCenterId, t]));

  // Build a map of mitarbeiterId+projectId -> set of distinct team names.
  // A single mitarbeiter can have multiple active ResourcePlans within the
  // same project pointing to DIFFERENT teams (no unique constraint exists),
  // so we collect every distinct team name here and resolve ambiguity at
  // read time (see getTeamForMitarbeiterProject below).
  const teamsByMitarbeiterProject = new Map<string, Set<string>>();
  for (const rp of teamResourcePlans) {
    if (rp.mitarbeiterId && rp.projectId && rp.team?.name) {
      const key = `${rp.mitarbeiterId}-${rp.projectId}`;
      let teamSet = teamsByMitarbeiterProject.get(key);
      if (!teamSet) {
        teamSet = new Set<string>();
        teamsByMitarbeiterProject.set(key, teamSet);
      }
      teamSet.add(rp.team.name);
    }
  }

  // Resolve the team name for a mitarbeiter+project combination.
  // - 0 teams  -> null (no Personalplanung entry)
  // - 1 team   -> the team name
  // - >1 teams -> "mehrere" (employee planned in the same project across
  //               multiple different teams; we cannot pick a single one)
  const getTeamForMitarbeiterProject = (
    mitarbeiterId: string,
    projectId: string
  ): string | null => {
    const teamSet = teamsByMitarbeiterProject.get(`${mitarbeiterId}-${projectId}`);
    if (!teamSet || teamSet.size === 0) return null;
    if (teamSet.size === 1) {
      return teamSet.values().next().value ?? null;
    }
    return "mehrere";
  };

  // Calculate daily hours from program settings
  // Default value 8.3 matches DAILY_HOURS_CONSTANT in Personalplanung
  const programDailyHours = programData?.dailyHours
    ? Number(programData.dailyHours)
    : 8.3;
  const attendanceFactor = programData?.attendanceFactor
    ? Number(programData.attendanceFactor)
    : 1;
  
  // Effective daily hours (used for plan calculations)
  // This is the "Stunden pro Tag" value shown in the Personalplanung tooltip.
  // It includes the Anwesenheitsfaktor and is still used for the GENERIC
  // Plan rows (Step 4, no assigned Mitarbeiter).
  const effectiveDailyHours = programDailyHours * attendanceFactor;

  // Full daily hours WITHOUT the Anwesenheitsfaktor.
  // For mitarbeiterbezogene Plan rows (Step 3) the export must always use the
  // FULL "Arbeitsstunden pro Tag" (100%) instead of applying the pauschalen
  // Abwesenheitsabzug. Absences are instead handled exactly via the day-level
  // lookup below (days with Feiertag / Standardkalender-Abwesenheit /
  // genehmigter Mitarbeiter-Abwesenheit produce NO Plan row at all).
  const fullDailyHours = programDailyHours;

  // ───────────────────────────────────────────────────────────────────────────
  // Absence day lookup (Forecast / Plan rows only)
  //
  // Build a per-day blocking lookup so that mitarbeiterbezogene Plan rows
  // (Step 3) are suppressed on days where the assigned employee is absent:
  //   - Feiertag from the standard calendar (applies to everyone)
  //   - Abwesenheit from the standard calendar (applies to everyone)
  //   - an APPROVED ("Genehmigt") absence of that specific employee
  //
  // Absence.userId is resolved to a Mitarbeiter id via the shared e-mail-based
  // resolution (the same logic used by /api/absences?resolve_mitarbeiter=true).
  // ───────────────────────────────────────────────────────────────────────────
  let absenceDayLookup: AbsenceDayLookup = {
    globalBlockedDays: new Set<string>(),
    employeeBlockedDays: new Map<string, Set<string>>(),
  };
  if (!isBaseline && approvedAbsences.length + calendarEntries.length > 0) {
    const userIdToMitarbeiterId = await resolveUserIdsToMitarbeiterIds(
      approvedAbsences.map((a) => a.userId)
    );
    const resolvedAbsences = approvedAbsences.map((a) => ({
      startDate: a.startDate,
      endDate: a.endDate,
      status: a.status,
      mitarbeiterId: userIdToMitarbeiterId.get(a.userId) ?? null,
    }));
    absenceDayLookup = buildAbsenceDayLookup(calendarEntries, resolvedAbsences);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Stichtag (cut-off date) of the program
  //   - Bis EINSCHLIESSLICH des Stichtags → Ist-Daten (ActualHours)
  //   - Ab dem Tag NACH dem Stichtag      → Plan-Daten (ResourcePlan)
  // Falls für das Programm kein Stichtag (Program.deadline) hinterlegt ist,
  // wird das aktuelle Datum verwendet.
  //
  // Wir vergleichen kalendertagsbasiert (lokal) über ein Y*10000+M*100+D
  // Ordinal, um Zeitzonen-Effekte zu vermeiden – ActualHour.bookingDate und
  // die generierten Plan-Working-Days werden über (jahr, monat, tag)
  // verarbeitet und sollen so deckungsgleich behandelt werden.
  //
  // Hinweis: Die Stichtag-Logik wird AUSSCHLIESSLICH für die Forecast-
  // Verarbeitung angewendet (isBaseline=false). Die Basisplanung-Variante
  // dieser Funktion wird an anderer Stelle (Budget-Tab) genutzt und darf
  // nicht in ihrer Semantik verändert werden.
  // ───────────────────────────────────────────────────────────────────────────
  const stichtagDate: Date = programData?.deadline
    ? new Date(programData.deadline)
    : new Date();
  const stichtagOrdinal =
    stichtagDate.getFullYear() * 10000 +
    (stichtagDate.getMonth() + 1) * 100 +
    stichtagDate.getDate();
  const toOrdinal = (year: number, month: number, day: number): number =>
    year * 10000 + month * 100 + day;

  // Build a sprint map by ID for quick lookup
  const sprintById = new Map(sprintsData.map(s => [s.id, s]));

  // Build a cost center map by projectId for Kostenträger name lookup
  // Key: projectId, Value: cost center name
  // For plan entries, we use the CostCenter.name that belongs to the program and project
  const costCenterByProjectId = new Map<string, string>();
  for (const cc of costCentersData) {
    if (cc.projectId && cc.name) {
      // If multiple cost centers exist for a project, use the first one found
      if (!costCenterByProjectId.has(cc.projectId)) {
        costCenterByProjectId.set(cc.projectId, cc.name);
      }
    }
  }

  // Helper function to find Sprint and PI for a given date.
  // Uses the shared resolver which handles weekend dates by also looking at
  // the bracketing workdays so that Saturday/Sunday bookings still get the
  // PI/Sprint of the surrounding sprint.
  const findSprintForDate = (
    date: Date
  ): { piNumber: number | string | null; sprintValue: number | string | null } => {
    return resolvePiAndSprintForDate(sprintsData, date);
  };

  // Fetch actual hours with cursor-based batching
  const dateFilter = buildDateFilter(filters);

  // Build the where clause for actual hours
  const personnelNumberFilter = filters.mitarbeiter
    ? { personnelNumber: filters.mitarbeiter }
    : { personnelNumber: { not: null } };

  const whereClause = {
    ...personnelNumberFilter,
    isActive: true,
    pspElement: { not: null },
    ...(dateFilter ? { bookingDate: dateFilter } : {}),
  };

  // ─────────────────────────────────────────────────────────────────────────────
  // Step 1: Load Ist-Daten (ActualHours) - only if we have valid PSP elements
  // ─────────────────────────────────────────────────────────────────────────────
  
  // Track which mitarbeiter+date combinations have Ist-Daten
  // Key format: "personalNumber-YYYY-MM-DD-projectId"
  const istDataKeys = new Set<string>();
  
  // Group actual hours by employee and DAY
  const groupedHours = new Map<
    string,
    {
      employeeName: string;
      personnelNumber: string;
      projectId: string | null;
      projectName: string | null;
      projectType: string | null;
      serviceType: string | null;
      senderCostCenter: string | null;
      epicName: string | null;
      pspElement: string | null;
      roleName: string | null;
      year: number;
      month: number;
      day: number;
      totalHours: number;
      status: string | null;
    }
  >();

  // Only fetch actual hours if we have valid PSP elements
  if (validPspElements.size > 0) {
    let cursor: string | undefined;
    let hasMore = true;

    while (hasMore) {
      const batch = await prisma.actualHour.findMany({
        where: whereClause,
        include: {
          project: { select: { name: true, projectType: true } },
        },
        take: DB_BATCH_SIZE,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
        orderBy: { id: "asc" },
      });

      if (batch.length < DB_BATCH_SIZE) {
        hasMore = false;
      }

      if (batch.length > 0) {
        cursor = batch[batch.length - 1].id;
      }

      for (const ah of batch) {
        if (!ah.bookingDate || !ah.personnelNumber || !ah.pspElement) continue;
        
        // Filter by valid PSP elements
        if (!validPspElements.has(ah.pspElement)) {
          continue;
        }
        
        const d = new Date(ah.bookingDate);
        const year = d.getFullYear();
        const month = d.getMonth() + 1;
        const day = d.getDate();

        // Stichtag rule (only for Forecast):
        // Ist-Daten gelten nur bis EINSCHLIESSLICH des Stichtags. Alles
        // danach wird verworfen – ab Stichtag+1 kommen Plan-Daten aus dem
        // ResourcePlan (siehe Step 3/4).
        if (!isBaseline && toOrdinal(year, month, day) > stichtagOrdinal) {
          continue;
        }
        
        // Get project info from PSP element mapping
        const pspInfo = pspInfoMap.get(ah.pspElement);
        
        // Key for grouping (includes day for daily granularity).
        // WICHTIG: Der Schlüssel enthält das pspElement, damit Buchungen mit
        // unterschiedlichen PSP-Nummern (und damit i.d.R. unterschiedlichen
        // Epics) NICHT zusammengefasst werden – auch dann nicht, wenn sie
        // zufällig auf dasselbe Projekt und denselben serviceType gemappt
        // werden. Ohne pspElement gingen sonst PSP/Epic-Angaben verloren und
        // die Stunden würden fälschlich summiert (siehe Ist-Daten-Seite, die
        // pro PSP-Nummer eine eigene Zeile zeigt).
        const key = `${ah.personnelNumber}-${year}-${month}-${day}-${pspInfo?.projectId ?? ah.projectId ?? "null"}-${ah.serviceType ?? "null"}-${ah.pspElement ?? "null"}`;
        
        // Track that we have Ist-Daten for this mitarbeiter+date+project
        // We track by date string to simplify matching with plan data
        const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const istKey = `${ah.personnelNumber}-${dateStr}-${pspInfo?.projectId ?? ah.projectId ?? "null"}`;
        istDataKeys.add(istKey);

        const existing = groupedHours.get(key);
        if (existing) {
          existing.totalHours += ah.hours ? Number(ah.hours) : 0;
        } else {
          groupedHours.set(key, {
            employeeName: ah.employeeName || "",
            personnelNumber: ah.personnelNumber,
            projectId: pspInfo?.projectId ?? ah.projectId ?? null,
            projectName: pspInfo?.projectName ?? ah.project?.name ?? null,
            projectType: pspInfo?.projectType ?? ah.project?.projectType ?? null,
            serviceType: ah.serviceType ?? null,
            senderCostCenter: ah.senderCostCenter ?? null,
            epicName: pspInfo?.epicName ?? ah.epicName ?? null,
            pspElement: ah.pspElement ?? null,
            roleName: ah.roleName ?? null,
            year,
            month,
            day,
            totalHours: ah.hours ? Number(ah.hours) : 0,
            status: ah.status ?? null,
          });
        }
      }
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Step 2: Build rows from Ist-Daten
  // ─────────────────────────────────────────────────────────────────────────────
  
  for (const [, data] of groupedHours) {
    const mit = mitarbeiterMap.get(data.personnelNumber);
    const tarif = data.senderCostCenter
      ? tarifByNumber.get(data.senderCostCenter)
      : null;

    const anstellung = mit?.anstellung ?? null;
    const elFl = elFlFromAnstellung(anstellung);

    // Determine Kostensatz with year-fallback (most recent previous year)
    // depending on the project type:
    //   - Kundenvorhaben (customer): Verrechnungspreis from the matching
    //     CostRate.standardCostProfile for the Einsatzprofil. We don't have
    //     a direct StandardCostProfile lookup here (Ist-Daten path), so we
    //     fall back to the Kostenstelle tarif of the senderCostCenter (with
    //     year-fallback) which is what was already implemented for the exact
    //     year case.
    //   - internes Vorhaben (internal): Kostenstellen-Tarif of the
    //     senderCostCenter (with year-fallback).
    // If nothing is found: 0.
    const ksYearlyRatesIst = tarif?.yearlyRates as Record<string, number> | null;
    let kostensatz: number | null = lookupYearlyRateWithFallback(
      ksYearlyRatesIst,
      data.year,
    );
    if (kostensatz === null) {
      kostensatz = 0;
    }
    
    // For Ist-Daten: Ist values are filled, Plan values are empty
    const stundenIst = isBaseline ? null : data.totalHours;
    const stundenPlan = isBaseline ? data.totalHours : null;
    
    const kostenIst = (!isBaseline && kostensatz != null) ? data.totalHours * kostensatz : null;
    const kostenPlan = (isBaseline && kostensatz != null) ? data.totalHours * kostensatz : null;
    
    // Total: prefer Ist values if available
    const stundenTotal = stundenIst ?? stundenPlan;
    const kostenTotal = kostenIst ?? kostenPlan;

    const name = mit
      ? `${mit.lastName} ${mit.firstName}`
      : data.employeeName;

    const planungsversion = isBaseline ? "Basisplanung" : "Forecast";

    // Determine team name
    let teamName: string | null = null;
    if (mit?.id && data.projectId) {
      teamName = getTeamForMitarbeiterProject(mit.id, data.projectId);
    }
    
    const pspInfo = data.pspElement ? pspInfoMap.get(data.pspElement) : null;

    // Find PI and Sprint based on the booking date
    const bookingDate = new Date(data.year, data.month - 1, data.day);
    const { piNumber, sprintValue } = findSprintForDate(bookingDate);

    rows.push({
      name,
      personalnummer: numOrNull(data.personnelNumber),
      anstellung,
      personaltyp: "Name",
      kostentyp: "Personal",
      kostenart: null,
      lieferant: null,
      kostentraeger: isBaseline ? null : (pspInfo?.costCenterName ?? tarif?.name ?? null),
      epic: isBaseline ? null : data.epicName,
      psp: isBaseline ? null : data.pspElement,
      jahr: data.year,
      monat: data.month,
      tag: data.day,
      planungsversion,
      programm: shortcut,
      pi: piNumber,
      sprint: sprintValue,
      el_fl: elFl,
      projekt: data.projectName,
      projekttyp: mapPT(data.projectType),
      team: teamName,
      rolle: data.roleName ?? data.serviceType,
      einsatzprofil: data.serviceType,
      kostenstelle: data.senderCostCenter,
      kostenstellenName: tarif?.name ?? null,
      sachmittelstatus: null,
      investitionskosten: null,
      kostensatz,
      stundenIst,
      stundenPlan,
      stundenTotal,
      kostenIst,
      kostenPlan,
      kostenTotal,
    });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Step 3: Load Plan-Daten (ResourcePlan) for Forecast only
  // Generate entries for each WORKING DAY within each Sprint's timeframe
  // Only include days that don't have Ist-Daten
  // ─────────────────────────────────────────────────────────────────────────────
  
  if (!isBaseline && filters.programId) {
    // Build mitarbeiter filter for ResourcePlan
    interface MitarbeiterFilter {
      mitarbeiterId: string | { not: null };
    }
    let rpMitarbeiterFilter: MitarbeiterFilter = { mitarbeiterId: { not: null } };
    
    if (filters.mitarbeiter) {
      // Find mitarbeiter ID by personal number
      const mitarbeiter = mitarbeiterList.find(
        (m) => m.personalNumber === filters.mitarbeiter
      );
      if (mitarbeiter) {
        rpMitarbeiterFilter = { mitarbeiterId: mitarbeiter.id };
      } else {
        // If mitarbeiter not found, skip ResourcePlan loading
        return rows;
      }
    }

    // Parse date filters for filtering generated days
    const filterDateFrom = filters.dateFrom ? new Date(filters.dateFrom) : null;
    const filterDateTo = filters.dateTo ? new Date(filters.dateTo) : null;
    if (filterDateFrom) filterDateFrom.setHours(0, 0, 0, 0);
    if (filterDateTo) filterDateTo.setHours(23, 59, 59, 999);

    // Fetch ResourcePlan entries that have Sprint assignments (planningLevel = 'detailed')
    // These contain the utilization percentage per Sprint per Mitarbeiter
    let rpCursor: string | undefined;
    let rpHasMore = true;

    while (rpHasMore) {
      const rpBatch = await prisma.resourcePlan.findMany({
        where: {
          programId: filters.programId,
          ...rpProjectFilter,
          ...rpMitarbeiterFilter,
          isActive: true,
          baselineId: null, // Forecast only
          sprintId: { not: null }, // Only Sprint-level plans (detailed planning)
          planningLevel: "detailed",
        },
        include: {
          project: { select: { id: true, name: true, projectType: true } },
          team: { select: { name: true } },
          role: { select: { name: true } },
          mitarbeiter: {
            select: {
              id: true,
              personalNumber: true,
              firstName: true,
              lastName: true,
              anstellung: true,
              costCenters: true,
            },
          },
          costRate: {
            select: {
              name: true, // CostRate.name = Rolle in Personalplanung
              standardCostProfile: {
                select: {
                  name: true, // StandardCostProfile.name = Einsatzprofil
                  yearlyRates: true,
                },
              },
            },
          },
        },
        take: DB_BATCH_SIZE,
        ...(rpCursor ? { skip: 1, cursor: { id: rpCursor } } : {}),
        orderBy: { id: "asc" },
      });

      if (rpBatch.length < DB_BATCH_SIZE) {
        rpHasMore = false;
      }

      if (rpBatch.length > 0) {
        rpCursor = rpBatch[rpBatch.length - 1].id;
      }

      for (const rp of rpBatch) {
        if (!rp.sprintId || !rp.mitarbeiterId || !rp.mitarbeiter) continue;
        
        // Skip if utilization is 0 or not set
        const utilization = rp.utilizationPercentage ?? 0;
        if (utilization <= 0) continue;

        // Get sprint info
        const sprint = sprintById.get(rp.sprintId);
        if (!sprint || !sprint.startDate || !sprint.endDate) continue;

        const personalNumber = rp.mitarbeiter.personalNumber;
        const projectId = rp.projectId;
        
        // Planned hours per day = FULL "Arbeitsstunden pro Tag" × Auslastung.
        // For mitarbeiterbezogene Plan rows we deliberately use fullDailyHours
        // (WITHOUT the Anwesenheitsfaktor): days with an absence are removed
        // entirely via the absenceDayLookup below, so the remaining days must
        // carry 100% of the planned project hours.
        const plannedHoursPerDay = fullDailyHours * (utilization / 100);

        // Resolve the assigned employee's Mitarbeiter id for absence lookups.
        const mitarbeiterIdForAbsence = rp.mitarbeiterId ?? null;

        // Get all working days within the sprint timeframe
        const sprintWorkingDays = getWorkingDaysBetween(
          new Date(sprint.startDate),
          new Date(sprint.endDate)
        );

        const anstellung = rp.mitarbeiter.anstellung ?? null;
        const elFl = elFlFromAnstellung(anstellung);

        const name = `${rp.mitarbeiter.lastName} ${rp.mitarbeiter.firstName}`;

        // Determine team name
        let teamName: string | null = rp.team?.name ?? null;
        if (!teamName && rp.mitarbeiterId && projectId) {
          // Plan rows keep their own team where available; for the fallback we
          // only adopt an UNAMBIGUOUS team (exactly one). "mehrere" is reserved
          // for Ist rows only, so an ambiguous mapping stays null here.
          const teamSet = teamsByMitarbeiterProject.get(`${rp.mitarbeiterId}-${projectId}`);
          if (teamSet && teamSet.size === 1) {
            teamName = teamSet.values().next().value ?? null;
          }
        }

        // Get cost center from ResourcePlan or mitarbeiter
        const costCenterNumber = rp.costCenter ?? null;
        const tarif = costCenterNumber ? tarifByNumber.get(costCenterNumber) : null;

        // Extract PI and Sprint identifiers from this ResourcePlan's sprint.
        // Plan-Daten rows are only generated for working days (weekends are
        // excluded by getWorkingDaysBetween), so no weekend fallback is needed
        // here - we already know the matching sprint directly from the
        // ResourcePlan.
        const { piNumber, sprintValue } = extractPiAndSprintFromSprint(sprint);

        // Generate a row for each working day in the Sprint
        for (const workingDay of sprintWorkingDays) {
          const year = workingDay.getFullYear();
          const month = workingDay.getMonth() + 1;
          const day = workingDay.getDate();
          const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

          // Apply date filter
          if (filterDateFrom && workingDay < filterDateFrom) continue;
          if (filterDateTo && workingDay > filterDateTo) continue;

          // Stichtag rule:
          // Plan-Daten gelten erst AB DEM TAG NACH dem Stichtag. Tage bis
          // einschliesslich Stichtag sind ausschliesslich durch Ist-Daten
          // abgedeckt (siehe Step 1/2).
          if (toOrdinal(year, month, day) <= stichtagOrdinal) continue;

          // Absence rule (Plan rows only):
          // No Plan row is generated for the assigned employee on days marked
          // as Feiertag, Standardkalender-Abwesenheit oder genehmigte
          // Mitarbeiter-Abwesenheit. The absence percentage is ignored — any
          // approved absence blocks the whole day.
          if (
            isPlanDayBlocked(
              absenceDayLookup,
              mitarbeiterIdForAbsence,
              year,
              month,
              day
            )
          ) {
            continue;
          }
          const istKey = `${personalNumber}-${dateStr}-${projectId ?? "null"}`;
          const hasIstData = istDataKeys.has(istKey);

          // If we have Ist-Daten, Plan fields should be empty
          // The Ist-row is already created in Step 2
          // Here we only create Plan-rows for days WITHOUT Ist-Daten.
          // Mit der Stichtag-Regel oben sollte dieser Fall normalerweise
          // nicht mehr auftreten (Ist ≤ Stichtag < Plan), wir behalten den
          // Schutz aber als zweite Sicherung bei.
          if (hasIstData) {
            continue;
          }

          // Get cost rate for calculating costs (based on year)
          // For "internes Vorhaben" (internal) projects: use KostenstellenTarif from Mitarbeiter's Kostenstelle for the specific year
          // For "Kundenvorhaben" (customer) projects: use StandardCostProfile from CostRate (current behavior)
          const isInternalProject = rp.project?.projectType === "internal";
          
          let kostensatz: number | null = null;
          let effectiveCostCenterNumber: string | null = costCenterNumber;
          let effectiveCostCenterName: string | null = tarif?.name ?? null;
          
          if (isInternalProject) {
            // For internal projects: Get Kostenstelle from Mitarbeiter for this year and use its KostenstellenTarif
            const mitarbeiterCostCenters = rp.mitarbeiter.costCenters as Record<string, string> | null;
            
            // Get the Kostenstelle for this specific year from Mitarbeiter's costCenters mapping
            const yearStr = year.toString();
            const mitarbeiterCostCenterId = mitarbeiterCostCenters?.[yearStr] ?? null;
            
            if (mitarbeiterCostCenterId) {
              // Look up the KostenstellenTarif for this Kostenstelle
              const mitarbeiterTarif = tarifByNumber.get(mitarbeiterCostCenterId);
              if (mitarbeiterTarif) {
                const mitarbeiterYearlyRates = mitarbeiterTarif.yearlyRates as Record<string, number> | null;
                // Use exact year if available, otherwise fall back to most
                // recent previous year for this Kostenstelle.
                kostensatz = lookupYearlyRateWithFallback(mitarbeiterYearlyRates, year);
                effectiveCostCenterNumber = mitarbeiterCostCenterId;
                effectiveCostCenterName = mitarbeiterTarif.name ?? null;
              }
            }
            
            // Fallback to ResourcePlan's costCenter tarif if Mitarbeiter has no specific Kostenstelle
            if (kostensatz === null && tarif) {
              const ksYearlyRates = tarif.yearlyRates as Record<string, number> | null;
              kostensatz = lookupYearlyRateWithFallback(ksYearlyRates, year);
            }

            // If still null, treat as 0 for internal projects per requirement.
            if (kostensatz === null) {
              kostensatz = 0;
            }
          } else {
            // For customer projects: use StandardCostProfile (Verrechnungspreis)
            // from CostRate for the year, with fallback to the most recent
            // previous year. If still nothing, fall back to the Kostenstelle
            // tarif (same year-fallback). If still nothing, 0.
            const yearlyRates = rp.costRate?.standardCostProfile?.yearlyRates as Record<string, number> | null;
            kostensatz = lookupYearlyRateWithFallback(yearlyRates, year);

            if (kostensatz === null) {
              const ksYearlyRates = tarif?.yearlyRates as Record<string, number> | null;
              kostensatz = lookupYearlyRateWithFallback(ksYearlyRates, year);
            }

            if (kostensatz === null) {
              kostensatz = 0;
            }
          }

          // Calculate plan costs for this day
          let kostenPlan: number | null = null;
          if (kostensatz != null) {
            kostenPlan = plannedHoursPerDay * kostensatz;
          }

          // Get Kostenträger name from CostCenter based on project
          // For plan entries, use the CostCenter.name that belongs to the program and project
          const kostentraegerName = projectId 
            ? costCenterByProjectId.get(projectId) ?? effectiveCostCenterName ?? null
            : effectiveCostCenterName ?? null;

          // Get Rolle and Einsatzprofil from ResourcePlan for Plan entries
          // Rolle = CostRate.name (the role name in Personalplanung)
          // Einsatzprofil = CostRate.standardCostProfile.name (the linked StandardCostProfile)
          const rolleFromPlan = rp.costRate?.name ?? null;
          const einsatzprofilFromPlan = rp.costRate?.standardCostProfile?.name ?? null;

          // Plan-only entries (Stunden (Plan) + Kosten (Plan) befüllt) dürfen
          // KEINEN Kostenträger haben – dieser ist nur bei Ist-Buchungen
          // (über das gebuchte Epic) bzw. bei Sachmittel-Einträgen relevant.
          // kostentraegerName wird daher hier bewusst nicht verwendet.
          void kostentraegerName;

          rows.push({
            name,
            personalnummer: numOrNull(personalNumber),
            anstellung,
            personaltyp: "Name",
            kostentyp: "Personal",
            kostenart: null,
            lieferant: null,
            kostentraeger: null,
            epic: null,
            psp: null,
            jahr: year,
            monat: month,
            tag: day,
            planungsversion: "Forecast",
            programm: shortcut,
            pi: piNumber,
            sprint: sprintValue,
            el_fl: elFl,
            projekt: rp.project?.name ?? null,
            projekttyp: mapPT(rp.project?.projectType),
            team: teamName,
            rolle: rolleFromPlan,
            einsatzprofil: einsatzprofilFromPlan,
            kostenstelle: effectiveCostCenterNumber,
            kostenstellenName: effectiveCostCenterName,
            sachmittelstatus: null,
            investitionskosten: null,
            kostensatz,
            stundenIst: null, // Plan-only entry: no Ist values
            stundenPlan: plannedHoursPerDay,
            stundenTotal: plannedHoursPerDay,
            kostenIst: null, // Plan-only entry: no Ist values
            kostenPlan,
            kostenTotal: kostenPlan,
          });
        }
      }
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Step 4: Load Plan-Daten (ResourcePlan) for GENERIC entries (no Mitarbeiter)
  // These come from the Personalplanung where only a role has been planned but
  // no concrete Mitarbeiter has been assigned. We still want to surface these
  // entries in the data dump – using the role name as "name" and "-" as
  // personnel number. Forecast only (Baseline does not produce ResourcePlan
  // based plan rows in the current data-dump logic).
  // ─────────────────────────────────────────────────────────────────────────────

  if (!isBaseline && filters.programId && !filters.mitarbeiter) {
    // Parse date filters for filtering generated days
    const filterDateFrom = filters.dateFrom ? new Date(filters.dateFrom) : null;
    const filterDateTo = filters.dateTo ? new Date(filters.dateTo) : null;
    if (filterDateFrom) filterDateFrom.setHours(0, 0, 0, 0);
    if (filterDateTo) filterDateTo.setHours(23, 59, 59, 999);

    let rpGenericCursor: string | undefined;
    let rpGenericHasMore = true;

    while (rpGenericHasMore) {
      const rpBatch = await prisma.resourcePlan.findMany({
        where: {
          programId: filters.programId,
          ...rpProjectFilter,
          mitarbeiterId: null, // GENERIC: only entries without Mitarbeiter
          isActive: true,
          baselineId: null, // Forecast only
          sprintId: { not: null },
          planningLevel: "detailed",
        },
        include: {
          project: { select: { id: true, name: true, projectType: true } },
          team: { select: { name: true } },
          role: { select: { name: true } },
          costRate: {
            select: {
              name: true, // CostRate.name = Rolle in Personalplanung
              standardCostProfile: {
                select: {
                  name: true, // StandardCostProfile.name = Einsatzprofil
                  yearlyRates: true,
                },
              },
            },
          },
        },
        take: DB_BATCH_SIZE,
        ...(rpGenericCursor ? { skip: 1, cursor: { id: rpGenericCursor } } : {}),
        orderBy: { id: "asc" },
      });

      if (rpBatch.length < DB_BATCH_SIZE) {
        rpGenericHasMore = false;
      }

      if (rpBatch.length > 0) {
        rpGenericCursor = rpBatch[rpBatch.length - 1].id;
      }

      for (const rp of rpBatch) {
        if (!rp.sprintId) continue;

        // Skip if utilization is 0 or not set
        const utilization = rp.utilizationPercentage ?? 0;
        if (utilization <= 0) continue;

        // Get sprint info
        const sprint = sprintById.get(rp.sprintId);
        if (!sprint || !sprint.startDate || !sprint.endDate) continue;

        const projectId = rp.projectId;

        // Planned hours per day
        const plannedHoursPerDay = effectiveDailyHours * (utilization / 100);

        // Get all working days within the sprint timeframe
        const sprintWorkingDays = getWorkingDaysBetween(
          new Date(sprint.startDate),
          new Date(sprint.endDate)
        );

        // For generic entries the name comes from the role/cost rate
        // (Rolle aus der Personalplanung). Cost rate name is preferred since
        // that is what is shown as "Rolle" in the Personalplanung UI.
        // Fall back to Role.name if for some reason there is no cost rate.
        const roleName =
          rp.costRate?.name ?? rp.role?.name ?? "(unbenannte Rolle)";

        // Anstellung kommt aus der Personalplanung (ResourcePlan.fteType:
        // 'intern' / 'extern'). Bei generischen Einträgen gibt es keinen
        // Mitarbeiter, daher ist fteType die einzige Quelle.
        const anstellung: string | null = rp.fteType ?? null;

        // EL/FL ergibt sich direkt aus der Anstellung:
        //   - intern → Eigenleistung
        //   - extern → Fremdleistung
        //   - sonst  → null
        const elFl = elFlFromAnstellung(anstellung);

        // Cost center from ResourcePlan
        const costCenterNumber = rp.costCenter ?? null;
        const tarif = costCenterNumber
          ? tarifByNumber.get(costCenterNumber)
          : null;

        const { piNumber, sprintValue } = extractPiAndSprintFromSprint(sprint);

        for (const workingDay of sprintWorkingDays) {
          const year = workingDay.getFullYear();
          const month = workingDay.getMonth() + 1;
          const day = workingDay.getDate();

          // Apply date filter
          if (filterDateFrom && workingDay < filterDateFrom) continue;
          if (filterDateTo && workingDay > filterDateTo) continue;

          // Stichtag rule (auch für generische ResourcePlan-Einträge):
          // Plan-Daten erst ab Stichtag+1.
          if (toOrdinal(year, month, day) <= stichtagOrdinal) continue;

          // Absence rule (auch für generische ResourcePlan-Einträge):
          // Tage, die im Standardkalender als Feiertag oder Abwesenheit
          // markiert sind, erzeugen KEINE Plan-Zeile. Mitarbeiter-bezogene
          // Abwesenheiten greifen hier nicht (kein konkreter Mitarbeiter
          // zugeordnet), aber die globalen Einträge (Standardkalender)
          // werden korrekt geprüft, weil isPlanDayBlocked mit null als
          // mitarbeiterId nur globalBlockedDays auswertet.
          if (
            isPlanDayBlocked(
              absenceDayLookup,
              null,
              year,
              month,
              day
            )
          ) {
            continue;
          }

          // Get cost rate for the year
          // For internal projects: try Kostenstelle on ResourcePlan
          // For customer projects: use StandardCostProfile yearly rates
          const isInternalProject = rp.project?.projectType === "internal";
          let kostensatz: number | null = null;
          let effectiveCostCenterNumber: string | null = costCenterNumber;
          let effectiveCostCenterName: string | null = tarif?.name ?? null;

          if (isInternalProject) {
            // Internal project: use Kostenstellen-Tarif of the ResourcePlan's
            // Kostenstelle for the given year, with fallback to the most
            // recent previous year. If nothing found, 0.
            if (tarif) {
              const ksYearlyRates = tarif.yearlyRates as Record<
                string,
                number
              > | null;
              kostensatz = lookupYearlyRateWithFallback(ksYearlyRates, year);
            }

            if (kostensatz === null) {
              kostensatz = 0;
            }
          } else {
            // Customer project: use Verrechnungspreis (StandardCostProfile)
            // for the year, with fallback to the most recent previous year.
            // Fallback further to Kostenstelle tarif (same year-fallback).
            // If still nothing, 0.
            const yearlyRates = rp.costRate?.standardCostProfile
              ?.yearlyRates as Record<string, number> | null;
            kostensatz = lookupYearlyRateWithFallback(yearlyRates, year);

            if (kostensatz === null) {
              const ksYearlyRates = tarif?.yearlyRates as Record<
                string,
                number
              > | null;
              kostensatz = lookupYearlyRateWithFallback(ksYearlyRates, year);
            }

            if (kostensatz === null) {
              kostensatz = 0;
            }
          }

          let kostenPlan: number | null = null;
          if (kostensatz != null) {
            kostenPlan = plannedHoursPerDay * kostensatz;
          }

          const kostentraegerName = projectId
            ? costCenterByProjectId.get(projectId) ??
              effectiveCostCenterName ??
              null
            : effectiveCostCenterName ?? null;

          const rolleFromPlan = rp.costRate?.name ?? null;
          const einsatzprofilFromPlan =
            rp.costRate?.standardCostProfile?.name ?? null;

          // Plan-only entries (Stunden (Plan) + Kosten (Plan) befüllt) dürfen
          // KEINEN Kostenträger haben – dieser ist nur bei Ist-Buchungen
          // bzw. bei Sachmittel-Einträgen relevant.
          void kostentraegerName;

          rows.push({
            name: roleName,
            personalnummer: "-",
            anstellung,
            personaltyp: "Generisch",
            kostentyp: "Personal",
            kostenart: null,
            lieferant: null,
            kostentraeger: null,
            epic: null,
            psp: null,
            jahr: year,
            monat: month,
            tag: day,
            planungsversion: "Forecast",
            programm: shortcut,
            pi: piNumber,
            sprint: sprintValue,
            el_fl: elFl,
            projekt: rp.project?.name ?? null,
            projekttyp: mapPT(rp.project?.projectType),
            team: rp.team?.name ?? null,
            rolle: rolleFromPlan,
            einsatzprofil: einsatzprofilFromPlan,
            kostenstelle: effectiveCostCenterNumber,
            kostenstellenName: effectiveCostCenterName,
            sachmittelstatus: null,
            investitionskosten: null,
            kostensatz,
            stundenIst: null,
            stundenPlan: plannedHoursPerDay,
            stundenTotal: plannedHoursPerDay,
            kostenIst: null,
            kostenPlan,
            kostenTotal: kostenPlan,
          });
        }
      }
    }
  }

  return rows;
}

// ═════════════════════════════════════════════════════════════════════════════
// Sachmittel rows from CostPlans - cursor-based batching for large datasets
// Priority logic: For each unique (name, year, month) only the highest priority status is used:
// 1. Rechnung (invoiced) - highest priority
// 2. Abgrenzung (accrued) - medium priority
// 3. Plan (planned) - lowest priority
// ═════════════════════════════════════════════════════════════════════════════

// Status priority: higher number = higher priority
function getStatusPriority(status: string | null): number {
  switch (status) {
    case "invoiced": return 3; // Rechnung - highest
    case "accrued": return 2;  // Abgrenzung - medium
    case "planned": return 1;  // Plan - lowest
    default: return 0;
  }
}

// Build a unique key for grouping Sachmittel entries
function buildSachmittelGroupKey(cp: {
  name: string | null;
  subject: string | null;
  epicId: string | null;
  year: number | null;
  month: number | null;
}): string {
  const name = cp.name ?? cp.subject ?? "";
  return `${name}||${cp.epicId ?? ""}||${cp.year ?? 0}||${cp.month ?? 0}`;
}

async function buildSachmittelRows(
  filters: DataDumpFilters,
  shortcut: string,
  isBaseline: boolean,
  projectIds?: string[]
): Promise<DataDumpRow[]> {
  const rows: DataDumpRow[] = [];

  // Build project filter
  type ProjectFilter = { projectId: string } | { projectId: { in: string[] } } | Record<string, never>;
  let projectFilter: ProjectFilter = {};
  if (projectIds && projectIds.length > 0) {
    if (projectIds.length === 1) {
      projectFilter = { projectId: projectIds[0] };
    } else {
      projectFilter = { projectId: { in: projectIds } };
    }
  } else if (filters.projectId) {
    projectFilter = { projectId: filters.projectId };
  }

  // Load sprints for the program to determine PI and Sprint for each Sachmittel entry
  const sprintsData = filters.programId
    ? await prisma.sprint.findMany({
        where: {
          isActive: true,
          programIncrement: {
            programId: filters.programId,
            isActive: true,
          },
        },
        include: {
          programIncrement: {
            select: {
              id: true,
              name: true,
            },
          },
        },
        orderBy: { startDate: "asc" },
      })
    : [];

  // Helper function to find Sprint and PI for a given date.
  // Uses the shared resolver which handles weekend dates by also looking at
  // the bracketing workdays.
  const findSprintForDate = (
    date: Date
  ): { piNumber: number | string | null; sprintValue: number | string | null } => {
    return resolvePiAndSprintForDate(sprintsData, date);
  };

  // For non-baseline (Forecast), we need to group entries and select highest priority
  // For baseline, we just return all entries as they are
  if (isBaseline) {
    // Baseline: return all entries without priority filtering
    let cursor: string | undefined;
    let hasMore = true;

    while (hasMore) {
      const batch = await prisma.costPlan.findMany({
        where: {
          programId: filters.programId,
          ...projectFilter,
          isActive: true,
          baselineId: { not: null },
          year: buildYearFilter(filters),
          month: buildMonthFilter(filters),
        },
        include: {
          project: { select: { name: true, projectType: true } },
          epic: {
            select: {
              name: true,
              pspElements: true,
              costCenter: { select: { name: true } },
            },
          },
        },
        take: DB_BATCH_SIZE,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
        orderBy: { id: "asc" },
      });

      if (batch.length < DB_BATCH_SIZE) {
        hasMore = false;
      }

      if (batch.length > 0) {
        cursor = batch[batch.length - 1].id;
      }

      for (const cp of batch) {
        if (!cp.year || !cp.month) continue;
        const lastDay = new Date(cp.year, cp.month, 0).getDate();
        const amount = cp.amount ? Number(cp.amount) : null;
        const kostenPlan = amount;
        
        // Skip Sachmittel rows where kostenTotal (kostenPlan for baseline) is null, undefined, or 0
        if (kostenPlan === null || kostenPlan === undefined || kostenPlan === 0) {
          continue;
        }
        
        const investitionskosten: "Ja" | "Nein" = cp.isInvestmentCost ? "Ja" : "Nein";

        // Find PI and Sprint based on the last day of the month
        const costDate = new Date(cp.year, cp.month - 1, lastDay);
        const { piNumber, sprintValue } = findSprintForDate(costDate);

        const sachmittelElFl: "Eigenleistung" | "Fremdleistung" =
          cp.costCategory === "Infrastrukturservices"
            ? "Eigenleistung"
            : "Fremdleistung";

        // Baseline rows are pure Plan rows — keep them anchored on the last
        // day of the month, just like before.
        rows.push({
          name: cp.name ?? cp.subject ?? null,
          personalnummer: null,
          anstellung: null,
          personaltyp: "-",
          kostentyp: "Sachmittel",
          kostenart: cp.costCategory ?? null,
          lieferant: cp.supplier ?? null,
          kostentraeger: cp.epic?.costCenter?.name ?? null,
          epic: cp.epic?.name ?? null,
          // PSP-Element is kept as a plain string so the Stichtag /
          // pspFilter comparison in lib/forecast-aggregation.ts and
          // lib/cron-refresh.ts works reliably (matching against the
          // string values stored in epic.pspElements). Previously this
          // was passed through numOrKeep() which silently turned numeric
          // PSPs into numbers and broke the filter (and crashed
          // .trim() on the server-side cron path). We pick the first
          // non-empty PSP-Element to be robust against accidental empty
          // strings at the start of the array.
          psp:
            cp.epic?.pspElements?.find((p) => p && p.trim().length > 0) ??
            null,
          jahr: cp.year,
          monat: cp.month,
          tag: lastDay,
          planungsversion: "Basisplanung",
          programm: shortcut,
          pi: piNumber,
          sprint: sprintValue,
          el_fl: sachmittelElFl,
          projekt: cp.project?.name ?? null,
          projekttyp: mapPT(cp.project?.projectType),
          team: null,
          rolle: null,
          einsatzprofil: null,
          kostenstelle: null,
          kostenstellenName: null,
          sachmittelstatus: null,
          investitionskosten,
          kostensatz: null,
          stundenIst: null,
          stundenPlan: null,
          stundenTotal: null,
          kostenIst: null,
          kostenPlan,
          kostenTotal: kostenPlan,
        });
      }
    }

    return rows;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Stichtag (cut-off date) of the program — Sachmittel branch.
  //
  // Sachmittel-Einträge sind monatlich (kein Tag). Wir entscheiden daher
  // PRO (year, month)-Zelle anhand der Stichtag-Monat-Grenze, welche
  // Sachmittel-Status verwendet werden dürfen:
  //
  //   - Liegt (year, month) AUF oder VOR dem Stichtag-Monat
  //     → "Ist-Periode": ausschliesslich Status "invoiced" (Rechnung) oder
  //       "accrued" (Abgrenzung). Plan-Einträge werden verworfen.
  //       Unter Rechnung und Abgrenzung gewinnt Rechnung (höhere Priorität).
  //       Existieren weder Rechnung noch Abgrenzung, fällt die Zelle weg
  //       (sie wird NICHT auf den Plan-Wert zurück­gefallen).
  //
  //   - Liegt (year, month) NACH dem Stichtag-Monat
  //     → "Plan-Periode": ausschliesslich Status "planned" (Plan).
  //       Abgrenzungs- oder Rechnungswerte werden verworfen, selbst wenn
  //       für diesen Monat vorhanden.
  //
  // Falls für das Programm kein Stichtag (Program.deadline) hinterlegt ist,
  // wird das aktuelle Datum verwendet (analog Personal-Branch).
  //
  // Die so erzeugten Zeilen werden anschliessend in aggregateIstAndPlan()
  // (lib/forecast-aggregation.ts und lib/cron-refresh.ts) konsistent
  // weiterverarbeitet: Ist-Sachmittel sind auf den 1. des Monats verankert
  // (rowTime <= stichtagTime), Plan-Sachmittel auf den Monatsletzten
  // (rowTime > stichtagTime), wodurch derselbe Stichtag-Vergleich auf
  // Tages­ebene das richtige Ergebnis liefert.
  // ───────────────────────────────────────────────────────────────────────────
  const sachmittelProgramData = filters.programId
    ? await prisma.program.findUnique({
        where: { id: filters.programId },
        select: { deadline: true },
      })
    : null;
  const sachmittelStichtagDate: Date = sachmittelProgramData?.deadline
    ? new Date(sachmittelProgramData.deadline)
    : new Date();
  const sachmittelStichtagYear = sachmittelStichtagDate.getFullYear();
  const sachmittelStichtagMonth = sachmittelStichtagDate.getMonth() + 1; // 1-12

  // True if (year, month) is on or before the Stichtag-month → Ist-Periode
  const isInIstPeriode = (year: number, month: number): boolean => {
    if (year < sachmittelStichtagYear) return true;
    if (year > sachmittelStichtagYear) return false;
    return month <= sachmittelStichtagMonth;
  };

  // Forecast: Group by (name, epic, year, month) and select the highest
  // priority entry that is ALLOWED for the cell's Stichtag-period (see
  // rule above).
  // Map to store the highest priority entry for each group
  interface CostPlanEntry {
    id: string;
    name: string | null;
    subject: string | null;
    epicId: string | null;
    year: number;
    month: number;
    amount: number | null;
    status: string | null;
    costCategory: string | null;
    supplier: string | null;
    isInvestmentCost: boolean;
    project: { name: string | null; projectType: string | null } | null;
    epic: {
      name: string | null;
      pspElements: string[] | null;
      costCenter: { name: string | null } | null;
    } | null;
    priority: number;
  }

  const groupedEntries = new Map<string, CostPlanEntry>();

  let cursor: string | undefined;
  let hasMore = true;

  while (hasMore) {
    const batch = await prisma.costPlan.findMany({
      where: {
        programId: filters.programId,
        ...projectFilter,
        isActive: true,
        baselineId: null, // Forecast only
        year: buildYearFilter(filters),
        month: buildMonthFilter(filters),
      },
      include: {
        project: { select: { name: true, projectType: true } },
        epic: {
          select: {
            name: true,
            pspElements: true,
            costCenter: { select: { name: true } },
          },
        },
      },
      take: DB_BATCH_SIZE,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      orderBy: { id: "asc" },
    });

    if (batch.length < DB_BATCH_SIZE) {
      hasMore = false;
    }

    if (batch.length > 0) {
      cursor = batch[batch.length - 1].id;
    }

    for (const cp of batch) {
      if (!cp.year || !cp.month) continue;

      // ───────────────────────────────────────────────────────────────────
      // Stichtag-basierte Status-Filterung (siehe Block oben):
      //   - Ist-Periode (Monat ≤ Stichtag-Monat):
      //       erlaubt sind nur "invoiced" und "accrued". "planned" wird
      //       verworfen — auch wenn keine Ist-Buchung existiert (es gibt
      //       in dieser Periode KEINEN Fallback auf Plan).
      //   - Plan-Periode (Monat > Stichtag-Monat):
      //       erlaubt ist nur "planned". "invoiced" und "accrued" werden
      //       verworfen, selbst wenn vorhanden.
      // ───────────────────────────────────────────────────────────────────
      const inIstPeriode = isInIstPeriode(cp.year, cp.month);
      if (inIstPeriode) {
        if (cp.status !== "invoiced" && cp.status !== "accrued") continue;
      } else {
        if (cp.status !== "planned") continue;
      }

      const groupKey = buildSachmittelGroupKey(cp);
      const priority = getStatusPriority(cp.status);
      const existing = groupedEntries.get(groupKey);

      // Determine if this candidate has a meaningful (non-zero) amount.
      // We must NOT let a higher-priority entry win the group when its
      // amount is null/0 — otherwise an Abgrenzung (e.g. 1.000 €) would
      // be hidden by an empty Rechnung (0 €), and the value would silently
      // disappear from both the Ist-Spalte and the Forecast aggregation.
      //
      // Tie-breaking rules:
      //   1. Prefer the entry with the highest priority among those with
      //      a meaningful (non-null, non-zero) amount.
      //   2. If no candidate so far has a meaningful amount, keep the
      //      highest-priority entry as a placeholder. It will be dropped
      //      by the kostenTotal === 0 check downstream, but holding it
      //      ensures consistent behaviour when ALL candidates are empty.
      const candidateAmount =
        cp.amount === null || cp.amount === undefined
          ? null
          : Number(cp.amount);
      const candidateHasAmount =
        candidateAmount !== null && candidateAmount !== 0;
      const existingHasAmount =
        existing !== undefined &&
        existing.amount !== null &&
        existing.amount !== 0;

      let replace = false;
      if (!existing) {
        replace = true;
      } else if (candidateHasAmount && !existingHasAmount) {
        // The new entry actually carries a value, the previously-selected
        // one didn't — take the new one regardless of priority.
        replace = true;
      } else if (!candidateHasAmount && existingHasAmount) {
        // Never let an empty (0/null) higher-priority entry overwrite a
        // meaningful lower-priority entry.
        replace = false;
      } else {
        // Both candidates have a meaningful amount, OR both are empty —
        // fall back to the original "higher priority wins" rule.
        replace = priority > existing.priority;
      }

      if (replace) {
        groupedEntries.set(groupKey, {
          id: cp.id,
          name: cp.name,
          subject: cp.subject,
          epicId: cp.epicId,
          year: cp.year,
          month: cp.month,
          amount: candidateAmount,
          status: cp.status,
          costCategory: cp.costCategory,
          supplier: cp.supplier,
          isInvestmentCost: cp.isInvestmentCost ?? false,
          project: cp.project,
          epic: cp.epic,
          priority,
        });
      }
    }
  }

  // Convert grouped entries to rows
  for (const [, entry] of groupedEntries) {
    const lastDay = new Date(entry.year, entry.month, 0).getDate();
    const amount = entry.amount;

    let sachmittelstatus: "Plan" | "Abgrenzung" | "Rechnung" | null = null;
    let kostenIst: number | null = null;
    let kostenPlan: number | null = null;

    if (entry.status === "invoiced") {
      sachmittelstatus = "Rechnung";
      kostenIst = amount;
    } else if (entry.status === "accrued") {
      sachmittelstatus = "Abgrenzung";
      kostenIst = amount;
    } else {
      sachmittelstatus = "Plan";
      kostenPlan = amount;
    }

    const kostenTotal = kostenIst ?? kostenPlan;
    
    // Skip Sachmittel rows where kostenTotal is null, undefined, or 0 (no meaningful cost value)
    if (kostenTotal === null || kostenTotal === undefined || kostenTotal === 0) {
      continue;
    }
    
    const investitionskosten: "Ja" | "Nein" = entry.isInvestmentCost ? "Ja" : "Nein";

    // Stichtag-Anker für die Tages-Komponente der Sachmittel-Zeile:
    //   - Ist-Sachmittel (Rechnung/Abgrenzung) werden auf den 1. des Monats
    //     gelegt, damit sie in aggregateIstAndPlan() sicher als
    //     `rowTime <= stichtagTime` durchgehen, sobald der Programm-Stichtag
    //     irgendwo IN diesem Monat (oder später) liegt. Vorher waren sie
    //     auf den Monatsletzten datiert und sind bei Stichtagen mitten im
    //     Monat aus dem Ist-Total der Kostenträger-/Epic-Budgetverbräuche
    //     herausgefallen.
    //   - Plan-Sachmittel bleiben auf dem Monatsletzten verankert, damit
    //     sie bei einem Stichtag im selben Monat sauber im Plan-Teil des
    //     Projekt-Forecasts landen (rowTime > stichtagTime).
    const sachmittelTag = kostenIst !== null ? 1 : lastDay;

    // Find PI and Sprint based on the actual cost date of the row
    const costDate = new Date(entry.year, entry.month - 1, sachmittelTag);
    const { piNumber, sprintValue } = findSprintForDate(costDate);

    const sachmittelElFl: "Eigenleistung" | "Fremdleistung" =
      entry.costCategory === "Infrastrukturservices"
        ? "Eigenleistung"
        : "Fremdleistung";

    rows.push({
      name: entry.name ?? entry.subject ?? null,
      personalnummer: null,
      anstellung: null,
      personaltyp: "-",
      kostentyp: "Sachmittel",
      kostenart: entry.costCategory ?? null,
      lieferant: entry.supplier ?? null,
      kostentraeger: entry.epic?.costCenter?.name ?? null,
      epic: entry.epic?.name ?? null,
      // PSP-Element bleibt String (siehe Hinweis im Baseline-Zweig), damit
      // der pspFilter in lib/forecast-aggregation.ts und lib/cron-refresh.ts
      // zuverlässig matched. Erstes nicht-leeres Element wählen.
      psp:
        entry.epic?.pspElements?.find((p) => p && p.trim().length > 0) ??
        null,
      jahr: entry.year,
      monat: entry.month,
      tag: sachmittelTag,
      planungsversion: "Forecast",
      programm: shortcut,
      pi: piNumber,
      sprint: sprintValue,
      el_fl: sachmittelElFl,
      projekt: entry.project?.name ?? null,
      projekttyp: mapPT(entry.project?.projectType),
      team: null,
      rolle: null,
      einsatzprofil: null,
      kostenstelle: null,
      kostenstellenName: null,
      sachmittelstatus,
      investitionskosten,
      kostensatz: null,
      stundenIst: null,
      stundenPlan: null,
      stundenTotal: null,
      kostenIst,
      kostenPlan,
      kostenTotal,
    });
  }

  return rows;
}

// ═════════════════════════════════════════════════════════════════════════════
// Baseline snapshot rows (basisplanung_data_dump_rows)
// ═════════════════════════════════════════════════════════════════════════════
//
// Fetches the frozen snapshot rows that were captured into
// basisplanung_data_dump_rows when the requested Basisplanungen were
// created. Each row already mirrors the columns of DataDumpRow, and the
// stored planungsversion label (e.g. "Basisplanung 3") identifies which
// Basisplanung the row belongs to.
//
// We re-validate that each requested Basisplanung is ACTIVE and that its
// program/project match the current filter set — the frontend filters
// against the active selection, but we double-check server-side so that a
// tampered query string cannot leak rows from deactivated or unrelated
// Basisplanungen.

interface BaselineSnapshotRowRaw {
  name: string | null;
  personalnummer: string | null;
  anstellung: string | null;
  personaltyp: string | null;
  kostentyp: string | null;
  kostenart: string | null;
  lieferant: string | null;
  kostentraeger: string | null;
  epic: string | null;
  psp: string | null;
  jahr: number;
  monat: number;
  tag: number;
  planungsversion: string;
  programm: string;
  pi: string | null;
  sprint: string | null;
  el_fl: string | null;
  projekt: string | null;
  projekttyp: string | null;
  team: string | null;
  rolle: string | null;
  einsatzprofil: string | null;
  kostenstelle: string | null;
  kostenstellenName: string | null;
  sachmittelstatus: string | null;
  investitionskosten: string | null;
  kostensatz: { toString(): string } | null;
  stundenIst: { toString(): string } | null;
  stundenPlan: { toString(): string } | null;
  stundenTotal: { toString(): string } | null;
  kostenIst: { toString(): string } | null;
  kostenPlan: { toString(): string } | null;
  kostenTotal: { toString(): string } | null;
}

async function fetchBaselineSnapshotRows(
  baselineIds: string[],
  programIds: string[],
  projectIds: string[] | undefined,
  dateFrom: string | undefined,
  dateTo: string | undefined,
  kostentypFilter: ("Personal" | "Sachmittel")[] | "all",
  mitarbeiterFilter: string | undefined,
): Promise<DataDumpRow[]> {
  if (baselineIds.length === 0) return [];

  // Resolve the requested Basisplanungen and verify each is ACTIVE and
  // matches the current program/project filter. Inactive or out-of-scope
  // IDs are silently dropped.
  const basisplanungen = (await prisma.basisplanung.findMany({
    where: {
      id: { in: baselineIds },
      isActive: true,
      programId: { in: programIds },
      ...(projectIds && projectIds.length > 0
        ? { projectId: { in: projectIds } }
        : {}),
    },
    select: { id: true, number: true, name: true },
  })) as Array<{ id: string; number: number; name: string }>;

  if (basisplanungen.length === 0) return [];

  const validIds = basisplanungen.map((b) => b.id);

  // Build the kostentyp filter (matches the Personal/Sachmittel column on
  // the snapshot rows). "all" disables the filter.
  const snapshotKostentypWhere =
    kostentypFilter === "all"
      ? undefined
      : { in: kostentypFilter as string[] };

  // Build the date filter. Snapshot rows store (jahr, monat, tag) as the
  // canonical date so we have to translate the user-facing dateFrom/dateTo
  // (ISO strings) into that representation. The Prisma client can't express
  // row-value comparisons on (jahr, monat, tag) directly, so we apply the
  // date filter in-memory after the DB roundtrip. For typical
  // Basisplanung sizes (a few hundred rows per snapshot) the cost is
  // negligible.
  const fromBounds = dateFrom
    ? (() => {
        const d = new Date(dateFrom);
        return {
          y: d.getUTCFullYear(),
          m: d.getUTCMonth() + 1,
          day: d.getUTCDate(),
        };
      })()
    : null;
  const toBounds = dateTo
    ? (() => {
        const d = new Date(dateTo);
        return {
          y: d.getUTCFullYear(),
          m: d.getUTCMonth() + 1,
          day: d.getUTCDate(),
        };
      })()
    : null;

  // Build the mitarbeiter filter (matches the personalnummer column on
  // the snapshot rows). The Planung tab passes the personal number as a
  // string ("12345"), and snapshot rows store the same value as text.
  // Generic ("-") and null entries are not addressable through this
  // filter — they only surface when no Mitarbeiter filter is set.
  const snapshotMitarbeiterWhere = mitarbeiterFilter
    ? { personalnummer: mitarbeiterFilter }
    : undefined;

  const rows = (await prisma.basisplanungDataDumpRow.findMany({
    where: {
      basisplanungId: { in: validIds },
      ...(snapshotKostentypWhere ? { kostentyp: snapshotKostentypWhere } : {}),
      ...(snapshotMitarbeiterWhere ? { personalnummer: mitarbeiterFilter } : {}),
    },
  })) as unknown as BaselineSnapshotRowRaw[];

  // Convert the Decimal columns to plain numbers and normalize the
  // legacy "Forecast" label (which the snapshot rows may carry — they
  // were captured when the live Planung tab still emitted "Forecast").
  // After this normalization all rows that came from a Basisplanung
  // carry the original `planungsversion` label (e.g. "Basisplanung 3")
  // which was stored at capture time, while all rows coming from the
  // live path carry "Aktuelle Planung" (the new label).
  const decToNum = (
    v: { toString(): string } | null | undefined,
  ): number | null => {
    if (v === null || v === undefined) return null;
    const n = Number(v.toString());
    return isFinite(n) ? n : null;
  };

  const result: DataDumpRow[] = [];
  for (const r of rows) {
    // Date-range post-filter (using the (jahr, monat, tag) tuple as a
    // comparable ordinal, since Prisma can't express that natively).
    if (fromBounds) {
      const ord = r.jahr * 10000 + r.monat * 100 + r.tag;
      const fromOrd = fromBounds.y * 10000 + fromBounds.m * 100 + fromBounds.day;
      if (ord < fromOrd) continue;
    }
    if (toBounds) {
      const ord = r.jahr * 10000 + r.monat * 100 + r.tag;
      const toOrd = toBounds.y * 10000 + toBounds.m * 100 + toBounds.day;
      if (ord > toOrd) continue;
    }

    result.push({
      name: r.name,
      personalnummer: r.personalnummer,
      anstellung: r.anstellung,
      personaltyp: normalizePersonaltyp(r.personaltyp),
      kostentyp: normalizeKostentyp(r.kostentyp),
      kostenart: r.kostenart,
      lieferant: r.lieferant,
      kostentraeger: r.kostentraeger,
      epic: r.epic,
      psp: r.psp,
      jahr: r.jahr,
      monat: r.monat,
      tag: r.tag,
      // Snapshot rows already store the correct Planungsversion label
      // (e.g. "Basisplanung 3"). They never carry the legacy "Forecast"
      // value because the snapshot was rewritten at capture time via
      // `formatPlanungsversionLabel` in lib/basisplanung-snapshot.ts.
      planungsversion: r.planungsversion as "Basisplanung" | "Forecast",
      programm: r.programm,
      pi: r.pi,
      sprint: r.sprint,
      el_fl: normalizeElFl(r.el_fl),
      projekt: r.projekt,
      projekttyp: r.projekttyp,
      team: r.team,
      rolle: r.rolle,
      einsatzprofil: r.einsatzprofil,
      kostenstelle: r.kostenstelle,
      kostenstellenName: r.kostenstellenName,
      sachmittelstatus: normalizeSachmittelstatus(r.sachmittelstatus),
      investitionskosten: normalizeInvestitionskosten(r.investitionskosten),
      kostensatz: decToNum(r.kostensatz),
      stundenIst: decToNum(r.stundenIst),
      stundenPlan: decToNum(r.stundenPlan),
      stundenTotal: decToNum(r.stundenTotal),
      kostenIst: decToNum(r.kostenIst),
      kostenPlan: decToNum(r.kostenPlan),
      kostenTotal: decToNum(r.kostenTotal),
    });
  }

  return result;
}

// Normalize snapshot-row enums (Prisma returns them as text; we coerce
// them to the precise unions that DataDumpRow expects so the frontend
// badge logic doesn't break).
function normalizePersonaltyp(
  v: string | null,
): "Generisch" | "Name" | "-" {
  if (v === "Generisch" || v === "Name" || v === "-") return v;
  return "-";
}
function normalizeKostentyp(v: string | null): "Personal" | "Sachmittel" {
  return v === "Sachmittel" ? "Sachmittel" : "Personal";
}
function normalizeElFl(
  v: string | null,
): "Eigenleistung" | "Fremdleistung" | null {
  if (v === "Eigenleistung" || v === "Fremdleistung") return v;
  return null;
}
function normalizeSachmittelstatus(
  v: string | null,
): "Plan" | "Abgrenzung" | "Rechnung" | null {
  if (v === "Plan" || v === "Abgrenzung" || v === "Rechnung") return v;
  return null;
}
function normalizeInvestitionskosten(v: string | null): "Ja" | "Nein" | null {
  if (v === "Ja" || v === "Nein") return v;
  return null;
}

// ═════════════════════════════════════════════════════════════════════════════
// XLSX generation with ExcelJS streaming for large datasets
// ═════════════════════════════════════════════════════════════════════════════

const DUMP_COL_WIDTHS = [
  26, 16, 12, 14, 12, 16, 22, 22, 26, 18, 8, 8, 6, 16, 12, 6, 8, 14, 20, 18,
  18, 22, 24, 14, 22, 14, 18, 12, 14, 14, 14, 14, 14, 14,
];

const GREY_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFD9D9D9" },
};

const LIGHT_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFF2F2F2" },
};

const ORANGE_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFE97132" },
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FF000000" } },
  left: { style: "thin", color: { argb: "FF000000" } },
  bottom: { style: "thin", color: { argb: "FF000000" } },
  right: { style: "thin", color: { argb: "FF000000" } },
};

const NUM_FORMAT = '_ * #,##0.00_ ;_ * \\-#,##0.00_ ;_ * "-"??_ ;_ @_ ';

async function generateXlsxStreaming(
  programIds: string[],
  shortcutForProgram: (pid: string | null | undefined) => string,
  filters: DataDumpFilters,
  projectIds: string[] | undefined,
  wP: boolean,
  wS: boolean,
  wB: boolean,
  wF: boolean,
  programShortcut: string,
  baselineIds: string[],
  kostentypFilter: ("Personal" | "Sachmittel")[] | "all",
): Promise<NextResponse> {
  // Create a workbook with streaming writer
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("Dump");

  // Set column widths
  worksheet.columns = DUMP_COLUMN_ORDER.map((col, index) => ({
    header: DUMP_COLUMN_HEADERS[col],
    key: col,
    width: DUMP_COL_WIDTHS[index],
  }));

  // Style the header row
  const headerRow = worksheet.getRow(1);
  headerRow.eachCell((cell, colNumber) => {
    cell.fill = colNumber === 18 ? ORANGE_FILL : GREY_FILL; // Column 18 is "projekt" (1-indexed) – shifted by +1 due to new "Personaltyp" column
    cell.border = THIN_BORDER;
    cell.font = { bold: true };
  });
  headerRow.commit();

  // Numeric column indices (0-based for our array, but 1-based for Excel)
  const numericColIndices = new Set([28, 29, 30, 31, 32, 33, 34]); // 1-indexed: kostensatz, stundenIst, stundenPlan, stundenTotal, kostenIst, kostenPlan, kostenTotal

  let rowCount = 0;

  // ─────────────────────────────────────────────────────────────────────────
  // Step 1: Collect rows from all live (Aktuelle Planung) program paths.
  // ─────────────────────────────────────────────────────────────────────────
  const allRows: DataDumpRow[] = [];

  // Process each program
  for (const pid of programIds) {
    const sc = shortcutForProgram(pid);
    const singleFilter: DataDumpFilters = {
      ...filters,
      programId: pid,
      programIds: [pid],
    };

    if (wP && wB) {
      const personalBaseline = await buildPersonalRowsFromActual(singleFilter, sc, true, projectIds);
      allRows.push(...personalBaseline);
    }
    if (wS && wB) {
      const sachmittelBaseline = await buildSachmittelRows(singleFilter, sc, true, projectIds);
      allRows.push(...sachmittelBaseline);
    }
    if (wP && wF) {
      const personalForecast = await buildPersonalRowsFromActual(singleFilter, sc, false, projectIds);
      allRows.push(...personalForecast);
    }
    if (wS && wF) {
      const sachmittelForecast = await buildSachmittelRows(singleFilter, sc, false, projectIds);
      allRows.push(...sachmittelForecast);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Step 2: Extend with snapshot rows of any user-selected Basisplanungen.
  // The same merge rules used for the JSON path apply here.
  // ─────────────────────────────────────────────────────────────────────────
  if (baselineIds.length > 0) {
    const baselineRows = await fetchBaselineSnapshotRows(
      baselineIds,
      programIds,
      projectIds,
      filters.dateFrom,
      filters.dateTo,
      kostentypFilter,
      filters.mitarbeiter,
    );
    allRows.push(...baselineRows);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Step 3: Normalize "Forecast" → "Aktuelle Planung" so the XLSX uses the
  // new label everywhere. The internal type still accepts both spellings
  // for backwards compatibility with downstream consumers.
  // ─────────────────────────────────────────────────────────────────────────
  for (const row of allRows) {
    if (row.planungsversion === "Forecast") {
      row.planungsversion =
        "Aktuelle Planung" as DataDumpRow["planungsversion"];
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Step 4: Sort the entire dump by calendar date (Jahr → Monat → Tag) so
  // the merged Aktuelle-Planung-vs-Basisplanung rows are easy to compare
  // row-by-row. Secondary keys (Programm, Planungsversion, Kostentyp,
  // Name) keep the table readable when many rows share the same date.
  // ─────────────────────────────────────────────────────────────────────────
  allRows.sort((a, b) => {
    if (a.jahr !== b.jahr) return a.jahr - b.jahr;
    if (a.monat !== b.monat) return a.monat - b.monat;
    if (a.tag !== b.tag) return a.tag - b.tag;
    if (a.programm !== b.programm)
      return (a.programm ?? "").localeCompare(b.programm ?? "");
    if (a.planungsversion !== b.planungsversion)
      return (a.planungsversion ?? "").localeCompare(b.planungsversion ?? "");
    const ka = a.kostentyp === "Personal" ? 0 : 1;
    const kb = b.kostentyp === "Personal" ? 0 : 1;
    if (ka !== kb) return ka - kb;
    if ((a.name ?? "") !== (b.name ?? ""))
      return (a.name ?? "").localeCompare(b.name ?? "");
    return 0;
  });

  // Add rows to worksheet in batches for memory efficiency
  const BATCH_SIZE = 1000;
  for (let i = 0; i < allRows.length; i += BATCH_SIZE) {
    const batchEnd = Math.min(i + BATCH_SIZE, allRows.length);

    for (let j = i; j < batchEnd; j++) {
      const rowData = allRows[j];
      const row = worksheet.addRow(
        DUMP_COLUMN_ORDER.map((col) => rowData[col] ?? null)
      );

      // Apply styles to each cell
      row.eachCell((cell, colNumber) => {
        cell.fill = LIGHT_FILL;
        cell.border = THIN_BORDER;
        if (numericColIndices.has(colNumber)) {
          cell.numFmt = NUM_FORMAT;
        }
      });

      row.commit();
      rowCount++;
    }
  }

  // If no data was added, add an empty message row
  if (rowCount === 0) {
    const emptyRow = worksheet.addRow(["Keine Daten vorhanden"]);
    emptyRow.commit();
  }

  // Write to buffer using streaming
  const passThrough = new PassThrough();
  const chunks: Buffer[] = [];

  passThrough.on("data", (chunk: Buffer) => {
    chunks.push(chunk);
  });

  const writePromise = new Promise<Buffer>((resolve, reject) => {
    passThrough.on("end", () => {
      resolve(Buffer.concat(chunks));
    });
    passThrough.on("error", reject);
  });

  // Write the workbook to the passthrough stream
  await workbook.xlsx.write(passThrough);
  passThrough.end();

  const buffer = await writePromise;

  const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  
  // Convert Buffer to Uint8Array for NextResponse compatibility
  const uint8Array = new Uint8Array(buffer);
  
  return new NextResponse(uint8Array, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="KPFS_Data-Dump_${programShortcut}_${today}.xlsx"`,
      "Content-Length": buffer.length.toString(),
    },
  });
}

// ─── DB + util helpers ──────────────────────────────────────────────────────

function buildDateFilter(f: DataDumpFilters): Record<string, Date> | undefined {
  const c: Record<string, Date> = {};
  
  // Prefer specific date filters over year/month filters
  if (f.dateFrom) {
    c.gte = new Date(f.dateFrom);
  } else if (f.yearFrom) {
    c.gte = new Date(f.yearFrom, (f.monthFrom ?? 1) - 1, 1);
  }
  
  if (f.dateTo) {
    // Set to end of the selected day (23:59:59.999)
    const toDate = new Date(f.dateTo);
    toDate.setHours(23, 59, 59, 999);
    c.lte = toDate;
  } else if (f.yearTo) {
    const em = f.monthTo ?? 12;
    c.lte = new Date(f.yearTo, em - 1, new Date(f.yearTo, em, 0).getDate());
  }
  
  return Object.keys(c).length ? c : undefined;
}
function buildYearFilter(f: DataDumpFilters): Record<string, number> | undefined {
  // If we have specific date filters, extract year from them
  if (f.dateFrom || f.dateTo) {
    const c: Record<string, number> = {};
    if (f.dateFrom) {
      c.gte = new Date(f.dateFrom).getFullYear();
    }
    if (f.dateTo) {
      c.lte = new Date(f.dateTo).getFullYear();
    }
    return Object.keys(c).length ? c : undefined;
  }
  
  const c: Record<string, number> = {};
  if (f.yearFrom) c.gte = f.yearFrom;
  if (f.yearTo) c.lte = f.yearTo;
  return Object.keys(c).length ? c : undefined;
}
function buildMonthFilter(f: DataDumpFilters): Record<string, number> | undefined {
  // If we have specific date filters, extract month from them
  if (f.dateFrom || f.dateTo) {
    const c: Record<string, number> = {};
    if (f.dateFrom) {
      c.gte = new Date(f.dateFrom).getMonth() + 1;
    }
    if (f.dateTo) {
      c.lte = new Date(f.dateTo).getMonth() + 1;
    }
    // Only apply month filter if dates are in the same year
    if (f.dateFrom && f.dateTo) {
      const fromYear = new Date(f.dateFrom).getFullYear();
      const toYear = new Date(f.dateTo).getFullYear();
      if (fromYear !== toYear) {
        // Spanning multiple years, don't apply month filter
        return undefined;
      }
    }
    return Object.keys(c).length ? c : undefined;
  }
  
  const c: Record<string, number> = {};
  if (f.monthFrom) c.gte = f.monthFrom;
  if (f.monthTo) c.lte = f.monthTo;
  return Object.keys(c).length ? c : undefined;
}
function mapPT(pt: string | null | undefined): string | null {
  if (!pt) return null;
  return pt === "internal" ? "internes Vorhaben" : pt === "customer" ? "Kundenprojekt" : pt;
}
function numOrNull(s: string | null | undefined): number | null {
  if (s == null) return null;
  const n = Number(s);
  return isNaN(n) ? null : n;
}
function numOrKeep(s: string): number | string {
  const n = Number(s);
  return isNaN(n) ? s : n;
}


export const GET = withApiGuard(_GET);

/**
 * Internal entry point used by in-process callers (e.g. the cron
 * refresh jobs in lib/cron-refresh.ts). Bypasses the HTTP layer and
 * the api-guard entirely — the caller is already trusted server-side
 * code, so no auth check is required.
 */
export const dataDumpGetInternal = _GET;
