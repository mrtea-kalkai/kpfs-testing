import { NextRequest, NextResponse } from "next/server";
import { withApiGuard } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface BreakdownBody {
  /** Plan-Kosten (> Stichtag) der Personalplanung. */
  planCostsPersonal: number;
  /** Plan-Kosten (> Stichtag) der Sachmittel. */
  planCostsSachmittel: number;
  /** Stichtag, der für die Ist/Plan-Trennung verwendet wurde. */
  programDeadline?: string | null;
}

/**
 * POST /api/projects/[id]/plan-costs-breakdown
 *
 * Persists the "Plan nach Stichtag" portion of a project's forecast, split
 * into its two cost types (Personalplanung and Sachmittel). Computed during
 * the dashboard "Daten aktualisieren" workflow on the Projekte tab. Purely a
 * DB-side breakdown — not read by the frontend.
 */
async function _POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params;
    const body = (await request.json()) as Partial<BreakdownBody>;

    if (
      typeof body.planCostsPersonal !== "number" ||
      !isFinite(body.planCostsPersonal) ||
      typeof body.planCostsSachmittel !== "number" ||
      !isFinite(body.planCostsSachmittel)
    ) {
      return NextResponse.json(
        {
          error:
            "planCostsPersonal and planCostsSachmittel (numbers) are required",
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
    const existing = await prisma.projectPlanCostsBreakdown.findFirst({
      where: { projectId },
      select: { id: true },
    });

    const breakdown = existing
      ? await prisma.projectPlanCostsBreakdown.update({
          where: { id: existing.id },
          data: {
            planCostsPersonal: body.planCostsPersonal,
            planCostsSachmittel: body.planCostsSachmittel,
            programDeadline,
            calculatedAt: new Date(),
          },
        })
      : await prisma.projectPlanCostsBreakdown.create({
          data: {
            projectId,
            planCostsPersonal: body.planCostsPersonal,
            planCostsSachmittel: body.planCostsSachmittel,
            programDeadline,
          },
        });

    return NextResponse.json({
      success: true,
      breakdown: {
        id: breakdown.id,
        projectId: breakdown.projectId,
        planCostsPersonal: breakdown.planCostsPersonal.toNumber(),
        planCostsSachmittel: breakdown.planCostsSachmittel.toNumber(),
        programDeadline: breakdown.programDeadline,
        calculatedAt: breakdown.calculatedAt,
      },
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Unknown error";
    console.error("Error saving plan costs breakdown:", error);
    return NextResponse.json(
      { error: "Failed to save plan costs breakdown", details: msg },
      { status: 500 }
    );
  }
}

export const POST = withApiGuard(_POST, {
  // Teil der Dashboard-Funktion "Daten aktualisieren" (Projekte-Tab). Wird –
  // wie der actual-costs-snapshot – gegen das Dashboard-Leserecht geprüft,
  // damit auch der Programmleiter ihn auslösen darf.
  resources: ["steuerung.dashboard"],
  mode: "read",
});
