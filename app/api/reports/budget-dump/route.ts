import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import ExcelJS from "exceljs";
import { PassThrough } from "stream";
import {
  BudgetDumpData,
  BudgetProgrammRow,
  BudgetProjektRow,
  BudgetKostentraegerRow,
  BudgetEpicRow,
  BUDGET_YEAR_COLUMNS_FALLBACK,
  epicTypeLabel,
  epicReleaseStatusLabel,
  costCenterApprovalStatusLabel,
} from "@/lib/budget-dump-types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function toNum(v: { toNumber: () => number } | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  try {
    const n = v.toNumber();
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

function dateToIso(d: Date | null | undefined): string | null {
  if (!d) return null;
  return d.toISOString().slice(0, 10);
}

/** Format an ISO date string (yyyy-MM-dd) or arbitrary date string to DD.MM.YYYY. */
function formatDateDe(s: string | null | undefined): string {
  if (!s) return "";
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    return `${m[3]}.${m[2]}.${m[1]}`;
  }
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    return `${dd}.${mm}.${yyyy}`;
  }
  return s;
}

interface ProgramMeta {
  id: string;
  name: string;
  programShortcut: string;
  startDate: Date | null;
  endDate: Date | null;
  initializationStartDate: Date | null;
  closureEndDate: Date | null;
}

/**
 * Compute the year range [startYear, endYear] for a single program based on
 * its runtime (start/end with fallbacks to initialization/closure). Returns
 * null if no dates are available at all.
 */
function computeYearRangeForProgram(
  p: ProgramMeta
): { startYear: number; endYear: number } | null {
  let startYear: number | null = null;
  let endYear: number | null = null;

  if (p.startDate) startYear = p.startDate.getFullYear();
  else if (p.initializationStartDate)
    startYear = p.initializationStartDate.getFullYear();

  if (p.endDate) endYear = p.endDate.getFullYear();
  else if (p.closureEndDate) endYear = p.closureEndDate.getFullYear();

  if (startYear === null && endYear === null) return null;
  if (startYear === null) startYear = endYear;
  if (endYear === null) endYear = startYear;
  if (startYear === null || endYear === null) return null;

  return { startYear, endYear };
}

/** Years for a single program (sorted, ascending). Falls back to default range. */
function computeYearsForProgram(p: ProgramMeta): number[] {
  const range = computeYearRangeForProgram(p);
  if (!range) return [...BUDGET_YEAR_COLUMNS_FALLBACK];
  const years: number[] = [];
  for (let y = range.startYear; y <= range.endYear; y++) years.push(y);
  return years;
}

/** Compute the union of year ranges across the given programs. */
function computeYearsForPrograms(programs: ProgramMeta[]): number[] {
  const currentYear = new Date().getFullYear();
  let minYear: number | null = null;
  let maxYear: number | null = null;

  for (const p of programs) {
    const range = computeYearRangeForProgram(p);
    if (!range) continue;
    minYear = minYear === null ? range.startYear : Math.min(minYear, range.startYear);
    maxYear = maxYear === null ? range.endYear : Math.max(maxYear, range.endYear);
  }

  if (minYear === null || maxYear === null) {
    return [...BUDGET_YEAR_COLUMNS_FALLBACK];
  }

  minYear = Math.min(minYear, currentYear);
  maxYear = Math.max(maxYear, currentYear);

  const years: number[] = [];
  for (let y = minYear; y <= maxYear; y++) years.push(y);
  return years;
}

// ─── GET /api/reports/budget-dump ────────────────────────────────────────────

