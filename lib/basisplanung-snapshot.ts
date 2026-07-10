/**
 * Basisplanung snapshot helper
 *
 * When a Basisplanung is created we need to freeze a copy of what the
 * Steuerung/Berichte → Planung tab would show for that Programm/Projekt
 * (and the PI's date window when the Basisplanung is PI-scoped). This
 * snapshot is then written into the `basisplanung_data_dump_rows` table,
 * one row per XLSX row of the data-dump, so the Basisplanung becomes an
 * immutable point-in-time export.
 *
 * The Planung tab loads the same data through `/api/reports/data-dump`.
 * Rather than re-implement its 2000+ lines of row-building logic, this
 * helper calls `dataDumpGetInternal` directly in-process — same Node
 * process, no HTTP — using the per-process internal-cron secret header
 * (see lib/internal-cron-secret.ts). The session/permission guard inside
 * `withApiGuard` short-circuits when that header is present and matches.
 */

import { NextRequest } from "next/server";
import {
  INTERNAL_CRON_HEADER,
  getInternalCronSecret,
} from "@/lib/internal-cron-secret";
import { prisma } from "@/lib/prisma";
import type { DataDumpRow } from "@/lib/data-dump-types";

interface PaginatedDataDumpResponse {
  success: boolean;
  data: DataDumpRow[];
  meta: {
    page: number;
    pageSize: number;
    totalCount: number;
    totalPages: number;
  };
  error?: string;
}

export interface SnapshotResult {
  rowCount: number;
}

/**
 * Format the snapshot row's `planungsversion` column. The data-dump's own
 * `planungsversion` is always "Forecast" for the rows the Planung tab
 * returns; we overwrite it on snapshot to a label that's unambiguous
 * when these rows are later exported (e.g. "Basisplanung 3" for the 3rd
 * basisplanung of the project) so a single XLSX dump can carry rows
 * from multiple basisplanungen side-by-side without collision.
 */
function formatPlanungsversionLabel(number: number): string {
  return `Basisplanung ${number}`;
}

/**
 * Fetch ALL data-dump rows for a given (program, project, optional date
 * window) by paginating through the data-dump endpoint in-process. The
 * filters chosen match the default state of the Planung tab (kostentyp =
 * both, planungsversion = Forecast) — only the program/project and PI
 * date-window filters come from the Basisplanung itself.
 */
async function fetchAllDataDumpRows(
  programId: string,
  projectId: string,
  dateRange: { dateFrom?: string; dateTo?: string } = {},
): Promise<DataDumpRow[]> {
  // Dynamic import: the data-dump module is huge and pulling it into the
  // module graph at boot is wasteful for the common case (we only need it
  // when a Basisplanung is created).
  const { dataDumpGetInternal } = await import(
    "@/app/api/reports/data-dump/route"
  );

  const pageSize = 100;
  let page = 1;
  let totalPages = 1;
  const all: DataDumpRow[] = [];

  // The host portion of the synthetic URL doesn't matter — only the
  // searchParams are read — but the URL must parse as absolute.
  const base =
    (process.env.MPS_APP_URL || process.env.NEXTAUTH_URL || "http://localhost")
      .trim()
      .replace(/\/$/, "");

  do {
    const qs = new URLSearchParams({
      programId,
      projectId,
      // Match the Planung tab's default state: both kostentypen
      // (kostentyp omitted = "all" → Personal + Sachmittel) and Forecast
      // only.
      planungsversion: "Forecast",
      page: String(page),
      pageSize: String(pageSize),
    });
    if (dateRange.dateFrom) qs.set("dateFrom", dateRange.dateFrom);
    if (dateRange.dateTo) qs.set("dateTo", dateRange.dateTo);

    const url = `${base}/api/reports/data-dump?${qs.toString()}`;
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
        `data-dump returned HTTP ${resp.status}${detail ? `: ${detail.slice(0, 200)}` : ""}`,
      );
    }
    const body = (await resp.json()) as PaginatedDataDumpResponse;
    if (!body.success) {
      throw new Error(body.error || "data-dump returned success=false");
    }
    all.push(...body.data);
    totalPages = body.meta.totalPages || 1;
    page += 1;
  } while (page <= totalPages);

  return all;
}

