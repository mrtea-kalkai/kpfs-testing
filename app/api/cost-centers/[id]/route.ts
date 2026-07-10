import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CostCenterDTO } from "@/lib/types";
import {
  hasIstdatenForPspElements,
  ISTDATEN_INFO_MESSAGES,
} from "@/lib/istdaten-check";

// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

// GET /api/cost-centers/[id] - Get a single cost center
async function _GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    console.log('[CostCenters GET by ID] Fetching cost center:', params.id);
    
    const costCenter = await prisma.costCenter.findUnique({
      where: { id: params.id },
    });

    if (!costCenter) {
      return NextResponse.json({ error: "Cost center not found" }, { status: 404 });
    }

    // Fetch project separately if needed
    let project = null;
    if (costCenter.projectId) {
      project = await prisma.project.findUnique({
        where: { id: costCenter.projectId },
        select: {
          id: true,
          name: true,
          internalId: true,
          budget: true,
        },
      });
    }

    // Fetch owner separately if needed
    let owner = null;
    if (costCenter.ownerId) {
      owner = await prisma.mitarbeiter.findUnique({
        where: { id: costCenter.ownerId },
        select: {
          id: true,
          firstName: true,
          lastName: true,
        },
      });
    }

    const costCenterDTO: CostCenterDTO = {
      id: costCenter.id,
      name: costCenter.name,
      description: costCenter.description ?? undefined,
      type: costCenter.type as "LBC" | "SLA" | "Sonstiges",
      dlv: costCenter.dlv ?? undefined,
      budget: costCenter.budget?.toNumber(),
      currency: costCenter.currency ?? undefined,
      approval_status: costCenter.approvalStatus as "offen" | "freigegeben" | "abgeschlossen",
      url_link: costCenter.urlLink ?? undefined,
      start_date: costCenter.startDate ? costCenter.startDate.toISOString().split('T')[0] : null,
      end_date: costCenter.endDate ? costCenter.endDate.toISOString().split('T')[0] : null,
      owner_id: costCenter.ownerId ?? undefined,
      owner: owner ? {
        id: owner.id,
        first_name: owner.firstName,
        last_name: owner.lastName,
      } : null,
      program_id: costCenter.programId,
      project_id: costCenter.projectId ?? undefined,
      project: project ? {
        id: project.id,
        name: project.name,
        internal_id: project.internalId,
        budget: project.budget?.toNumber(),
      } : null,
      is_active: costCenter.isActive,
      created_date: costCenter.createdDate.toISOString(),
      updated_date: costCenter.updatedDate.toISOString(),
    };

    console.log('[CostCenters GET by ID] Success');
    return NextResponse.json(costCenterDTO);
  } catch (error: any) {
    console.error("[CostCenters GET by ID] Error:", error.message);
    console.error("[CostCenters GET by ID] Stack:", error.stack);
    return NextResponse.json(
      { error: "Failed to fetch cost center", details: error.message },
      { status: 500 }
    );
  }
}

