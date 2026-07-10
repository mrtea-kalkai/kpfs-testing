import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { captureBasisplanungSnapshot } from "@/lib/basisplanung-snapshot";

// Basisplanung API. Backed by the independent "basisplanungen" table (created
// and owned by the migration role), fully separate from the legacy "baselines"
// table. The page computes Forecast costs + date range on the client from the
// read-only data-dump and passes the snapshot values here; this endpoint never
// mutates any live planning data.
export const dynamic = "force-dynamic";
export const revalidate = 0;

type BasisplanungRecord = {
  id: string;
  programId: string;
  projectId: string;
  name: string;
  description: string | null;
  baselineType: "projekt" | "pi";
  number: number;
  piId: string | null;
  baselineDate: Date;
  startDate: Date | null;
  endDate: Date | null;
  stichtag: Date | null;
  personalCosts: { toString(): string } | null;
  sachmittelCosts: { toString(): string } | null;
  totalCosts: { toString(): string } | null;
  savedBy: string | null;
  isActive: boolean;
  createdDate: Date;
  updatedDate: Date;
  programIncrement?: { name: string } | null;
};

function toDateOnly(d: Date | null): string | null {
  return d ? d.toISOString().split("T")[0] : null;
}

function toNum(v: { toString(): string } | null): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v.toString());
  return isNaN(n) ? null : n;
}

function serialize(b: BasisplanungRecord) {
  return {
    id: b.id,
    program_id: b.programId,
    project_id: b.projectId,
    name: b.name,
    description: b.description,
    baseline_date: b.baselineDate.toISOString().split("T")[0],
    snapshot_data: null,
    is_active: b.isActive,
    baseline_type: b.baselineType,
    number: b.number,
    pi_id: b.piId,
    pi_name: b.programIncrement?.name ?? null,
    start_date: toDateOnly(b.startDate),
    end_date: toDateOnly(b.endDate),
    stichtag: toDateOnly(b.stichtag),
    personal_costs: toNum(b.personalCosts),
    sachmittel_costs: toNum(b.sachmittelCosts),
    total_costs: toNum(b.totalCosts),
    saved_by: b.savedBy,
    created_date: b.createdDate.toISOString(),
    updated_date: b.updatedDate.toISOString(),
  };
}

// GET /api/basisplanungen
async function _GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const id = searchParams.get("id");
    const programId = searchParams.get("program_id");
    const projectId = searchParams.get("project_id");
    const type = searchParams.get("type"); // "projekt" | "pi"
    const includeInactive = searchParams.get("include_inactive") === "true";

    if (id) {
      const b = (await prisma.basisplanung.findUnique({
        where: { id },
        include: { programIncrement: true },
      })) as BasisplanungRecord | null;
      if (!b) {
        return NextResponse.json({ error: "Basisplanung not found" }, { status: 404 });
      }
      return NextResponse.json(serialize(b));
    }

    const whereClause: Record<string, unknown> = {};
    if (programId) whereClause.programId = programId;
    if (projectId) whereClause.projectId = projectId;
    if (type === "projekt" || type === "pi") whereClause.baselineType = type;
    if (!includeInactive) whereClause.isActive = true;

    const rows = (await prisma.basisplanung.findMany({
      where: whereClause,
      include: { programIncrement: true },
      orderBy: { number: "asc" },
    })) as BasisplanungRecord[];

    return NextResponse.json(rows.map(serialize));
  } catch (error) {
    console.error("Error fetching basisplanungen:", error);
    return NextResponse.json({ error: "Failed to fetch basisplanungen" }, { status: 500 });
  }
}

