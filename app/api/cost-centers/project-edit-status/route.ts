import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { epicsWithIstdaten, ISTDATEN_INFO_MESSAGES } from "@/lib/istdaten-check";
import { epicsWithSachmittel } from "@/lib/epic-linked-sachmittel";

// GET /api/cost-centers/project-edit-status?program_id=...
//
// Liefert für jeden Kostenträger (optional gefiltert nach Programm) die
// Information, ob das Feld „Projekt *" editierbar ist. Die Editierbarkeit hängt
// von zwei Prüfungen ab, die jeweils über ALLE Epics des Kostenträgers laufen:
//   1. Sind mindestens einem Epic des Kostenträgers Sachmittel zugewiesen?
//      (CostPlan.epicId)
//   2. Sind mindestens einem Epic des Kostenträgers Ist-Aufwände zugewiesen?
//      (actual_hours über die PSP-Elemente der Epics)
//
// Ist eine oder sind beide Bedingungen erfüllt, ist das Feld nicht editierbar
// und es werden die entsprechenden Tooltip-Meldungen mitgeliefert (bei beiden
// erfüllten Bedingungen beide Meldungen).
export const dynamic = "force-dynamic";
export const revalidate = 0;

export interface CostCenterProjectEditStatus {
  cost_center_id: string;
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

    // Alle Kostenträger des Programms laden.
    const costCenters = await prisma.costCenter.findMany({
      where: programId ? { programId } : undefined,
      select: { id: true },
    });

    // Alle Epics des Programms inkl. ihrer Kostenträger-Zuordnung und
    // PSP-Elemente laden.
    const epics = await prisma.epic.findMany({
      where: programId ? { programId } : undefined,
      select: { id: true, costCenterId: true, pspElements: true },
    });

    const epicIds = epics.map((e) => e.id);

    // Pro-Epic-Mengen ermitteln (in jeweils einer DB-Abfrage).
    const [sachmittelSet, istdatenSet] = await Promise.all([
      epicsWithSachmittel(epicIds),
      epicsWithIstdaten(epics.map((e) => ({ id: e.id, pspElements: e.pspElements }))),
    ]);

    // Pro Kostenträger aggregieren: hat irgendein zugehöriges Epic Sachmittel
    // bzw. Ist-Daten?
    const ccHasSachmittel = new Set<string>();
    const ccHasIstdaten = new Set<string>();

    for (const epic of epics) {
      if (!epic.costCenterId) continue;
      if (sachmittelSet.has(epic.id)) ccHasSachmittel.add(epic.costCenterId);
      if (istdatenSet.has(epic.id)) ccHasIstdaten.add(epic.costCenterId);
    }

    const result: CostCenterProjectEditStatus[] = costCenters.map((cc) => {
      const hasSachmittel = ccHasSachmittel.has(cc.id);
      const hasIstdaten = ccHasIstdaten.has(cc.id);

      const messages: string[] = [];
      if (hasSachmittel) messages.push(ISTDATEN_INFO_MESSAGES.costCenterHasSachmittel);
      if (hasIstdaten) messages.push(ISTDATEN_INFO_MESSAGES.costCenterHasIstdaten);

      return {
        cost_center_id: cc.id,
        has_sachmittel: hasSachmittel,
        has_istdaten: hasIstdaten,
        project_editable: !hasSachmittel && !hasIstdaten,
        tooltip: messages.join("\n\n"),
        messages,
      };
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("Error computing cost center project-edit status:", error);
    return NextResponse.json(
      { error: "Failed to compute cost center project-edit status" },
      { status: 500 }
    );
  }
}

export const GET = withApiGuard(_GET);