/**
 * Convert an arbitrary scalar (string | number | null) coming out of the
 * data-dump into a safe string for storage. The schema's columns are
 * `String?` (for IDs / names / numerics that the data-dump emits as
 * numbers) or `Decimal?` (for the cost columns). This helper keeps
 * nullability semantics intact.
 */
function toStr(v: string | number | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  return String(v);
}

/**
 * Convert a numeric value to a Prisma.Decimal-friendly scalar. Decimals
 * are accepted as numbers or strings in the input shape; we just forward
 * the value through and rely on Prisma to coerce.
 */
function toDec(v: number | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== "number" || !isFinite(v)) return null;
  return v;
}

/**
 * Capture and persist the data-dump snapshot rows for a freshly-created
 * Basisplanung. The cascade-delete on `basisplanung_id` means we never
 * have to clean up manually — deleting the Basisplanung (or its parent
 * Project/Program) wipes its rows.
 */
export async function captureBasisplanungSnapshot(params: {
  basisplanungId: string;
  programId: string;
  projectId: string;
  /**
   * The basisplanung's `number` (unique per project). Used to label
   * the `planungsversion` column on every snapshot row so an XLSX
   * export that combines rows from several basisplanungen can tell
   * them apart at a glance.
   */
  number: number;
  piId?: string | null;
}): Promise<SnapshotResult> {
  // For PI-scoped Basisplanungen, restrict the snapshot rows to the PI's
  // date window. For project-scoped ones we capture the full program ×
  // project grid (the same shape the Planung tab would show with no PI
  // restriction).
  let dateRange: { dateFrom?: string; dateTo?: string } = {};
  if (params.piId) {
    const pi = await prisma.programIncrement.findUnique({
      where: { id: params.piId },
      select: { startDate: true, endDate: true },
    });
    if (pi) {
      dateRange = {
        dateFrom: pi.startDate.toISOString().slice(0, 10),
        dateTo: pi.endDate.toISOString().slice(0, 10),
      };
    }
  }

  const rows = await fetchAllDataDumpRows(
    params.programId,
    params.projectId,
    dateRange,
  );

  if (rows.length === 0) {
    return { rowCount: 0 };
  }

  // Bulk insert in batches to avoid hitting the Postgres parameter limit
  // (each row is ~34 columns; 1000 rows would be ~34k parameters, well
  // below the 65k default but we still cap for safety).
  const BATCH_SIZE = 500;
  let inserted = 0;
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const batch = rows.slice(i, i + BATCH_SIZE).map((r) => ({
      basisplanungId: params.basisplanungId,
      name: toStr(r.name),
      personalnummer: toStr(r.personalnummer),
      anstellung: toStr(r.anstellung),
      personaltyp: toStr(r.personaltyp),
      kostentyp: toStr(r.kostentyp),
      kostenart: toStr(r.kostenart),
      lieferant: toStr(r.lieferant),
      kostentraeger: toStr(r.kostentraeger),
      epic: toStr(r.epic),
      psp: toStr(r.psp),
      jahr: r.jahr,
      monat: r.monat,
      tag: r.tag,
      planungsversion: formatPlanungsversionLabel(params.number),
      programm: r.programm,
      pi: toStr(r.pi),
      sprint: toStr(r.sprint),
      el_fl: toStr(r.el_fl),
      projekt: toStr(r.projekt),
      projekttyp: toStr(r.projekttyp),
      team: toStr(r.team),
      rolle: toStr(r.rolle),
      einsatzprofil: toStr(r.einsatzprofil),
      kostenstelle: toStr(r.kostenstelle),
      kostenstellenName: toStr(r.kostenstellenName),
      sachmittelstatus: toStr(r.sachmittelstatus),
      investitionskosten: toStr(r.investitionskosten),
      kostensatz: toDec(r.kostensatz),
      stundenIst: toDec(r.stundenIst),
      stundenPlan: toDec(r.stundenPlan),
      stundenTotal: toDec(r.stundenTotal),
      kostenIst: toDec(r.kostenIst),
      kostenPlan: toDec(r.kostenPlan),
      kostenTotal: toDec(r.kostenTotal),
    }));
    const result = await prisma.basisplanungDataDumpRow.createMany({
      data: batch,
      skipDuplicates: false,
    });
    inserted += result.count;
  }

  return { rowCount: inserted };
}