async function _GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const rawProgramId = searchParams.get("programId") || "";
    const fmt = searchParams.get("format") || "json";

    let programIds: string[] = [];
    let isAllPrograms = false;

    if (rawProgramId === "__all__") {
      isAllPrograms = true;
      const all = await prisma.program.findMany({
        where: { isActive: true },
        select: { id: true },
      });
      programIds = all.map((p) => p.id);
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

    const programs = await prisma.program.findMany({
      where: { id: { in: programIds } },
      select: {
        id: true,
        name: true,
        programShortcut: true,
        startDate: true,
        endDate: true,
        initializationStartDate: true,
        closureEndDate: true,
      },
      orderBy: { name: "asc" },
    });
    if (programs.length === 0) {
      return NextResponse.json(
        { success: false, error: "Keine gültigen Programme gefunden" },
        { status: 404 }
      );
    }

    const programMap = new Map(programs.map((p) => [p.id, p]));
    const yearColumns = computeYearsForPrograms(programs);

    const [projects, budgets, costCenters, epics] = await Promise.all([
      prisma.project.findMany({
        where: { programId: { in: programIds }, isActive: true },
        select: {
          id: true,
          name: true,
          internalId: true,
          programId: true,
        },
        orderBy: [{ programId: "asc" }, { internalId: "asc" }],
      }),
      prisma.budget.findMany({
        where: { programId: { in: programIds }, isActive: true },
        select: {
          programId: true,
          projectId: true,
          serviceType: true,
          periodType: true,
          year: true,
          amount: true,
          approvedAmount: true,
        },
      }),
      prisma.costCenter.findMany({
        where: { programId: { in: programIds }, isActive: true },
        include: {
          program: { select: { programShortcut: true, name: true } },
          project: { select: { internalId: true, name: true } },
          owner: { select: { firstName: true, lastName: true, personalNumber: true } },
        },
        orderBy: [{ programId: "asc" }, { name: "asc" }],
      }),
      prisma.epic.findMany({
        where: { programId: { in: programIds }, isActive: true },
        include: {
          program: { select: { programShortcut: true, name: true } },
          project: { select: { internalId: true, name: true } },
          costCenter: { select: { name: true } },
          owner: { select: { firstName: true, lastName: true, personalNumber: true } },
        },
        orderBy: [{ programId: "asc" }, { name: "asc" }],
      }),
    ]);

    // ─── Build Programme rows ──────────────────────────────────────────────
    const programmeRows: BudgetProgrammRow[] = [];
    for (const program of programs) {
      const programBudgets = budgets.filter(
        (b) => b.programId === program.id && b.projectId === null
      );

      const buildForServiceType = (
        serviceType: "eigenleistung" | "fremdleistung",
        elFlLabel: "Eigenleistungen" | "Fremdleistungen"
      ): BudgetProgrammRow => {
        const filtered = programBudgets.filter((b) => b.serviceType === serviceType);
        const total = filtered.find((b) => b.periodType === "total");
        const byYear: Record<number, number | null> = {};
        const approvedByYear: Record<number, number | null> = {};
        for (const year of yearColumns) {
          const yb = filtered.find((b) => b.periodType === "year" && b.year === year);
          byYear[year] = yb ? toNum(yb.amount) : null;
          approvedByYear[year] = yb ? toNum(yb.approvedAmount) : null;
        }
        return {
          programm: program.programShortcut,
          programmName: program.name,
          elFl: elFlLabel,
          budgetTotal: total ? toNum(total.amount) : null,
          budgetByYear: byYear,
          approvedTotal: total ? toNum(total.approvedAmount) : null,
          approvedByYear,
        };
      };

      const eigen = buildForServiceType("eigenleistung", "Eigenleistungen");
      const fremd = buildForServiceType("fremdleistung", "Fremdleistungen");

      const totalRow: BudgetProgrammRow = {
        programm: program.programShortcut,
        programmName: program.name,
        elFl: "Total",
        budgetTotal: sumNullable(eigen.budgetTotal, fremd.budgetTotal),
        budgetByYear: sumYears(eigen.budgetByYear, fremd.budgetByYear, yearColumns),
        approvedTotal: sumNullable(eigen.approvedTotal, fremd.approvedTotal),
        approvedByYear: sumYears(
          eigen.approvedByYear,
          fremd.approvedByYear,
          yearColumns
        ),
      };

      programmeRows.push(eigen, fremd, totalRow);
    }

    // ─── Build Projekte rows ───────────────────────────────────────────────
    const projekteRows: BudgetProjektRow[] = [];
    for (const project of projects) {
      const prog = programMap.get(project.programId);
      if (!prog) continue;
      const projBudgets = budgets.filter((b) => b.projectId === project.id);
      // Years are determined by the project's program runtime, NOT by the
      // union across all selected programs.
      const projectYears = computeYearsForProgram(prog);

      const buildForServiceType = (
        serviceType: "eigenleistung" | "fremdleistung",
        elFlLabel: "Eigenleistungen" | "Fremdleistungen"
      ): BudgetProjektRow => {
        const filtered = projBudgets.filter((b) => b.serviceType === serviceType);
        const total = filtered.find((b) => b.periodType === "total");
        const byYear: Record<number, number | null> = {};
        const approvedByYear: Record<number, number | null> = {};
        for (const year of projectYears) {
          const yb = filtered.find((b) => b.periodType === "year" && b.year === year);
          byYear[year] = yb ? toNum(yb.amount) : null;
          approvedByYear[year] = yb ? toNum(yb.approvedAmount) : null;
        }
        return {
          projekt: project.internalId,
          projektName: project.name,
          programm: prog.programShortcut,
          programmName: prog.name,
          elFl: elFlLabel,
          budgetTotal: total ? toNum(total.amount) : null,
          budgetByYear: byYear,
          approvedTotal: total ? toNum(total.approvedAmount) : null,
          approvedByYear,
          years: projectYears,
        };
      };

      const eigen = buildForServiceType("eigenleistung", "Eigenleistungen");
      const fremd = buildForServiceType("fremdleistung", "Fremdleistungen");
      const totalRow: BudgetProjektRow = {
        projekt: project.internalId,
        projektName: project.name,
        programm: prog.programShortcut,
        programmName: prog.name,
        elFl: "Total",
        budgetTotal: sumNullable(eigen.budgetTotal, fremd.budgetTotal),
        budgetByYear: sumYears(eigen.budgetByYear, fremd.budgetByYear, projectYears),
        approvedTotal: sumNullable(eigen.approvedTotal, fremd.approvedTotal),
        approvedByYear: sumYears(
          eigen.approvedByYear,
          fremd.approvedByYear,
          projectYears
        ),
        years: projectYears,
      };

      projekteRows.push(eigen, fremd, totalRow);
    }

    // ─── Build Kostenträger rows ───────────────────────────────────────────
    const kostentraegerRows: BudgetKostentraegerRow[] = costCenters.map((cc) => {
      const ownerLabel = cc.owner
        ? `${cc.owner.lastName} ${cc.owner.firstName}`.trim()
        : "";
      return {
        programm: cc.program?.programShortcut ?? "",
        programmName: cc.program?.name ?? "",
        projektKuerzel: cc.project?.internalId ?? "",
        projektName: cc.project?.name ?? "",
        name: cc.name,
        typ: cc.type,
        budget: toNum(cc.budget),
        status: costCenterApprovalStatusLabel(cc.approvalStatus),
        start: dateToIso(cc.startDate),
        ende: dateToIso(cc.endDate),
        owner: ownerLabel,
        link: cc.urlLink ?? null,
        dienstleistungsvereinbarung: cc.dlv ?? null,
        beschreibung: cc.description ?? null,
      };
    });

    // ─── Build Epic rows ───────────────────────────────────────────────────
    const epicRows: BudgetEpicRow[] = epics.map((e) => {
      const ownerLabel = e.owner
        ? `${e.owner.lastName} ${e.owner.firstName}`.trim()
        : "";
      return {
        programm: e.program?.programShortcut ?? "",
        programmName: e.program?.name ?? "",
        projektKuerzel: e.project?.internalId ?? "",
        projektName: e.project?.name ?? "",
        jiraId: e.jiraId ?? null,
        name: e.name,
        typ: epicTypeLabel(e.type),
        kostentraeger: e.costCenter?.name ?? "",
        budget: toNum(e.budget),
        points: e.storyPoints ?? null,
        status: epicReleaseStatusLabel(e.releaseStatus),
        start: dateToIso(e.startDate),
        ende: dateToIso(e.endDate),
        owner: ownerLabel,
        jiraLink: e.jiraLink ?? null,
        pspElement: (e.pspElements ?? []).join(", "),
        kostenrechnungskreis: e.costAccountingCircle ?? null,
        beschreibung: e.description ?? null,
      };
    });

    const programName = isAllPrograms
      ? "Alle Programme"
      : programs.map((p) => p.name).join(", ");
    const programShortcut = isAllPrograms
      ? "ALLE"
      : programs.map((p) => p.programShortcut).join("_");

    const data: BudgetDumpData = {
      programme: programmeRows,
      projekte: projekteRows,
      kostentraeger: kostentraegerRows,
      epics: epicRows,
      years: yearColumns,
      generatedAt: new Date().toISOString(),
      programName,
      programShortcut,
    };

    if (fmt === "xlsx") {
      return generateXlsx(data, programShortcut);
    }

    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error("Budget dump error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unbekannter Fehler",
      },
      { status: 500 }
    );
  }
}

