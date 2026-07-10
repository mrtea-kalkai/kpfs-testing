import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { DataDumpRow, PaginatedDataDumpResponse } from "@/lib/data-dump-types";
import {
  KostenBlock,
  KostenColumn,
  KostenInterval,
  KostenuebersichtData,
  DeltaReference,
  emptyBlock,
} from "@/lib/kostenuebersicht-types";
import {
  getInternalCronSecret,
  INTERNAL_CRON_HEADER,
} from "@/lib/internal-cron-secret";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// ─── Helpers ─────────────────────────────────────────────────────────────────

const MONTH_LABELS_DE = [
  "Jan", "Feb", "Mär", "Apr", "Mai", "Jun",
  "Jul", "Aug", "Sep", "Okt", "Nov", "Dez",
];

function toNum(v: { toNumber: () => number } | null | undefined): number {
  if (v === null || v === undefined) return 0;
  try {
    const n = v.toNumber();
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

/** Build the ordered list of columns for the requested interval + period. */
function buildColumns(
  interval: KostenInterval,
  startYear: number,
  startMonth: number,
  endYear: number,
  endMonth: number,
): KostenColumn[] {
  const cols: KostenColumn[] = [];
  if (interval === "year") {
    for (let y = startYear; y <= endYear; y++) {
      cols.push({ key: String(y), label: String(y), year: y });
    }
  } else {
    let y = startYear;
    let m = startMonth;
    // Guard against runaway loops.
    let guard = 0;
    while ((y < endYear || (y === endYear && m <= endMonth)) && guard < 2000) {
      cols.push({
        key: `${y}-${String(m).padStart(2, "0")}`,
        label: `${MONTH_LABELS_DE[m - 1]} ${y}`,
        year: y,
        month: m,
      });
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
      guard += 1;
    }
  }
  return cols;
}

/** Map a year/month to the column key for the active interval. */
function colKey(interval: KostenInterval, year: number, month: number): string {
  return interval === "year"
    ? String(year)
    : `${year}-${String(month).padStart(2, "0")}`;
}

function addTo(block: KostenBlock, key: string, isIntern: boolean, value: number) {
  if (!value) return;
  block.total[key] = (block.total[key] ?? 0) + value;
  if (isIntern) {
    block.intern[key] = (block.intern[key] ?? 0) + value;
  } else {
    block.extern[key] = (block.extern[key] ?? 0) + value;
  }
}

/** Subtract two blocks column by column: result = a − b. */
function subtractBlocks(a: KostenBlock, b: KostenBlock, columnKeys: string[]): KostenBlock {
  const result = emptyBlock();
  for (const k of columnKeys) {
    result.total[k] = (a.total[k] ?? 0) - (b.total[k] ?? 0);
    result.intern[k] = (a.intern[k] ?? 0) - (b.intern[k] ?? 0);
    result.extern[k] = (a.extern[k] ?? 0) - (b.extern[k] ?? 0);
  }
  return result;
}

// ─── GET /api/reports/kostenuebersicht ───────────────────────────────────────

async function _GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);

    // ── Program / project selection ───────────────────────────────────────
    const rawProgramId = searchParams.get("programId") || "";
    const rawProjectId = searchParams.get("projectId") || "";

    let programIds: string[] = [];
    if (rawProgramId === "__all__" || rawProgramId === "") {
      const all = await prisma.program.findMany({
        where: { isActive: true },
        select: { id: true },
      });
      programIds = all.map((p) => p.id);
    } else {
      programIds = rawProgramId.split(",").filter(Boolean);
    }

    if (programIds.length === 0) {
      return NextResponse.json(
        { success: false, error: "Mindestens ein Programm muss ausgewählt werden" },
        { status: 400 },
      );
    }

    let projectIds: string[] | undefined;
    if (rawProjectId && rawProjectId !== "__all__") {
      projectIds = rawProjectId.split(",").filter(Boolean);
    }

    // ── Interval / period ─────────────────────────────────────────────────
    const interval = (searchParams.get("interval") === "month" ? "month" : "year") as KostenInterval;
    const deltaReference = (searchParams.get("deltaReference") || "budget") as DeltaReference;

    // The date window: dateFrom / dateTo in ISO (yyyy-MM-dd). If absent, we
    // derive a sensible default from the selected programs' start/end dates.
    const dateFromStr = searchParams.get("dateFrom") || "";
    const dateToStr = searchParams.get("dateTo") || "";

    // Selected Basisplanung snapshot IDs (0..n). When empty → "Aktive Basis".
    const rawBaselineIds = searchParams.get("baselineIds") || "";
    const explicitBaselineIds = rawBaselineIds.split(",").filter(Boolean);

    // ── Resolve program/project metadata ──────────────────────────────────
    const programs = await prisma.program.findMany({
      where: { id: { in: programIds } },
      select: { id: true, name: true, startDate: true, endDate: true, deadline: true },
    });
    const programNames = programs.map((p) => p.name);
    // Stichtag: with a single program selected we use its deadline. With
    // several programs the earliest deadline is used (defensive; the UI now
    // only allows a single program).
    let stichtag: string | null = null;
    for (const p of programs) {
      if (p.deadline) {
        const iso = p.deadline.toISOString().slice(0, 10);
        if (stichtag === null || iso < stichtag) stichtag = iso;
      }
    }

    // Determine period window.
    let startYear: number, startMonth: number, endYear: number, endMonth: number;
    if (dateFromStr && dateToStr) {
      const df = new Date(dateFromStr);
      const dt = new Date(dateToStr);
      startYear = df.getUTCFullYear();
      startMonth = df.getUTCMonth() + 1;
      endYear = dt.getUTCFullYear();
      endMonth = dt.getUTCMonth() + 1;
    } else {
      // Derive from programs.
      let minTime = Infinity;
      let maxTime = -Infinity;
      for (const p of programs) {
        if (p.startDate) minTime = Math.min(minTime, p.startDate.getTime());
        if (p.endDate) maxTime = Math.max(maxTime, p.endDate.getTime());
      }
      const now = new Date();
      const minDate = Number.isFinite(minTime) ? new Date(minTime) : now;
      const maxDate = Number.isFinite(maxTime) ? new Date(maxTime) : now;
      startYear = minDate.getUTCFullYear();
      startMonth = minDate.getUTCMonth() + 1;
      endYear = maxDate.getUTCFullYear();
      endMonth = maxDate.getUTCMonth() + 1;
    }

    // For year interval, we always span full years.
    if (interval === "year") {
      startMonth = 1;
      endMonth = 12;
    }

    const columns = buildColumns(interval, startYear, startMonth, endYear, endMonth);
    const columnKeys = columns.map((c) => c.key);
    const inWindow = (year: number, month: number): boolean => {
      const key = colKey(interval, year, month);
      return columnKeys.includes(key);
    };

    // ── Resolve project names ─────────────────────────────────────────────
    const projectWhere = projectIds
      ? { id: { in: projectIds } }
      : { programId: { in: programIds }, isActive: true };
    const projectsMeta = await prisma.project.findMany({
      where: projectWhere,
      select: { id: true, name: true },
    });
    const projectNames = projectsMeta.map((p) => p.name);

    // ══ 1) Budget / Freigegebenes Budget (from budgets table) ═════════════
    // period_type = "year" rows carry the yearly breakdown; service_type
    // eigenleistung = intern, fremdleistung = extern.
    const budgetRows = await prisma.budget.findMany({
      where: {
        periodType: "year",
        ...(projectIds
          ? { projectId: { in: projectIds } }
          : { programId: { in: programIds } }),
      },
      select: {
        amount: true,
        approvedAmount: true,
        serviceType: true,
        year: true,
        programId: true,
        projectId: true,
      },
    });

    const budgetBlock = emptyBlock();
    const freigBlock = emptyBlock();
    for (const b of budgetRows) {
      if (b.year == null) continue;
      // Budget yearly rows always map to the year column. For month interval,
      // we place the budget on January of that year (budgets have no month
      // granularity). This keeps yearly totals correct.
      const month = 1;
      if (!inWindow(b.year, month)) continue;
      const key = colKey(interval, b.year, month);
      const isIntern = b.serviceType === "eigenleistung";
      addTo(budgetBlock, key, isIntern, toNum(b.amount));
      addTo(freigBlock, key, isIntern, toNum(b.approvedAmount));
    }

    // ══ 2) Ist / Plan / Forecast + Basisplanung (from data-dump) ══════════
    // Call the data-dump computation IN-PROCESS (no HTTP roundtrip — the
    // preview server is only reachable via the proxy, so an outbound fetch
    // to its own public URL fails with "fetch failed").
    const { dataDumpGetInternal } = await import(
      "@/app/api/reports/data-dump/route"
    );
    const syntheticBase =
      (process.env.MPS_APP_URL || process.env.NEXTAUTH_URL || "http://localhost")
        .trim()
        .replace(/\/$/, "");

    // Fetch current planning ("Aktuelle Planung") rows → Ist + Plan + Forecast.
    // We request all rows in one shot via allRows=1.
    async function fetchDump(extraParams: Record<string, string>): Promise<DataDumpRow[]> {
      const params = new URLSearchParams({
        programId: programIds.join(","),
        allRows: "1",
        ...extraParams,
      });
      if (projectIds && projectIds.length > 0) {
        params.set("projectId", projectIds.join(","));
      }
      const url = `${syntheticBase}/api/reports/data-dump?${params.toString()}`;
      const req = new NextRequest(url, {
        method: "GET",
        headers: { [INTERNAL_CRON_HEADER]: getInternalCronSecret() },
      });
      const res = await dataDumpGetInternal(req);
      if (!res.ok) {
        let detail = "";
        try {
          detail = await res.text();
        } catch {
          /* ignore */
        }
        throw new Error(
          `data-dump returned HTTP ${res.status}${detail ? `: ${detail.slice(0, 200)}` : ""}`,
        );
      }
      const json: PaginatedDataDumpResponse = await res.json();
      if (!json.success) throw new Error(json.error || "data-dump error");
      return json.data;
    }

    const currentRows = await fetchDump({});

    const istBlock = emptyBlock();
    const planBlock = emptyBlock();
    const forecastBlock = emptyBlock();

    for (const row of currentRows) {
      // Only "Aktuelle Planung" rows represent the live forecast.
      if (row.planungsversion !== "Aktuelle Planung") continue;
      if (!inWindow(row.jahr, row.monat)) continue;
      const key = colKey(interval, row.jahr, row.monat);
      const isIntern = row.el_fl === "Eigenleistung";

      const ist = row.kostenIst ?? 0;
      const plan = row.kostenPlan ?? 0;
      // Forecast = Ist + Plan (live current-planning total).
      const total = row.kostenTotal ?? (ist + plan);

      if (ist) addTo(istBlock, key, isIntern, ist);
      if (plan) addTo(planBlock, key, isIntern, plan);
      if (total) addTo(forecastBlock, key, isIntern, total);
    }

    // ══ 3) Basisplanung ═══════════════════════════════════════════════════
    // If explicit baseline IDs are provided (single-project case), use those
    // snapshot rows. Otherwise use the active baseline of the selected
    // projects ("Aktive Basis").
    const basisplanungBlock = emptyBlock();
    let basisplanungLabel = "Aktive Basis";

    let baselineIdsToUse: string[] = [];
    if (explicitBaselineIds.length > 0) {
      baselineIdsToUse = explicitBaselineIds;
      const chosen = await prisma.basisplanung.findMany({
        where: { id: { in: explicitBaselineIds } },
        select: { number: true, baselineType: true, name: true },
      });
      basisplanungLabel = chosen
        .map((c) => `${c.number} – ${c.baselineType === "pi" ? "PI" : "Projekt"} – ${c.name}`)
        .join(", ") || "Basisplanung";
    } else {
      // Active baselines of the selected projects/programs.
      const activeBaselines = await prisma.basisplanung.findMany({
        where: {
          isActive: true,
          ...(projectIds
            ? { projectId: { in: projectIds } }
            : { programId: { in: programIds } }),
        },
        select: { id: true },
      });
      baselineIdsToUse = activeBaselines.map((b) => b.id);
    }

    if (baselineIdsToUse.length > 0) {
      // Read snapshot rows directly (they already carry jahr/monat/el_fl/kostenTotal).
      const snapshotRows = await prisma.basisplanungDataDumpRow.findMany({
        where: { basisplanungId: { in: baselineIdsToUse } },
        select: {
          jahr: true,
          monat: true,
          el_fl: true,
          kostenTotal: true,
        },
      });
      for (const r of snapshotRows) {
        if (!inWindow(r.jahr, r.monat)) continue;
        const key = colKey(interval, r.jahr, r.monat);
        const isIntern = r.el_fl === "Eigenleistung";
        const val = toNum(r.kostenTotal);
        if (val) addTo(basisplanungBlock, key, isIntern, val);
      }
    }

    // ══ 4) Delta = Referenz − Forecast ════════════════════════════════════
    let referenceBlock: KostenBlock;
    if (deltaReference === "freigegebenes_budget") {
      referenceBlock = freigBlock;
    } else if (deltaReference === "basisplanung") {
      referenceBlock = basisplanungBlock;
    } else {
      referenceBlock = budgetBlock;
    }
    const deltaBlock = subtractBlocks(referenceBlock, forecastBlock, columnKeys);

    const payload: KostenuebersichtData = {
      columns,
      blocks: {
        budget: budgetBlock,
        freigegebenes_budget: freigBlock,
        basisplanung: basisplanungBlock,
        istkosten: istBlock,
        plankosten: planBlock,
        forecast: forecastBlock,
        delta: deltaBlock,
      },
      meta: {
        generatedAt: new Date().toISOString(),
        deltaReference,
        interval,
        basisplanungLabel,
        programNames,
        projectNames,
        stichtag,
      },
    };

    return NextResponse.json({ success: true, data: payload });
  } catch (error) {
    console.error("Kostenübersicht Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unbekannter Fehler",
      },
      { status: 500 },
    );
  }
}

export const GET = withApiGuard(_GET);
