/**
 * Server-side reimplementation of the three "Daten aktualisieren" buttons
 * from the dashboard tabs:
 *   - projects     -> recalculate forecast + Ist-Cost snapshot per project
 *   - cost-centers -> recalculate Ist-Cost snapshot per cost center
 *   - epics        -> recalculate Ist-Cost snapshot per epic
 *
 * These functions are called BOTH by:
 *   - the API endpoints under /api/cron/jobs/[jobType]/run, used by the
 *     devtools page "Jetzt ausführen" button, AND
 *   - the in-process scheduler in lib/cron-scheduler.ts that fires based
 *     on the per-job cron expression.
 */

import { prisma } from "@/lib/prisma";
import {
  getInternalCronSecret,
  INTERNAL_CRON_HEADER,
} from "@/lib/internal-cron-secret";

export type CronJobType = "projects" | "cost-centers" | "epics";

export const CRON_JOB_TYPES: CronJobType[] = [
  "projects",
  "cost-centers",
  "epics",
];

export const CRON_JOB_LABELS: Record<CronJobType, string> = {
  projects: "Projekte – Forecast & Ist-Kosten",
  "cost-centers": "Kostenträger – Ist-Kosten",
  epics: "Epics – Ist-Kosten",
};

export const CRON_JOB_DESCRIPTIONS: Record<CronJobType, string> = {
  projects:
    "Berechnet für alle Projekte den Forecast (Ist bis Stichtag + Plan nach Stichtag) und persistiert einen aktualisierten Budgetverbrauch-Snapshot. Entspricht dem Button „Daten aktualisieren“ im Dashboard-Tab Projekte.",
  "cost-centers":
    "Aggregiert die Ist-Kosten aller aktiven Kostenträger entlang der Kette PSP-Element → Epic → Kostenträger und persistiert den Budgetverbrauch-Snapshot. Entspricht dem Button „Daten aktualisieren“ im Dashboard-Tab Kostenträger.",
  epics:
    "Aggregiert die Ist-Kosten aller aktiven Epics aus deren PSP-Elementen und persistiert den Budgetverbrauch-Snapshot. Entspricht dem Button „Daten aktualisieren“ im Dashboard-Tab Epics.",
};

export interface CronRunResult {
  jobType: CronJobType;
  startedAt: Date;
  finishedAt: Date;
  durationMs: number;
  success: boolean;
  message: string;
  /** counts of processed / succeeded / failed entities */
  processed: number;
  succeeded: number;
  failed: number;
  errors: string[];
}

// ---------------------------------------------------------------------------
// Shared helpers (mirroring lib/forecast-aggregation.ts on the client)
// ---------------------------------------------------------------------------

interface DataDumpRow {
  jahr: number;
  monat: number | null;
  tag: number | null;
  // The data-dump endpoint can emit `psp` as a string OR a number
  // (legacy `numOrKeep` for Sachmittel rows). Accept both so the filter
  // below doesn't crash on .trim() / Set.has().
  psp?: string | number | null;
  kostenIst: number | null;
  kostenPlan: number | null;
  // Cost type used to split the breakdown into Personal / Sachmittel.
  kostentyp?: "Personal" | "Sachmittel" | string | null;
}

interface PaginatedDataDumpResponse {
  success: boolean;
  data: DataDumpRow[];
  error?: string;
}

function stichtagToTime(stichtagStr: string | Date | null | undefined): number | null {
  if (!stichtagStr) return null;
  const parsed = typeof stichtagStr === "string" ? new Date(stichtagStr) : stichtagStr;
  if (Number.isNaN(parsed.getTime())) return null;
  return Date.UTC(
    parsed.getUTCFullYear(),
    parsed.getUTCMonth(),
    parsed.getUTCDate()
  );
}

function rowTime(row: DataDumpRow): number {
  return Date.UTC(row.jahr, (row.monat || 1) - 1, row.tag || 1);
}