// PATCH /api/cost-centers/[id] - Update a cost center
async function _PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    console.log('[CostCenters PATCH] ========== START ==========');
    console.log('[CostCenters PATCH] Updating cost center ID:', params.id);
    
    const body: Partial<CostCenterDTO> = await request.json();
    console.log('[CostCenters PATCH] Received body:', JSON.stringify(body, null, 2));

    // -----------------------------------------------------------------------
    // Projektänderung auf Kostenträgerebene
    // -----------------------------------------------------------------------
    // Wird das Projekt eines Kostenträgers geändert, muss sich die Änderung
    // automatisch auf ALLE diesem Kostenträger zugeordneten Epics auswirken.
    // Vorher ist zu prüfen, ob für irgendein Epic (anhand seiner PSP-Elemente)
    // bereits Ist-Daten vorhanden sind. Sind welche vorhanden, wird die
    // gesamte Umstellung abgelehnt ("Alles oder nichts"). Sind keine
    // vorhanden, werden Kostenträger UND alle Epics in einer Transaktion auf
    // das neue Projekt umgestellt.
    let projectChangeInfo: string | null = null;

    if (body.project_id !== undefined) {
      const existingCc = await prisma.costCenter.findUnique({
        where: { id: params.id },
        select: { projectId: true },
      });

      if (!existingCc) {
        return NextResponse.json(
          { error: "Cost center not found" },
          { status: 404 }
        );
      }

      const normalizedNext =
        body.project_id === null ||
        body.project_id === "" ||
        body.project_id === "none"
          ? null
          : body.project_id;
      const currentProjectId = existingCc.projectId ?? null;
      const projectChanged = currentProjectId !== normalizedNext;

      if (projectChanged) {
        // Alle (aktiven und inaktiven) Epics dieses Kostenträgers laden.
        const epics = await prisma.epic.findMany({
          where: { costCenterId: params.id },
          select: { id: true, pspElements: true },
        });

        // Prüfen, ob für irgendein Epic Ist-Daten vorhanden sind.
        let anyHasIstdaten = false;
        for (const epic of epics) {
          if (await hasIstdatenForPspElements(epic.pspElements)) {
            anyHasIstdaten = true;
            break;
          }
        }

        if (anyHasIstdaten) {
          return NextResponse.json(
            {
              error: ISTDATEN_INFO_MESSAGES.hasIstdaten("Kostenträger"),
              code: "ISTDATEN_PRESENT",
            },
            { status: 409 }
          );
        }

        // Keine Ist-Daten: Umstellung erlaubt. Kostenträger + alle Epics in
        // EINER Transaktion umstellen (Alles oder nichts).
        await prisma.$transaction([
          prisma.costCenter.update({
            where: { id: params.id },
            data: { projectId: normalizedNext },
          }),
          prisma.epic.updateMany({
            where: { costCenterId: params.id },
            data: { projectId: normalizedNext },
          }),
        ]);

        // Hinweis bei erfolgreicher Projektumteilung: nur wenn für mindestens
        // ein zugeordnetes Epic PSP-Nummern hinterlegt sind, ist die zentrale
        // Infomeldung anzuzeigen ("Bitte prüfen Sie, ob die hinterlegten
        // PSP-Nummern für das neue Projekt angepasst werden müssen."). Sind
        // keine PSP-Nummern vorhanden, erfolgt keine weitere Aktion.
        const anyEpicHasPsp = epics.some((epic) =>
          (epic.pspElements ?? []).some(
            (p) => typeof p === "string" && p.trim().length > 0
          )
        );
        if (anyEpicHasPsp) {
          projectChangeInfo = ISTDATEN_INFO_MESSAGES.noIstdaten;
        }

        // Das Projekt wurde bereits transaktional gesetzt. Damit der
        // anschliessende generische Raw-SQL-Update das Projekt nicht erneut
        // (und ggf. ausserhalb der Transaktion) schreibt, entfernen wir es aus
        // dem Body.
        delete body.project_id;
      }
    }


    // Use raw SQL to avoid Prisma Client cache issues
    const updates: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    if (body.name !== undefined) {
      updates.push(`"name" = $${paramIndex++}`);
      values.push(body.name || null);
    }
    if (body.description !== undefined) {
      updates.push(`"description" = $${paramIndex++}`);
      values.push(body.description || null);
    }
    if (body.type !== undefined) {
      updates.push(`"type" = $${paramIndex++}::"CostCenterType"`);
      values.push(body.type);
    }
    if (body.dlv !== undefined) {
      updates.push(`"dlv" = $${paramIndex++}`);
      values.push(body.dlv || null);
    }
    if (body.budget !== undefined) {
      updates.push(`"budget" = $${paramIndex++}`);
      values.push(body.budget || null);
    }
    if (body.currency !== undefined) {
      updates.push(`"currency" = $${paramIndex++}`);
      values.push(body.currency || null);
    }
    if (body.approval_status !== undefined) {
      updates.push(`"approval_status" = $${paramIndex++}::"ApprovalStatus"`);
      values.push(body.approval_status);
    }
    if (body.url_link !== undefined) {
      updates.push(`"url_link" = $${paramIndex++}`);
      values.push(body.url_link || null);
    }
    if (body.start_date !== undefined) {
      if (body.start_date === null || body.start_date === "") {
        updates.push(`"start_date" = NULL`);
      } else {
        updates.push(`"start_date" = $${paramIndex++}::date`);
        values.push(body.start_date);
      }
    }
    if (body.end_date !== undefined) {
      if (body.end_date === null || body.end_date === "") {
        updates.push(`"end_date" = NULL`);
      } else {
        updates.push(`"end_date" = $${paramIndex++}::date`);
        values.push(body.end_date);
      }
    }
    if (body.owner_id !== undefined) {
      if (body.owner_id === null || body.owner_id === "" || body.owner_id === "none") {
        updates.push(`"owner_id" = NULL`);
      } else {
        updates.push(`"owner_id" = $${paramIndex++}::uuid`);
        values.push(body.owner_id);
      }
    }
    if (body.program_id !== undefined && body.program_id !== null) {
      updates.push(`"program_id" = $${paramIndex++}::uuid`);
      values.push(body.program_id);
    }
    if (body.project_id !== undefined) {
      if (body.project_id === null || body.project_id === "" || body.project_id === "none") {
        updates.push(`"project_id" = NULL`);
      } else {
        updates.push(`"project_id" = $${paramIndex++}::uuid`);
        values.push(body.project_id);
      }
    }
    if (body.is_active !== undefined) {
      updates.push(`"is_active" = $${paramIndex++}`);
      values.push(body.is_active);
    }

    // Always update updatedDate
    updates.push(`"updated_date" = NOW()`);

    const sql = `UPDATE "cost_centers" SET ${updates.join(', ')} WHERE "id" = $${paramIndex}::uuid RETURNING *`;
    values.push(params.id);

    console.log('[CostCenters PATCH] SQL:', sql);
    console.log('[CostCenters PATCH] Values:', values);

    const result = await prisma.$queryRawUnsafe(sql, ...values) as any[];
    
    if (!result || result.length === 0) {
      throw new Error('Cost center not found or update failed');
    }

    const costCenter = result[0];
    console.log('[CostCenters PATCH] Database update successful');

    // Fetch project separately if needed
    let project = null;
    if (costCenter.project_id) {
      project = await prisma.project.findUnique({
        where: { id: costCenter.project_id },
        select: {
          id: true,
          name: true,
          internalId: true,
          budget: true,
        },
      });
    }

    // Fetch owner separately if needed
    let owner = null;
    if (costCenter.owner_id) {
      owner = await prisma.mitarbeiter.findUnique({
        where: { id: costCenter.owner_id },
        select: {
          id: true,
          firstName: true,
          lastName: true,
        },
      });
    }

    const costCenterDTO: CostCenterDTO = {
      id: costCenter.id,
      name: costCenter.name,
      description: costCenter.description,
      type: costCenter.type as "LBC" | "SLA" | "Sonstiges",
      dlv: costCenter.dlv,
      budget: costCenter.budget ? parseFloat(costCenter.budget) : undefined,
      currency: costCenter.currency,
      approval_status: costCenter.approval_status as "offen" | "freigegeben" | "abgeschlossen",
      url_link: costCenter.url_link,
      start_date: costCenter.start_date ? costCenter.start_date.toISOString().split('T')[0] : null,
      end_date: costCenter.end_date ? costCenter.end_date.toISOString().split('T')[0] : null,
      owner_id: costCenter.owner_id,
      owner: owner ? {
        id: owner.id,
        first_name: owner.firstName,
        last_name: owner.lastName,
      } : null,
      program_id: costCenter.program_id,
      project_id: costCenter.project_id,
      project: project ? {
        id: project.id,
        name: project.name,
        internal_id: project.internalId,
        budget: project.budget?.toNumber(),
      } : null,
      is_active: costCenter.is_active,
      created_date: costCenter.created_date.toISOString(),
      updated_date: costCenter.updated_date.toISOString(),
    };

    console.log('[CostCenters PATCH] ========== SUCCESS ==========');
    return NextResponse.json({
      ...costCenterDTO,
      ...(projectChangeInfo ? { info: projectChangeInfo } : {}),
    });
  } catch (error: any) {
    console.error("[CostCenters PATCH] ========== ERROR ==========");
    console.error("[CostCenters PATCH] Error message:", error.message);
    console.error("[CostCenters PATCH] Error stack:", error.stack);
    return NextResponse.json(
      { error: "Failed to update cost center", details: error.message },
      { status: 500 }
    );
  }
}

// DELETE /api/cost-centers/[id] - Delete a cost center
async function _DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    console.log('[CostCenters DELETE] Deleting cost center:', params.id);
    
    await prisma.costCenter.delete({
      where: { id: params.id },
    });

    console.log('[CostCenters DELETE] Success');
    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("[CostCenters DELETE] Error:", error.message);
    return NextResponse.json(
      { error: "Failed to delete cost center", details: error.message },
      { status: 500 }
    );
  }
}


export const DELETE = withApiGuard(_DELETE);
export const GET = withApiGuard(_GET);
export const PATCH = withApiGuard(_PATCH);
