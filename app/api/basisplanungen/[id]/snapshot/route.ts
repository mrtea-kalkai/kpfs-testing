import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { captureBasisplanungSnapshot } from "@/lib/basisplanung-snapshot";

/**
 * /api/basisplanungen/[id]/snapshot
 *
 * GET  → return the captured data-dump snapshot rows for this Basisplanung
 *        (paginated, mirrors the data-dump response shape).
 * POST → re-capture the snapshot. Useful if the Planung-tab data has been
 *        corrected after the Basisplanung was created and the user wants
 *        the snapshot to reflect the latest state. Replaces all existing
 *        snapshot rows for this Basisplanung atomically.
 *
 * Snapshot rows cascade-delete with the parent Basisplanung (see the
 * `onDelete: Cascade` FK in prisma/schema.prisma) so we never have to
 * clean them up by hand on DELETE.
 */

export const dynamic = "force-dynamic";
export const revalidate = 0;

const idSchema = z.object({ id: z.string().uuid() });

interface SnapshotRow {
  id: string;
  basisplanungId: string;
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
  kostensatz: string | null;
  stundenIst: string | null;
  stundenPlan: string | null;
  stundenTotal: string | null;
  kostenIst: string | null;
  kostenPlan: string | null;
  kostenTotal: string | null;
}

function decToNum(v: { toString(): string } | null): number | null {
  if (v === null) return null;
  const n = Number(v.toString());
  return isFinite(n) ? n : null;
}

function serializeRow(r: SnapshotRow) {
  return {
    id: r.id,
    name: r.name,
    personalnummer: r.personalnummer,
    anstellung: r.anstellung,
    personaltyp: r.personaltyp,
    kostentyp: r.kostentyp,
    kostenart: r.kostenart,
    lieferant: r.lieferant,
    kostentraeger: r.kostentraeger,
    epic: r.epic,
    psp: r.psp,
    jahr: r.jahr,
    monat: r.monat,
    tag: r.tag,
    planungsversion: r.planungsversion,
    programm: r.programm,
    pi: r.pi,
    sprint: r.sprint,
    el_fl: r.el_fl,
    projekt: r.projekt,
    projekttyp: r.projekttyp,
    team: r.team,
    rolle: r.rolle,
    einsatzprofil: r.einsatzprofil,
    kostenstelle: r.kostenstelle,
    kostenstellenName: r.kostenstellenName,
    sachmittelstatus: r.sachmittelstatus,
    investitionskosten: r.investitionskosten,
    kostensatz: decToNum(r.kostensatz as unknown as { toString(): string } | null),
    stundenIst: decToNum(r.stundenIst as unknown as { toString(): string } | null),
    stundenPlan: decToNum(r.stundenPlan as unknown as { toString(): string } | null),
    stundenTotal: decToNum(r.stundenTotal as unknown as { toString(): string } | null),
    kostenIst: decToNum(r.kostenIst as unknown as { toString(): string } | null),
    kostenPlan: decToNum(r.kostenPlan as unknown as { toString(): string } | null),
    kostenTotal: decToNum(r.kostenTotal as unknown as { toString(): string } | null),
  };
}

async function _GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = idSchema.parse(await context.params);

    const basis = await prisma.basisplanung.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!basis) {
      return NextResponse.json({ error: "Basisplanung not found" }, { status: 404 });
    }

    const searchParams = request.nextUrl.searchParams;
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const pageSize = Math.min(
      500,
      Math.max(10, parseInt(searchParams.get("pageSize") || "100", 10)),
    );

    const [totalCount, rows] = await Promise.all([
      prisma.basisplanungDataDumpRow.count({ where: { basisplanungId: id } }),
      prisma.basisplanungDataDumpRow.findMany({
        where: { basisplanungId: id },
        orderBy: [{ jahr: "asc" }, { monat: "asc" }, { tag: "asc" }, { id: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

    return NextResponse.json({
      success: true,
      data: rows.map((r) => serializeRow(r as unknown as SnapshotRow)),
      meta: { page, pageSize, totalCount, totalPages },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid basisplanung id", details: error.issues },
        { status: 400 },
      );
    }
    console.error("Error reading basisplanung snapshot:", error);
    return NextResponse.json(
      { error: "Failed to read basisplanung snapshot" },
      { status: 500 },
    );
  }
}

async function _POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = idSchema.parse(await context.params);

    const basis = await prisma.basisplanung.findUnique({
      where: { id },
      select: {
        id: true,
        programId: true,
        projectId: true,
        piId: true,
        baselineType: true,
        number: true,
      },
    });
    if (!basis) {
      return NextResponse.json({ error: "Basisplanung not found" }, { status: 404 });
    }

    // Wipe the previous snapshot rows (if any) so the re-capture starts
    // from a clean slate. Doing it inside a transaction keeps the
    // capture-all-or-nothing semantics.
    await prisma.$transaction(async (tx) => {
      await tx.basisplanungDataDumpRow.deleteMany({
        where: { basisplanungId: id },
      });
    });

    const result = await captureBasisplanungSnapshot({
      basisplanungId: basis.id,
      programId: basis.programId,
      projectId: basis.projectId,
      number: basis.number,
      piId: basis.baselineType === "pi" ? basis.piId : null,
    });

    return NextResponse.json({
      success: true,
      basisplanungId: basis.id,
      rowCount: result.rowCount,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid basisplanung id", details: error.issues },
        { status: 400 },
      );
    }
    console.error("Error recapturing basisplanung snapshot:", error);
    return NextResponse.json(
      {
        error: "Failed to re-capture basisplanung snapshot",
        details: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    );
  }
}

export const GET = withApiGuard(_GET);
export const POST = withApiGuard(_POST);