function aggregateIstAndPlan(
  rows: DataDumpRow[],
  stichtagTime: number | null,
  pspFilter?: Set<string>
): { kostenIstTotal: number; kostenPlanTotal: number } {
  let kostenIstTotal = 0;
  let kostenPlanTotal = 0;
  for (const r of rows) {
    if (pspFilter && pspFilter.size > 0) {
      // Coerce to string defensively: the data-dump endpoint may emit a
      // numeric PSP for Sachmittel rows (legacy `numOrKeep`). Calling
      // .trim() directly on a number would throw at runtime.
      const psp = r.psp == null ? "" : String(r.psp).trim();
      if (!pspFilter.has(psp)) continue;
    }
    const t = rowTime(r);
    if (typeof r.kostenIst === "number" && r.kostenIst !== 0) {
      if (stichtagTime === null || t <= stichtagTime) {
        kostenIstTotal += r.kostenIst;
      }
    }
    if (typeof r.kostenPlan === "number" && r.kostenPlan !== 0) {
      if (stichtagTime === null || t > stichtagTime) {
        kostenPlanTotal += r.kostenPlan;
      }
    }
  }
  return { kostenIstTotal, kostenPlanTotal };
}

/**
 * Split Ist (<= Stichtag) and Plan (> Stichtag) by `kostentyp` into the four
 * components needed by the Personal- vs. Sachkosten chart. Mirrors
 * aggregateIstByKostentyp / aggregatePlanByKostentyp from
 * lib/forecast-aggregation.ts.
 */
function aggregateByKostentyp(
  rows: DataDumpRow[],
  stichtagTime: number | null
): {
  istCostsPersonal: number;
  istCostsSachmittel: number;
  planCostsPersonal: number;
  planCostsSachmittel: number;
} {
  let istCostsPersonal = 0;
  let istCostsSachmittel = 0;
  let planCostsPersonal = 0;
  let planCostsSachmittel = 0;

  for (const r of rows) {
    const t = rowTime(r);
    if (typeof r.kostenIst === "number" && r.kostenIst !== 0) {
      if (stichtagTime === null || t <= stichtagTime) {
        if (r.kostentyp === "Personal") istCostsPersonal += r.kostenIst;
        else if (r.kostentyp === "Sachmittel") istCostsSachmittel += r.kostenIst;
      }
    }
    if (typeof r.kostenPlan === "number" && r.kostenPlan !== 0) {
      if (stichtagTime === null || t > stichtagTime) {
        if (r.kostentyp === "Personal") planCostsPersonal += r.kostenPlan;
        else if (r.kostentyp === "Sachmittel")
          planCostsSachmittel += r.kostenPlan;
      }
    }
  }

  return {
    istCostsPersonal,
    istCostsSachmittel,
    planCostsPersonal,
    planCostsSachmittel,
  };
}

/**
 * Fetch all data-dump rows for a given (programId[, projectId]) in a SINGLE
 * request (`allRows=1`). Invokes the data-dump route handler DIRECTLY
 * in-process — no HTTP, no
 * loopback, no proxy. This is robust against arbitrary dev-server ports
 * and platform proxy quirks.
 */