function sumNullable(a: number | null, b: number | null): number | null {
  if (a === null && b === null) return null;
  return (a ?? 0) + (b ?? 0);
}

function sumYears(
  a: Record<number, number | null>,
  b: Record<number, number | null>,
  years: number[]
): Record<number, number | null> {
  const out: Record<number, number | null> = {};
  for (const year of years) {
    out[year] = sumNullable(a[year] ?? null, b[year] ?? null);
  }
  return out;
}

// ─── XLSX generation ─────────────────────────────────────────────────────────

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
const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FF000000" } },
  left: { style: "thin", color: { argb: "FF000000" } },
  bottom: { style: "thin", color: { argb: "FF000000" } },
  right: { style: "thin", color: { argb: "FF000000" } },
};
const NUM_FORMAT = '_ * #,##0.00_ ;_ * \\-#,##0.00_ ;_ * "-"??_ ;_ @_ ';

async function generateXlsx(
  data: BudgetDumpData,
  programShortcut: string
): Promise<NextResponse> {
  const workbook = new ExcelJS.Workbook();

  buildProgrammeSheet(workbook.addWorksheet("Programme"), data.years, data.programme);
  buildProjekteSheet(workbook.addWorksheet("Projekte"), data.years, data.projekte);
  buildKostentraegerSheet(
    workbook.addWorksheet("Kostenträger"),
    data.kostentraeger
  );
  buildEpicsSheet(workbook.addWorksheet("Epics"), data.epics);

  const passThrough = new PassThrough();
  const chunks: Buffer[] = [];
  passThrough.on("data", (chunk: Buffer) => chunks.push(chunk));
  const writePromise = new Promise<Buffer>((resolve, reject) => {
    passThrough.on("end", () => resolve(Buffer.concat(chunks)));
    passThrough.on("error", reject);
  });
  await workbook.xlsx.write(passThrough);
  passThrough.end();
  const buffer = await writePromise;

  const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const uint8Array = new Uint8Array(buffer);
  return new NextResponse(uint8Array, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="KPFS_Budget-Dump_${programShortcut}_${today}.xlsx"`,
      "Content-Length": buffer.length.toString(),
    },
  });
}

/**
 * Build Programme sheet. Columns:
 *   1: Programm Kürzel
 *   2: Programm Name
 *   3: EL / FL
 *   4: Budget Total
 *   ...: Budget per year
 *   ...: Freigegebenes Budget Total
 *   ...: Freigegebenes Budget per year
 *
 * Row 1: Group titles, NO merged cells (titles only in their starting column).
 * Row 2: Column headers.
 */
function buildProgrammeSheet(
  ws: ExcelJS.Worksheet,
  years: number[],
  rows: BudgetProgrammRow[]
) {
  const keyCols = 3;
  const budgetStart = keyCols + 1;
  const freigegebenStart = keyCols + 1 + (1 + years.length);
  const totalCols = keyCols + 2 * (1 + years.length);

  const r1 = ws.getRow(1);
  r1.getCell(1).value = "Programmbudget";
  r1.getCell(budgetStart).value = "Budget";
  r1.getCell(freigegebenStart).value = "Freigegebenes Budget";
  for (let c = 1; c <= totalCols; c++) {
    const cell = r1.getCell(c);
    cell.font = { bold: true };
    cell.fill = GREY_FILL;
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: "left", vertical: "middle" };
  }
  r1.commit();

  const r2 = ws.getRow(2);
  r2.getCell(1).value = "Programm Kürzel";
  r2.getCell(2).value = "Programm Name";
  r2.getCell(3).value = "EL / FL";
  r2.getCell(budgetStart).value = "Total";
  years.forEach((y, idx) => {
    r2.getCell(budgetStart + 1 + idx).value = y;
  });
  r2.getCell(freigegebenStart).value = "Total";
  years.forEach((y, idx) => {
    r2.getCell(freigegebenStart + 1 + idx).value = y;
  });
  for (let c = 1; c <= totalCols; c++) {
    const cell = r2.getCell(c);
    cell.font = { bold: true };
    cell.fill = GREY_FILL;
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: "center", vertical: "middle" };
  }
  r2.commit();

  ws.getColumn(1).width = 18;
  ws.getColumn(2).width = 28;
  ws.getColumn(3).width = 18;
  for (let c = 4; c <= totalCols; c++) ws.getColumn(c).width = 14;

  for (const row of rows) {
    const excelRow = ws.addRow([]);
    excelRow.getCell(1).value = row.programm;
    excelRow.getCell(2).value = row.programmName;
    excelRow.getCell(3).value = row.elFl;
    excelRow.getCell(budgetStart).value = row.budgetTotal;
    years.forEach((y, idx) => {
      excelRow.getCell(budgetStart + 1 + idx).value = row.budgetByYear[y];
    });
    excelRow.getCell(freigegebenStart).value = row.approvedTotal;
    years.forEach((y, idx) => {
      excelRow.getCell(freigegebenStart + 1 + idx).value = row.approvedByYear[y];
    });

    const isTotal = row.elFl === "Total";
    excelRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      cell.border = THIN_BORDER;
      cell.fill = LIGHT_FILL;
      if (isTotal) cell.font = { bold: true };
      if (colNumber >= budgetStart) cell.numFmt = NUM_FORMAT;
    });
    excelRow.commit();
  }

  ws.views = [{ state: "frozen", xSplit: 2, ySplit: 2 }];
}

/**
 * Build Projekte sheet. Columns:
 *   1: Programm Kürzel
 *   2: Programm Name
 *   3: Projekt Kürzel
 *   4: Projekt Name
 *   5: EL / FL
 *   6: Budget Total
 *   ...: Budget per year
 *   ...: Freigegebenes Budget Total
 *   ...: Freigegebenes Budget per year
 *
 * The column set for the year blocks is the UNION of years across all
 * projects in the sheet. For each row, only the years that belong to that
 * project's program runtime are filled – cells for years outside the
 * project's runtime are left empty.
 */
function buildProjekteSheet(
  ws: ExcelJS.Worksheet,
  _yearsHint: number[],
  rows: BudgetProjektRow[]
) {
  // Compute the union of per-project year ranges (sorted ascending).
  const yearSet = new Set<number>();
  for (const row of rows) {
    for (const y of row.years) yearSet.add(y);
  }
  const years = Array.from(yearSet).sort((a, b) => a - b);

  const keyCols = 5;
  const budgetStart = keyCols + 1;
  const freigegebenStart = keyCols + 1 + (1 + years.length);
  const totalCols = keyCols + 2 * (1 + years.length);

  const r1 = ws.getRow(1);
  r1.getCell(1).value = "Projektbudget";
  r1.getCell(budgetStart).value = "Budget";
  r1.getCell(freigegebenStart).value = "Freigegebenes Budget";
  for (let c = 1; c <= totalCols; c++) {
    const cell = r1.getCell(c);
    cell.font = { bold: true };
    cell.fill = GREY_FILL;
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: "left", vertical: "middle" };
  }
  r1.commit();

  const r2 = ws.getRow(2);
  r2.getCell(1).value = "Programm Kürzel";
  r2.getCell(2).value = "Programm Name";
  r2.getCell(3).value = "Projekt Kürzel";
  r2.getCell(4).value = "Projekt Name";
  r2.getCell(5).value = "EL / FL";
  r2.getCell(budgetStart).value = "Total";
  years.forEach((y, idx) => {
    r2.getCell(budgetStart + 1 + idx).value = y;
  });
  r2.getCell(freigegebenStart).value = "Total";
  years.forEach((y, idx) => {
    r2.getCell(freigegebenStart + 1 + idx).value = y;
  });
  for (let c = 1; c <= totalCols; c++) {
    const cell = r2.getCell(c);
    cell.font = { bold: true };
    cell.fill = GREY_FILL;
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: "center", vertical: "middle" };
  }
  r2.commit();

  ws.getColumn(1).width = 18;
  ws.getColumn(2).width = 26;
  ws.getColumn(3).width = 18;
  ws.getColumn(4).width = 28;
  ws.getColumn(5).width = 18;
  for (let c = 6; c <= totalCols; c++) ws.getColumn(c).width = 14;

  for (const row of rows) {
    const rowYearSet = new Set<number>(row.years);
    const excelRow = ws.addRow([]);
    excelRow.getCell(1).value = row.programm;
    excelRow.getCell(2).value = row.programmName;
    excelRow.getCell(3).value = row.projekt;
    excelRow.getCell(4).value = row.projektName;
    excelRow.getCell(5).value = row.elFl;
    excelRow.getCell(budgetStart).value = row.budgetTotal;
    years.forEach((y, idx) => {
      // Only populate values for years that belong to this project's
      // program runtime. Years outside the project's runtime remain empty.
      if (rowYearSet.has(y)) {
        excelRow.getCell(budgetStart + 1 + idx).value = row.budgetByYear[y];
      }
    });
    excelRow.getCell(freigegebenStart).value = row.approvedTotal;
    years.forEach((y, idx) => {
      if (rowYearSet.has(y)) {
        excelRow.getCell(freigegebenStart + 1 + idx).value =
          row.approvedByYear[y];
      }
    });

    const isTotal = row.elFl === "Total";
    excelRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      cell.border = THIN_BORDER;
      cell.fill = LIGHT_FILL;
      if (isTotal) cell.font = { bold: true };
      if (colNumber >= budgetStart) cell.numFmt = NUM_FORMAT;
    });
    excelRow.commit();
  }

  ws.views = [{ state: "frozen", xSplit: 4, ySplit: 2 }];
}

function buildKostentraegerSheet(
  ws: ExcelJS.Worksheet,
  rows: BudgetKostentraegerRow[]
) {
  const headers = [
    "Programm Kürzel",
    "Programm Name",
    "Projekt Kürzel",
    "Projekt Name",
    "Kostenträger-Name",
    "Kostenträgertyp",
    "Budget",
    "Status",
    "Start",
    "Ende",
    "Owner",
    "Link auf Ablage",
    "Dienstleistungsvereinbarung",
    "Beschreibung",
  ];
  const widths = [18, 26, 18, 28, 28, 16, 14, 14, 12, 12, 26, 30, 26, 40];
  const totalCols = headers.length;

  const r1 = ws.getRow(1);
  r1.getCell(1).value = "Kostenträger";
  for (let c = 1; c <= totalCols; c++) {
    const cell = r1.getCell(c);
    cell.font = { bold: true };
    cell.fill = GREY_FILL;
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: "left", vertical: "middle" };
  }
  r1.commit();

  headers.forEach((_h, i) => {
    ws.getColumn(i + 1).width = widths[i];
  });

  const r2 = ws.getRow(2);
  headers.forEach((h, i) => {
    r2.getCell(i + 1).value = h;
  });
  r2.eachCell((cell, colNumber) => {
    cell.font = { bold: true };
    cell.fill = GREY_FILL;
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: "center", vertical: "middle" };
  });
  r2.commit();

  const budgetCol = 7;

  for (const row of rows) {
    const r = ws.addRow([
      row.programm,
      row.programmName,
      row.projektKuerzel,
      row.projektName,
      row.name,
      row.typ,
      row.budget,
      row.status,
      formatDateDe(row.start),
      formatDateDe(row.ende),
      row.owner,
      row.link,
      row.dienstleistungsvereinbarung,
      row.beschreibung,
    ]);
    r.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      cell.border = THIN_BORDER;
      cell.fill = LIGHT_FILL;
      if (colNumber === budgetCol) cell.numFmt = NUM_FORMAT;
    });
    r.commit();
  }

  ws.views = [{ state: "frozen", xSplit: 2, ySplit: 2 }];
}

function buildEpicsSheet(ws: ExcelJS.Worksheet, rows: BudgetEpicRow[]) {
  const headers = [
    "Programm Kürzel",
    "Programm Name",
    "Projekt Kürzel",
    "Projekt Name",
    "Kostenträger",
    "Jira-ID",
    "Epic Name",
    "Typ",
    "Budget",
    "Points",
    "Status",
    "Start",
    "Ende",
    "Owner",
    "Jira-Link",
    "PSP-Element",
    "Kostenrechnungskreis",
    "Beschreibung",
  ];
  const widths = [
    18, 26, 18, 28, 24, 14, 30, 22, 14, 10, 16, 12, 12, 26, 30, 22, 22, 40,
  ];
  const totalCols = headers.length;

  const r1 = ws.getRow(1);
  r1.getCell(1).value = "Epics";
  for (let c = 1; c <= totalCols; c++) {
    const cell = r1.getCell(c);
    cell.font = { bold: true };
    cell.fill = GREY_FILL;
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: "left", vertical: "middle" };
  }
  r1.commit();

  headers.forEach((_h, i) => {
    ws.getColumn(i + 1).width = widths[i];
  });

  const r2 = ws.getRow(2);
  headers.forEach((h, i) => {
    r2.getCell(i + 1).value = h;
  });
  r2.eachCell((cell, colNumber) => {
    cell.font = { bold: true };
    cell.fill = GREY_FILL;
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: "center", vertical: "middle" };
  });
  r2.commit();

  const budgetCol = 9;

  for (const row of rows) {
    const r = ws.addRow([
      row.programm,
      row.programmName,
      row.projektKuerzel,
      row.projektName,
      row.kostentraeger,
      row.jiraId,
      row.name,
      row.typ,
      row.budget,
      row.points,
      row.status,
      formatDateDe(row.start),
      formatDateDe(row.ende),
      row.owner,
      row.jiraLink,
      row.pspElement,
      row.kostenrechnungskreis,
      row.beschreibung,
    ]);
    r.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      cell.border = THIN_BORDER;
      cell.fill = LIGHT_FILL;
      if (colNumber === budgetCol) cell.numFmt = NUM_FORMAT;
    });
    r.commit();
  }

  ws.views = [{ state: "frozen", xSplit: 4, ySplit: 2 }];
}

export const GET = withApiGuard(_GET);
