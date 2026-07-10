import { NextRequest, NextResponse } from "next/server";
import { withApiGuard } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface SnapshotBody {
  actualCostsToDeadline: number;
  programDeadline?: string | null;
  /** Bezugsgrösse für die Budgetverbrauch-Berechnung (Epic-Budget). */
  budgetReference?: number | null;
  budgetUsage?: number | null;
}

/**
 * POST /api/epics/[id]/actual-costs-snapshot
 *
 * Persists the aggregated Ist-Kosten of an epic up to the program's
 * Stichtag. Filtering on the caller side happens via the
 * PSP-Element -> Epic chain (epic.pspElements). Also persists the cached
 * Budgetverbrauch percentage.
 */
async function _POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: epicId } = await params;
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

    const epic = await prisma.epic.findUnique({
      where: { id: epicId },
      select: { id: true },
    });
    if (!epic) {
      return NextResponse.json({ error: "Epic not found" }, { status: 404 });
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

    // Find existing snapshot manually (see project route comment for why
    // a direct upsert on the @@unique([epicId], name: "...") constraint
    // doesn't work).
    const existing = await prisma.epicActualCostsSnapshot.findFirst({
      where: { epicId },
      select: { id: true },
    });

    const snapshot = existing
      ? await prisma.epicActualCostsSnapshot.update({
          where: { id: existing.id },
          data: {
            actualCostsToDeadline: body.actualCostsToDeadline,
            programDeadline,
            budgetReference,
            budgetUsage,
            calculatedAt: new Date(),
          },
        })
      : await prisma.epicActualCostsSnapshot.create({
          data: {
            epicId,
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
        epicId: snapshot.epicId,
        actualCostsToDeadline: snapshot.actualCostsToDeadline.toNumber(),
        budgetReference: snapshot.budgetReference?.toNumber() ?? null,
        budgetUsage: snapshot.budgetUsage?.toNumber() ?? null,
        programDeadline: snapshot.programDeadline,
        calculatedAt: snapshot.calculatedAt,
      },
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Unknown error";
    console.error("Error saving epic actual costs snapshot:", error);
    return NextResponse.json(
      { error: "Failed to save snapshot", details: msg },
      { status: 500 }
    );
  }
}

export const POST = withApiGuard(_POST, {
  // Vom Dashboard ausgelöster Snapshot-Schreibvorgang (gecachter Wert);
  // wird gegen das Dashboard-Recht geprüft, damit u.a. der
  // Programmleiter ihn auslösen darf.
  resources: ["steuerung.dashboard"],
  mode: "read",
});