async function fetchAllDataDumpRows(
  params: { programId: string; projectId?: string }
): Promise<DataDumpRow[]> {
  // Dynamic import to avoid pulling the (large) data-dump route into the
  // module graph at scheduler boot time.
  const { dataDumpGetInternal } = await import(
    "@/app/api/reports/data-dump/route"
  );
  const { NextRequest } = await import("next/server");

  const all: DataDumpRow[] = [];
  // Use the public app URL as the base for the synthetic NextRequest — the
  // handler reads `programId` etc. via `new URL(request.url).searchParams`,
  // so the host doesn't matter, but it has to parse as an absolute URL.
  const base =
    (process.env.MPS_APP_URL || process.env.NEXTAUTH_URL || "http://localhost")
      .trim()
      .replace(/\/$/, "");

  // Single-shot fetch (`allRows=1`): the data-dump route rebuilds the ENTIRE
  // program on every call, so paginating page-by-page would repeat that
  // heavy computation once per page. We instead ask for every row in one
  // request, running the expensive build exactly once per call.
  const qs = new URLSearchParams({
    programId: params.programId,
    planungsversion: "Forecast",
    allRows: "1",
  });
  if (params.projectId) qs.set("projectId", params.projectId);
  const url = `${base}/api/reports/data-dump?${qs}`;
  const req = new NextRequest(url, {
    method: "GET",
    headers: { [INTERNAL_CRON_HEADER]: getInternalCronSecret() },
  });
  const resp = await dataDumpGetInternal(req);
  if (!resp.ok) {
    let detail = "";
    try {
      detail = await resp.text();
    } catch {
      /* ignore */
    }
    throw new Error(
      `data-dump returned HTTP ${resp.status}${detail ? `: ${detail.slice(0, 200)}` : ""}`
    );
  }
  const data = (await resp.json()) as PaginatedDataDumpResponse;
  if (!data.success) {
    throw new Error(data.error || "data-dump returned success=false");
  }
  all.push(...data.data);
  return all;
}

/**
 * Per-run cache of the full program dump, keyed by programId. The
 * cost-centers and epics jobs all filter the SAME program-wide rows by
 * their PSP set, so we only ever need to build each program once per run.
 * The cache is scoped to a single job invocation (passed explicitly) so it
 * never leaks stale data between runs.
 */
type ProgramRowsCache = Map<string, Promise<DataDumpRow[]>>;

function newProgramRowsCache(): ProgramRowsCache {
  return new Map();
}

function fetchProgramRowsCached(
  cache: ProgramRowsCache,
  programId: string
): Promise<DataDumpRow[]> {
  const existing = cache.get(programId);
  if (existing) return existing;
  const p = fetchAllDataDumpRows({ programId });
  cache.set(programId, p);
  return p;
}

// ---------------------------------------------------------------------------
// JOB 1: projects
// ---------------------------------------------------------------------------

