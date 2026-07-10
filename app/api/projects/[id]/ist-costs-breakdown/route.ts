import { NextRequest, NextResponse } from "next/server";
import { withApiGuard } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface BreakdownBody {
  /** Ist-Kosten (<= Stichtag) der Personalplanung. */
  istCostsPersonal: number;
  /** Ist-Kosten (<= Stichtag) der Sachmittel. */
  istCostsSachmittel: number;
  /** Stichtag, der für die Ist/Plan-Trennung verwendet wurde. */
  programDeadline?: string | null;
}

/**
 * POST /api/projects/[id]/ist-costs-breakdown
 *
 * Persists the "Ist bis Stichtag" portion of a project's forecast, split
 * into its two cost types (Personalplanung and Sachmittel). Computed during
 * the dashboard "Daten aktualisieren" workflow on the Projekte tab. The
 * counterpart of the plan-costs-breakdown endpoint, consumed by the dashboard
 * so the Personal- vs. Sachkosten chart includes Ist + Plan.
 */
async function _POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params;
    const body = (await request.json()) as Partial<BreakdownBody>;

    if (
      typeof body.istCostsPersonal !== "number" ||
      !isFinite(body.istCostsPersonal) ||
      typeof body.istCostsSachmittel !== "number" ||
      !isFinite(body.istCostsSachmittel)
    ) {
      return NextResponse.json(
        {
          error:
            "istCostsPersonal and istCostsSachmittel (numbers) are required",
        },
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

    // Find existing breakdown manually (the named single-field unique can't
    // be used directly in a Prisma upsert where clause), then update/create.
    const existing = await prisma.projectIstCostsBreakdown.findFirst({
      where: { projectId },
      select: { id: true },
    });

    const breakdown = existing
      ? await prisma.projectIstCostsBreakdown.update({
          where: { id: existing.id },
          data: {
            istCostsPersonal: body.istCostsPersonal,
            istCostsSachmittel: body.istCostsSachmittel,
            programDeadline,
            calculatedAt: new Date(),
          },
        })
      : await prisma.projectIstCostsBreakdown.create({
          data: {
            projectId,
            istCostsPersonal: body.istCostsPersonal,
            istCostsSachmittel: body.istCostsSachmittel,
            programDeadline,
          },
        });

    return NextResponse.json({
      success: true,
      breakdown: {
        id: breakdown.id,
        projectId: breakdown.projectId,
        istCostsPersonal: breakdown.istCostsPersonal.toNumber(),
        istCostsSachmittel: breakdown.istCostsSachmittel.toNumber(),
        programDeadline: breakdown.programDeadline,
        calculatedAt: breakdown.calculatedAt,
      },
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Unknown error";
    console.error("Error saving ist costs breakdown:", error);
    return NextResponse.json(
      { error: "Failed to save ist costs breakdown", details: msg },
      { status: 500 }
    );
  }
}

export const POST = withApiGuard(_POST, {
  // Teil der Dashboard-Funktion "Daten aktualisieren" (Projekte-Tab). Wird –
  // wie der plan-costs-breakdown – gegen das Dashboard-Leserecht geprüft,
  // damit auch der Programmleiter ihn auslösen darf.
  resources: ["steuerung.dashboard"],
  mode: "read",
});
