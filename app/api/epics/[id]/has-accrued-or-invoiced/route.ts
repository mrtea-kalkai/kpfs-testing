import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * GET /api/epics/[id]/has-accrued-or-invoiced
 *
 * Returns whether the epic has any linked cost plan (Sachmittelplanung)
 * entries that carry accrued (Abgrenzung) or invoiced (Rechnung) values > 0.
 * Used by the budget configuration to prevent removing the last PSP element
 * while such values still exist.
 */
async function _GET(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const count = await prisma.costPlan.count({
      where: {
        epicId: params.id,
        status: { in: ["accrued", "invoiced"] },
        amount: { gt: 0 },
      },
    });

    return NextResponse.json({ hasAccruedOrInvoiced: count > 0 });
  } catch (error) {
    console.error("Error checking accrued/invoiced for epic:", error);
    return NextResponse.json(
      {
        hasAccruedOrInvoiced: false,
        error: "Beim Prüfen der Abgrenzungs-/Rechnungswerte ist ein Fehler aufgetreten.",
      },
      { status: 500 }
    );
  }
}

export const GET = withApiGuard(_GET);