async function runProjectsJob(): Promise<Omit<CronRunResult, "jobType" | "startedAt" | "finishedAt" | "durationMs">> {

  const projects = await prisma.project.findMany({
    include: {
      program: { select: { id: true, deadline: true } },
    },
  });

  let succeeded = 0;
  let failed = 0;
  const errors: string[] = [];

  for (const project of projects) {
    if (!project.program) {
      failed += 1;
      errors.push(`Projekt ${project.name}: kein Programm zugewiesen`);
      continue;
    }
    try {
      const rows = await fetchAllDataDumpRows({
        programId: project.program.id,
        projectId: project.id,
      });
      const stichtagTime = stichtagToTime(project.program.deadline);
      const { kostenIstTotal, kostenPlanTotal } = aggregateIstAndPlan(
        rows,
        stichtagTime
      );
      const totalForecast = kostenIstTotal + kostenPlanTotal;

      await prisma.project.update({
        where: { id: project.id },
        data: {
          cachedPlanCosts: totalForecast,
          planCostsUpdatedAt: new Date(),
        },
      });

      // Persist the Personal/Sachmittel breakdown of both Ist (<= Stichtag)
      // and Plan (> Stichtag), so the dashboard's Personal- vs. Sachkosten
      // chart stays in sync when the refresh runs via cron (not only via the
      // Projekte-Tab button). Mirrors the plan-/ist-costs-breakdown API calls
      // the frontend makes.
      const {
        istCostsPersonal,
        istCostsSachmittel,
        planCostsPersonal,
        planCostsSachmittel,
      } = aggregateByKostentyp(rows, stichtagTime);

      const existingPlanBreakdown =
        await prisma.projectPlanCostsBreakdown.findFirst({
          where: { projectId: project.id },
          select: { id: true },
        });
      if (existingPlanBreakdown) {
        await prisma.projectPlanCostsBreakdown.update({
          where: { id: existingPlanBreakdown.id },
          data: {
            planCostsPersonal,
            planCostsSachmittel,
            programDeadline: project.program.deadline ?? null,
            calculatedAt: new Date(),
          },
        });
      } else {
        await prisma.projectPlanCostsBreakdown.create({
          data: {
            projectId: project.id,
            planCostsPersonal,
            planCostsSachmittel,
            programDeadline: project.program.deadline ?? null,
          },
        });
      }

      const existingIstBreakdown =
        await prisma.projectIstCostsBreakdown.findFirst({
          where: { projectId: project.id },
          select: { id: true },
        });
      if (existingIstBreakdown) {
        await prisma.projectIstCostsBreakdown.update({
          where: { id: existingIstBreakdown.id },
          data: {
            istCostsPersonal,
            istCostsSachmittel,
            programDeadline: project.program.deadline ?? null,
            calculatedAt: new Date(),
          },
        });
      } else {
        await prisma.projectIstCostsBreakdown.create({
          data: {
            projectId: project.id,
            istCostsPersonal,
            istCostsSachmittel,
            programDeadline: project.program.deadline ?? null,
          },
        });
      }

      const projectBudgetNum = project.budget?.toNumber() ?? null;
      const budgetReference =
        projectBudgetNum && projectBudgetNum > 0 ? projectBudgetNum : null;
      // Mirror the dashboard "Daten aktualisieren" button exactly: the
      // Budgetverbrauch snapshot is ALWAYS persisted as a numeric value
      // (min 0), never null. Fehlt eine Bezugsgrösse (Budget = 0/nicht
      // gesetzt), wird 0 % persistiert, damit die Tabelle "0 %" statt "—"
      // anzeigt.
      const budgetUsage =
        budgetReference !== null
          ? (kostenIstTotal / budgetReference) * 100
          : 0;

      const existing = await prisma.projectActualCostsSnapshot.findFirst({
        where: { projectId: project.id },
        select: { id: true },
      });
      if (existing) {
        await prisma.projectActualCostsSnapshot.update({
          where: { id: existing.id },
          data: {
            actualCostsToDeadline: kostenIstTotal,
            programDeadline: project.program.deadline ?? null,
            budgetReference,
            budgetUsage,
            calculatedAt: new Date(),
          },
        });
      } else {
        await prisma.projectActualCostsSnapshot.create({
          data: {
            projectId: project.id,
            actualCostsToDeadline: kostenIstTotal,
            programDeadline: project.program.deadline ?? null,
            budgetReference,
            budgetUsage,
          },
        });
      }
      succeeded += 1;
    } catch (err) {
      failed += 1;
      errors.push(
        `Projekt ${project.name}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  return {
    success: failed === 0,
    message:
      failed === 0
        ? `Alle ${succeeded} Projekt-Forecasts wurden aktualisiert.`
        : `${succeeded} Projekte aktualisiert, ${failed} Fehler.`,
    processed: projects.length,
    succeeded,
    failed,
    errors,
  };
}

// ---------------------------------------------------------------------------
// JOB 2: cost centers (only freigegeben — same filter as dashboard)
// ---------------------------------------------------------------------------

async function runCostCentersJob(): Promise<Omit<CronRunResult, "jobType" | "startedAt" | "finishedAt" | "durationMs">> {

  // Mirror the dashboard Kostenträger-Tab exactly: it processes ALL active
  // cost centers (is_active = TRUE), regardless of approval status
  // (freigegeben / offen / abgeschlossen), because the default status filter
  // selects all statuses. The PSP union per cost center is built from its
  // ACTIVE epics only (isActive: true) — the same chain the dashboard API
  // uses (PSP-Element → Epic → CostCenter).
  const costCenters = await prisma.costCenter.findMany({
    where: { isActive: true },
    include: {
      program: { select: { id: true, deadline: true } },
      epics: {
        where: { isActive: true },
        select: { pspElements: true },
      },
    },
  });

  let succeeded = 0;
  let failed = 0;
  const errors: string[] = [];
  const programRows = newProgramRowsCache();

  for (const cc of costCenters) {
    if (!cc.program) {
      failed += 1;
      errors.push(`Kostenträger ${cc.name}: kein Programm zugewiesen`);
      continue;
    }
    try {
      const pspSet = new Set<string>();
      for (const epic of cc.epics) {
        for (const psp of epic.pspElements) pspSet.add(psp);
      }

      const budgetNum = cc.budget?.toNumber() ?? null;
      const budgetReference = budgetNum && budgetNum > 0 ? budgetNum : null;

      let kostenIstTotal = 0;
      if (pspSet.size > 0) {
        // Reuse the program-wide dump across all cost centers of the same
        // program — the heavy build runs once per program, not once per
        // cost center.
        const rows = await fetchProgramRowsCached(programRows, cc.program.id);
        const stichtagTime = stichtagToTime(cc.program.deadline);
        const agg = aggregateIstAndPlan(rows, stichtagTime, pspSet);
        kostenIstTotal = agg.kostenIstTotal;
      }

      const budgetUsage =
        budgetReference !== null && budgetReference > 0
          ? (kostenIstTotal / budgetReference) * 100
          : 0;

      const existing = await prisma.costCenterActualCostsSnapshot.findFirst({
        where: { costCenterId: cc.id },
        select: { id: true },
      });
      if (existing) {
        await prisma.costCenterActualCostsSnapshot.update({
          where: { id: existing.id },
          data: {
            actualCostsToDeadline: kostenIstTotal,
            programDeadline: cc.program.deadline ?? null,
            budgetReference,
            budgetUsage,
            calculatedAt: new Date(),
          },
        });
      } else {
        await prisma.costCenterActualCostsSnapshot.create({
          data: {
            costCenterId: cc.id,
            actualCostsToDeadline: kostenIstTotal,
            programDeadline: cc.program.deadline ?? null,
            budgetReference,
            budgetUsage,
          },
        });
      }
      succeeded += 1;
    } catch (err) {
      failed += 1;
      errors.push(
        `Kostenträger ${cc.name}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  return {
    success: failed === 0,
    message:
      failed === 0
        ? `Alle ${succeeded} Kostenträger-Snapshots wurden aktualisiert.`
        : `${succeeded} Kostenträger aktualisiert, ${failed} Fehler.`,
    processed: costCenters.length,
    succeeded,
    failed,
    errors,
  };
}

// ---------------------------------------------------------------------------
// JOB 3: epics (only releaseStatus = implementing — same filter as dashboard)
// ---------------------------------------------------------------------------

async function runEpicsJob(): Promise<Omit<CronRunResult, "jobType" | "startedAt" | "finishedAt" | "durationMs">> {

  // Mirror the dashboard Epics-Tab exactly: it processes ALL active epics
  // (isActive: true), regardless of release status (backlog / implementing /
  // done), because the default status filter selects all statuses.
  const epics = await prisma.epic.findMany({
    where: { isActive: true },
    include: {
      program: { select: { id: true, deadline: true } },
    },
  });

  let succeeded = 0;
  let failed = 0;
  const errors: string[] = [];
  const programRows = newProgramRowsCache();

  for (const epic of epics) {
    if (!epic.program) {
      failed += 1;
      errors.push(`Epic ${epic.name}: kein Programm zugewiesen`);
      continue;
    }
    try {
      const pspSet = new Set<string>(epic.pspElements);
      const budgetNum = epic.budget?.toNumber() ?? null;
      const budgetReference = budgetNum && budgetNum > 0 ? budgetNum : null;

      let kostenIstTotal = 0;
      if (pspSet.size > 0) {
        // Reuse the program-wide dump across all epics of the same program.
        const rows = await fetchProgramRowsCached(programRows, epic.program.id);
        const stichtagTime = stichtagToTime(epic.program.deadline);
        const agg = aggregateIstAndPlan(rows, stichtagTime, pspSet);
        kostenIstTotal = agg.kostenIstTotal;
      }

      const budgetUsage =
        budgetReference !== null && budgetReference > 0
          ? (kostenIstTotal / budgetReference) * 100
          : 0;

      const existing = await prisma.epicActualCostsSnapshot.findFirst({
        where: { epicId: epic.id },
        select: { id: true },
      });
      if (existing) {
        await prisma.epicActualCostsSnapshot.update({
          where: { id: existing.id },
          data: {
            actualCostsToDeadline: kostenIstTotal,
            programDeadline: epic.program.deadline ?? null,
            budgetReference,
            budgetUsage,
            calculatedAt: new Date(),
          },
        });
      } else {
        await prisma.epicActualCostsSnapshot.create({
          data: {
            epicId: epic.id,
            actualCostsToDeadline: kostenIstTotal,
            programDeadline: epic.program.deadline ?? null,
            budgetReference,
            budgetUsage,
          },
        });
      }
      succeeded += 1;
    } catch (err) {
      failed += 1;
      errors.push(
        `Epic ${epic.name}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  return {
    success: failed === 0,
    message:
      failed === 0
        ? `Alle ${succeeded} Epic-Snapshots wurden aktualisiert.`
        : `${succeeded} Epics aktualisiert, ${failed} Fehler.`,
    processed: epics.length,
    succeeded,
    failed,
    errors,
  };
}

// ---------------------------------------------------------------------------
// Dispatch + persistence of the run result
// ---------------------------------------------------------------------------

const inFlight = new Set<CronJobType>();

/**
 * Execute one job (regardless of whether the trigger is the scheduler or
 * the manual "Jetzt ausführen" button) and persist the outcome to the
 * cron_jobs row. Prevents the same job from running twice concurrently.
 */
export async function runCronJob(jobType: CronJobType): Promise<CronRunResult> {
  if (inFlight.has(jobType)) {
    throw new Error(`Cron-Job "${jobType}" läuft bereits.`);
  }
  inFlight.add(jobType);

  const startedAt = new Date();

  // Mark as running in the DB so the UI can show a spinner.
  await prisma.cronJob.upsert({
    where: { jobType },
    update: {
      lastRunStatus: "running",
      lastRunAt: startedAt,
      lastRunMessage: null,
    },
    create: {
      jobType,
      enabled: false,
      schedule: "0 3 * * *",
      lastRunStatus: "running",
      lastRunAt: startedAt,
    },
  });

  try {
    let outcome: Awaited<ReturnType<typeof runProjectsJob>>;
    if (jobType === "projects") outcome = await runProjectsJob();
    else if (jobType === "cost-centers") outcome = await runCostCentersJob();
    else outcome = await runEpicsJob();

    const finishedAt = new Date();
    const durationMs = finishedAt.getTime() - startedAt.getTime();

    // When the job failed, surface the first concrete error(s) in the
    // persisted message so the devtools UI / response shows WHY it failed.
    let persistedMessage = outcome.message;
    if (!outcome.success && outcome.errors.length > 0) {
      const sample = outcome.errors.slice(0, 3).join(" | ");
      persistedMessage = `${outcome.message} Erste Fehler: ${sample}`;
    }

    await prisma.cronJob.update({
      where: { jobType },
      data: {
        lastRunAt: finishedAt,
        lastRunStatus: outcome.success ? "success" : "error",
        lastRunMessage: persistedMessage,
        lastRunDurationMs: durationMs,
      },
    });

    return {
      jobType,
      startedAt,
      finishedAt,
      durationMs,
      ...outcome,
      message: persistedMessage,
    };
  } catch (err) {
    const finishedAt = new Date();
    const durationMs = finishedAt.getTime() - startedAt.getTime();
    const message = err instanceof Error ? err.message : String(err);
    await prisma.cronJob.update({
      where: { jobType },
      data: {
        lastRunAt: finishedAt,
        lastRunStatus: "error",
        lastRunMessage: message,
        lastRunDurationMs: durationMs,
      },
    });
    return {
      jobType,
      startedAt,
      finishedAt,
      durationMs,
      success: false,
      message,
      processed: 0,
      succeeded: 0,
      failed: 0,
      errors: [message],
    };
  } finally {
    inFlight.delete(jobType);
  }
}

export function isCronJobType(s: string): s is CronJobType {
  return (CRON_JOB_TYPES as string[]).includes(s);
}

// ---------------------------------------------------------------------------
// Combined run: executes all three jobs sequentially as a single logical
// unit. Status / last-run info is persisted on the singleton CronSettings
// row instead of the per-job CronJob rows (which still get their own
// status as side effect, because runCronJob() updates them).
// ---------------------------------------------------------------------------

let combinedInFlight = false;

export interface CombinedRunResult {
  startedAt: Date;
  finishedAt: Date;
  durationMs: number;
  success: boolean;
  message: string;
  perJob: CronRunResult[];
}

async function ensureCronSettings() {
  return prisma.cronSettings.upsert({
    where: { singleton: true },
    update: {},
    create: { singleton: true },
  });
}

export async function getCronSettings() {
  return ensureCronSettings();
}

export async function runCombinedJob(): Promise<CombinedRunResult> {
  if (combinedInFlight) {
    throw new Error("Der Sammeljob läuft bereits.");
  }
  combinedInFlight = true;
  const startedAt = new Date();

  await prisma.cronSettings.upsert({
    where: { singleton: true },
    update: {
      combinedLastRunStatus: "running",
      combinedLastRunAt: startedAt,
      combinedLastRunMessage: null,
    },
    create: {
      singleton: true,
      combinedLastRunStatus: "running",
      combinedLastRunAt: startedAt,
    },
  });

  const perJob: CronRunResult[] = [];
  try {
    for (const jobType of CRON_JOB_TYPES) {
      // runCronJob persists its own per-job status and serialises
      // concurrent invocations on the same jobType for us.
      const result = await runCronJob(jobType);
      perJob.push(result);
    }

    const finishedAt = new Date();
    const durationMs = finishedAt.getTime() - startedAt.getTime();
    const allOk = perJob.every((r) => r.success);
    const message = allOk
      ? `Alle drei Jobs wurden erfolgreich ausgeführt (${perJob
          .map((r) => `${CRON_JOB_LABELS[r.jobType]}: ${r.succeeded}/${r.processed}`)
          .join("; ")}).`
      : `Sammellauf mit Fehlern beendet: ${perJob
          .filter((r) => !r.success)
          .map((r) => CRON_JOB_LABELS[r.jobType])
          .join(", ")}.`;

    await prisma.cronSettings.update({
      where: { singleton: true },
      data: {
        combinedLastRunAt: finishedAt,
        combinedLastRunStatus: allOk ? "success" : "error",
        combinedLastRunMessage: message,
        combinedLastRunDurationMs: durationMs,
      },
    });

    return {
      startedAt,
      finishedAt,
      durationMs,
      success: allOk,
      message,
      perJob,
    };
  } catch (err) {
    const finishedAt = new Date();
    const durationMs = finishedAt.getTime() - startedAt.getTime();
    const message = err instanceof Error ? err.message : String(err);
    await prisma.cronSettings.update({
      where: { singleton: true },
      data: {
        combinedLastRunAt: finishedAt,
        combinedLastRunStatus: "error",
        combinedLastRunMessage: message,
        combinedLastRunDurationMs: durationMs,
      },
    });
    return {
      startedAt,
      finishedAt,
      durationMs,
      success: false,
      message,
      perJob,
    };
  } finally {
    combinedInFlight = false;
  }
}
