import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    await prisma.teamCostRateAssignment.delete({
      where: { id: params.id },
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Error deleting team cost rate assignment:", error);
    return NextResponse.json(
      { error: "Fehler beim Löschen der Zuweisung", details: error.message },
      { status: 500 }
    );
  }
}


export const DELETE = withApiGuard(_DELETE);
