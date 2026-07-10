import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { countLinkedSachmittelRows } from "@/lib/epic-linked-sachmittel";

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const epic = await prisma.epic.findUnique({
      where: { id: params.id },
    });

    if (!epic) {
      return NextResponse.json(
        { canDelete: false, reason: "Epic wurde nicht gefunden." },
        { status: 404 }
      );
    }

    if (epic.isActive) {
      return NextResponse.json({
        canDelete: false,
        reason:
          "Epic muss zuerst deaktiviert werden, bevor es gelöscht werden kann.",
      });
    }

    const linkedSachmittelRows = await countLinkedSachmittelRows(epic.id);
    if (linkedSachmittelRows > 0) {
      const reason =
        linkedSachmittelRows === 1
          ? "Das Epic hat 1 verknüpftes Sachmittel. Bitte entferne zuerst die Verknüpfung."
          : `Das Epic hat ${linkedSachmittelRows} verknüpfte Sachmittel. Bitte entferne zuerst die Verknüpfungen.`;
      return NextResponse.json({
        canDelete: false,
        reason,
      });
    }

    if (epic.pspElements && epic.pspElements.length > 0) {
      const actualHoursCount = await prisma.actualHour.count({
        where: {
          pspElement: {
            in: epic.pspElements,
          },
        },
      });

      if (actualHoursCount > 0) {
        return NextResponse.json({
          canDelete: false,
          reason: `Auf die PSP-Elemente dieses Epics wurden ${actualHoursCount} Ist-Stunden importiert. Löschen ist nicht möglich.`,
        });
      }
    }

    return NextResponse.json({ canDelete: true });
  } catch (error) {
    console.error("Error checking if epic can be deleted:", error);
    return NextResponse.json(
      {
        canDelete: false,
        reason: "Beim Prüfen der Löschbarkeit ist ein Fehler aufgetreten.",
      },
      { status: 500 }
    );
  }
}


export const GET = withApiGuard(_GET);