// POST /api/basisplanungen - create a new Basisplanung
async function _POST(request: NextRequest) {
  try {
    const body = await request.json();

    const schema = z.object({
      name: z.string().min(1),
      description: z.string().nullable().optional(),
      program_id: z.string().uuid(),
      project_id: z.string().uuid(),
      baseline_type: z.enum(["projekt", "pi"]),
      number: z.number().int().positive(),
      pi_id: z.string().uuid().nullable().optional(),
      start_date: z.string().nullable().optional(),
      end_date: z.string().nullable().optional(),
      stichtag: z.string().nullable().optional(),
      personal_costs: z.number().nullable().optional(),
      sachmittel_costs: z.number().nullable().optional(),
      total_costs: z.number().nullable().optional(),
      saved_by: z.string().nullable().optional(),
      baseline_date: z.string().optional(),
    });

    const data = schema.parse(body);

    if (data.baseline_type === "pi" && !data.pi_id) {
      return NextResponse.json(
        { error: "Für eine PI-Baseline muss ein PI ausgewählt werden." },
        { status: 400 }
      );
    }

    const existingWithNumber = await prisma.basisplanung.findFirst({
      where: { projectId: data.project_id, number: data.number },
    });
    if (existingWithNumber) {
      return NextResponse.json(
        { error: `Die Nummer ${data.number} ist für dieses Projekt bereits vergeben.` },
        { status: 409 }
      );
    }

    const baselineDate = data.baseline_date ? new Date(data.baseline_date) : new Date();

    const created = (await prisma.basisplanung.create({
      data: {
        name: data.name,
        description: data.description ?? null,
        programId: data.program_id,
        projectId: data.project_id,
        baselineType: data.baseline_type,
        number: data.number,
        piId: data.baseline_type === "pi" ? data.pi_id ?? null : null,
        startDate: data.start_date ? new Date(data.start_date) : null,
        endDate: data.end_date ? new Date(data.end_date) : null,
        stichtag: data.stichtag ? new Date(data.stichtag) : null,
        personalCosts: data.personal_costs ?? null,
        sachmittelCosts: data.sachmittel_costs ?? null,
        totalCosts: data.total_costs ?? null,
        savedBy: data.saved_by ?? null,
        baselineDate,
        isActive: false,
      },
      include: { programIncrement: true },
    })) as BasisplanungRecord;

    // Freeze a snapshot of the Planung-tab data-dump rows that this
    // Basisplanung represents (program × project, optionally narrowed to
    // the PI's date window). The rows live in basisplanung_data_dump_rows
    // and cascade-delete with the parent Basisplanung.
    //
    // Failure here is non-fatal: the Basisplanung record is already
    // persisted, and the user can re-trigger the snapshot capture via
    // POST /api/basisplanungen/{id}/snapshot if needed. We log the error
    // for diagnostics but do not roll back the create.
    let snapshotRowCount: number | null = null;
    let snapshotError: string | null = null;
    try {
      const result = await captureBasisplanungSnapshot({
        basisplanungId: created.id,
        programId: data.program_id,
        projectId: data.project_id,
        number: data.number,
        piId: data.baseline_type === "pi" ? data.pi_id ?? null : null,
      });
      snapshotRowCount = result.rowCount;
    } catch (err) {
      console.error("Basisplanung snapshot capture failed:", err);
      snapshotError = err instanceof Error ? err.message : String(err);
    }

    return NextResponse.json(
      { ...serialize(created), snapshot_row_count: snapshotRowCount, snapshot_error: snapshotError },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid request data", details: error.issues },
        { status: 400 }
      );
    }
    console.error("Error creating basisplanung:", error);
    return NextResponse.json({ error: "Failed to create basisplanung" }, { status: 500 });
  }
}

// PATCH /api/basisplanungen - activate / deactivate.
// Per project, only one Basisplanung of each type (projekt | pi) may be active.
async function _PATCH(request: NextRequest) {
  try {
    const body = await request.json();
    const schema = z.object({
      id: z.string().uuid(),
      is_active: z.boolean(),
    });
    const data = schema.parse(body);

    const b = (await prisma.basisplanung.findUnique({
      where: { id: data.id },
      include: { programIncrement: true },
    })) as BasisplanungRecord | null;
    if (!b) {
      return NextResponse.json({ error: "Basisplanung not found" }, { status: 404 });
    }

    if (data.is_active) {
      await prisma.basisplanung.updateMany({
        where: {
          projectId: b.projectId,
          baselineType: b.baselineType,
          isActive: true,
          id: { not: b.id },
        },
        data: { isActive: false },
      });
    }

    const updated = (await prisma.basisplanung.update({
      where: { id: data.id },
      data: { isActive: data.is_active },
      include: { programIncrement: true },
    })) as BasisplanungRecord;

    return NextResponse.json(serialize(updated));
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid request data", details: error.issues },
        { status: 400 }
      );
    }
    console.error("Error updating basisplanung:", error);
    return NextResponse.json({ error: "Failed to update basisplanung" }, { status: 500 });
  }
}

// DELETE /api/basisplanungen - delete. An active Basisplanung must be
// deactivated first.
async function _DELETE(request: NextRequest) {
  try {
    const id = request.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Basisplanung ID is required" }, { status: 400 });
    }

    const b = await prisma.basisplanung.findUnique({ where: { id } });
    if (!b) {
      return NextResponse.json({ error: "Basisplanung not found" }, { status: 404 });
    }
    if (b.isActive) {
      return NextResponse.json(
        { error: "Eine aktive Basisplanung muss zuerst deaktiviert werden." },
        { status: 409 }
      );
    }

    await prisma.basisplanung.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting basisplanung:", error);
    return NextResponse.json({ error: "Failed to delete basisplanung" }, { status: 500 });
  }
}

export const GET = withApiGuard(_GET);
export const POST = withApiGuard(_POST);
export const PATCH = withApiGuard(_PATCH);
export const DELETE = withApiGuard(_DELETE);
