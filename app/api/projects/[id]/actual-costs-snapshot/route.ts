import { NextRequest, NextResponse } from "next/server";
import { withApiGuard } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface SnapshotBody {
  actualCostsToDeadline: number;
  programDeadline?: string | null;
  /** Bezugsgrösse für die Budgetverbrauch-Berechnung (Projektbudget). */
  budgetReference?: number | null;
  /** Vorab berechneter Verbrauchsprozentsatz; wenn nicht gesetzt, wird er
   *  serverseitig aus actualCostsToDeadline / budgetReference abgeleitet. */
  budgetUsage?: number | null;
}

/**
 * POST /api/projects/[id]/actual-costs-snapshot
 *
 * Persists the aggregated Ist-Kosten (actual costs) of a project up to the
 * program's Stichtag (deadline). Also persists the cached Budgetverbrauch
 * percentage so the dashboard can render it without recomputing on the
 * client.
 */
async function _POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params;
    const body = (await request.json()) as Partial<SnapshotBody>;

    if (
      typeof body.actualCostsToDeadline !== "number" ||
      !isFinite(body.actualCostsToDeadline)
    ) {
      return NextResponse.json(
        { error: "actualCostsToDeadline (number) is required" },
        { status: 400 }
      );
    }

    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true },
    });
    if (!project) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    let programDeadline: Date | null = null;
    if (body.programDeadline) {
      const parsed = new Date(body.programDeadline);
      if (!isNaN(parsed.getTime())) {
        programDeadline = parsed;
      }
    }

    const budgetReference =
      typeof body.budgetReference === "number" && isFinite(body.budgetReference)
        ? body.budgetReference
        : null;

    let budgetUsage: number | null = null;
    if (typeof body.budgetUsage === "number" && isFinite(body.budgetUsage)) {
      budgetUsage = body.budgetUsage;
    } else if (budgetReference !== null && budgetReference > 0) {
      budgetUsage = (body.actualCostsToDeadline / budgetReference) * 100;
    }

    // Find existing snapshot manually (the @@unique([projectId], name: "...")
    // constraint can't be used directly as a Prisma upsert where clause
    // because of how Prisma generates the WhereUniqueInput type for named
    // single-field uniques — we therefore do a findFirst + update/create.
    const existing = await prisma.projectActualCostsSnapshot.findFirst({
      where: { projectId },
      select: { id: true },
    });

    const snapshot = existing
      ? await prisma.projectActualCostsSnapshot.update({
          where: { id: existing.id },
          data: {
            actualCostsToDeadline: body.actualCostsToDeadline,
            programDeadline,
            budgetReference,
            budgetUsage,
            calculatedAt: new Date(),
          },
        })
      : await prisma.projectActualCostsSnapshot.create({
          data: {
            projectId,
            actualCostsToDeadline: body.actualCostsToDeadline,
            programDeadline,
            budgetReference,
            budgetUsage,
          },
        });

    return NextResponse.json({
      success: true,
      snapshot: {
        id: snapshot.id,
        projectId: snapshot.projectId,
        actualCostsToDeadline: snapshot.actualCostsToDeadline.toNumber(),
        budgetReference: snapshot.budgetReference?.toNumber() ?? null,
        budgetUsage: snapshot.budgetUsage?.toNumber() ?? null,
        programDeadline: snapshot.programDeadline,
        calculatedAt: snapshot.calculatedAt,
      },
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Unknown error";
    console.error("Error saving actual costs snapshot:", error);
    return NextResponse.json(
      { error: "Failed to save snapshot", details: msg },
      { status: 500 }
    );
  }
}

export const POST = withApiGuard(_POST, {
  // Dieser POST schreibt nur einen vom Dashboard berechneten, abgeleiteten
  // Snapshot-Wert (Ist-Kosten bis Stichtag + Budgetverbrauch-Prozentsatz).
  // Er ist Teil der Dashboard-Funktion "Daten aktualisieren" und wird
  // deshalb gegen das Dashboard-Recht (Read) geprüft, damit u.a. der
  // Programmleiter ihn auslösen darf — das normale Projekt-Schreibrecht
  // ist hier nicht erforderlich.
  resources: ["steuerung.dashboard"],
  mode: "read",
});
