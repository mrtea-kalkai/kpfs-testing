import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { epicsWithIstdaten, ISTDATEN_INFO_MESSAGES } from "@/lib/istdaten-check";
import { epicsWithSachmittel } from "@/lib/epic-linked-sachmittel";

// GET /api/epics/project-edit-status?program_id=...
//
// Liefert für jedes Epic (optional gefiltert nach Programm) die Information,
// ob das Feld „Projekt *" editierbar ist. Die Editierbarkeit hängt von zwei
// Prüfungen ab:
//   1. Sind dem Epic Sachmittel zugewiesen? (CostPlan.epicId)
//   2. Sind dem Epic Ist-Aufwände zugewiesen? (actual_hours über PSP-Elemente)
//
// Sind eine oder beide Bedingungen erfüllt, ist das Feld nicht editierbar und
// es werden die entsprechenden Tooltip-Meldungen mitgeliefert.
export const dynamic = "force-dynamic";
export const revalidate = 0;

export interface EpicProjectEditStatus {
  epic_id: string;
  has_sachmittel: boolean;
  has_istdaten: boolean;
  /** true, wenn das Feld „Projekt *" bearbeitet werden darf. */
  project_editable: boolean;
  /** Zusammengesetzter Tooltip-Text (beide Gründe), leer wenn editierbar. */
  tooltip: string;
  /** Einzelne Meldungen (für flexible Darstellung im Frontend). */
  messages: string[];
}

async function _GET(request: NextRequest) {
  try {
    const programId = request.nextUrl.searchParams.get("program_id");

    const epics = await prisma.epic.findMany({
      where: programId ? { programId } : undefined,
      select: { id: true, pspElements: true },
    });

    const epicIds = epics.map((e) => e.id);

    const [sachmittelSet, istdatenSet] = await Promise.all([
      epicsWithSachmittel(epicIds),
      epicsWithIstdaten(epics),
    ]);

    const result: EpicProjectEditStatus[] = epics.map((epic) => {
      const hasSachmittel = sachmittelSet.has(epic.id);
      const hasIstdaten = istdatenSet.has(epic.id);

      const messages: string[] = [];
      if (hasSachmittel) messages.push(ISTDATEN_INFO_MESSAGES.hasSachmittel);
      if (hasIstdaten) messages.push(ISTDATEN_INFO_MESSAGES.hasIstdaten());

      return {
        epic_id: epic.id,
        has_sachmittel: hasSachmittel,
        has_istdaten: hasIstdaten,
        project_editable: !hasSachmittel && !hasIstdaten,
        tooltip: messages.join("\n\n"),
        messages,
      };
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("Error computing epic project-edit status:", error);
    return NextResponse.json(
      { error: "Failed to compute epic project-edit status" },
      { status: 500 }
    );
  }
}

export const GET = withApiGuard(_GET);
