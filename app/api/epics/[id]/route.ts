import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { EpicDTO } from "@/lib/types";
import {
  hasIstdatenForPspElements,
  ISTDATEN_INFO_MESSAGES,
} from "@/lib/istdaten-check";
import {
  countLinkedSachmittelRows,
  hasSachmittelForEpic,
} from "@/lib/epic-linked-sachmittel";

// GET /api/epics/[id] - Get a single epic
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const epic = await prisma.epic.findUnique({
      where: { id: params.id },
      include: {
        owner: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },
        project: {
          select: {
            id: true,
            name: true,
            internalId: true,
          },
        },
        costCenter: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    if (!epic) {
      return NextResponse.json({ error: "Epic not found" }, { status: 404 });
    }

    const epicDTO = {
      id: epic.id,
      name: epic.name,
      description: epic.description,
      program_id: epic.programId,
      project_id: epic.projectId,
      cost_center_id: epic.costCenterId,
      owner_id: epic.ownerId,
      type: epic.type as "personal_team" | "personal_management" | "material",
      psp_elements: epic.pspElements,
      cost_accounting_circle: epic.costAccountingCircle,
      jira_id: epic.jiraId,
      jira_link: epic.jiraLink,
      release_status: epic.releaseStatus as "backlog" | "implementing" | "done",
      start_date: epic.startDate?.toISOString(),
      end_date: epic.endDate?.toISOString(),
      budget: epic.budget?.toNumber(),
      story_points: epic.storyPoints,
      is_active: epic.isActive,
      created_date: epic.createdDate.toISOString(),
      updated_date: epic.updatedDate.toISOString(),
      owner: epic.owner
        ? {
            id: epic.owner.id,
            first_name: epic.owner.firstName,
            last_name: epic.owner.lastName,
          }
        : null,
      project: epic.project
        ? {
            id: epic.project.id,
            name: epic.project.name,
            internal_id: epic.project.internalId,
          }
        : null,
      cost_center: epic.costCenter
        ? {
            id: epic.costCenter.id,
            name: epic.costCenter.name,
          }
        : null,
    };

    return NextResponse.json(epicDTO);
  } catch (error) {
    console.error("Error fetching epic:", error);
    return NextResponse.json(
      { error: "Failed to fetch epic" },
      { status: 500 }
    );
  }
}

// PATCH /api/epics/[id] - Update an epic

async function _PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const body: Partial<EpicDTO> = await request.json();

    // Merker, ob eine erlaubte Projektumstellung stattgefunden hat – wird für
    // die Infomeldung in der Response benötigt.
    let projectChangedAndAllowed = false;

    // Wenn das Projekt geändert wird, muss zuerst geprüft werden, ob für das
    // Epic (anhand seiner PSP-Elemente) bereits Ist-Daten vorhanden sind.
    // Sind Ist-Daten vorhanden, ist die Umstellung nicht erlaubt.
    if (body.project_id !== undefined) {
      const current = await prisma.epic.findUnique({
        where: { id: params.id },
        select: { projectId: true, pspElements: true },
      });

      if (!current) {
        return NextResponse.json({ error: "Epic not found" }, { status: 404 });
      }

      const currentProjectId = current.projectId ?? null;
      const nextProjectId = body.project_id ?? null;
      const projectChanged = currentProjectId !== nextProjectId;

      if (projectChanged) {
        // Prüfung 1: Sind dem Epic Sachmittel zugewiesen? Wenn ja, ist die
        // Umteilung des Projekts nicht erlaubt.
        const hasSachmittel = await hasSachmittelForEpic(params.id);

        // Prüfung 2: Sind dem Epic Ist-Aufwände zugewiesen? Massgeblich sind die
        // aktuell gespeicherten PSP-Elemente, da die Ist-Daten an diese
        // gebunden sind.
        const hasIstdaten = await hasIstdatenForPspElements(
          current.pspElements
        );

        if (hasSachmittel || hasIstdaten) {
          const messages: string[] = [];
          if (hasSachmittel) {
            messages.push(ISTDATEN_INFO_MESSAGES.hasSachmittel);
          }
          if (hasIstdaten) {
            messages.push(ISTDATEN_INFO_MESSAGES.hasIstdaten());
          }

          return NextResponse.json(
            {
              error: messages.join("\n\n"),
              code: "PROJECT_CHANGE_BLOCKED",
              has_sachmittel: hasSachmittel,
              has_istdaten: hasIstdaten,
            },
            { status: 409 }
          );
        }

        projectChangedAndAllowed = true;
      }
    }

    const epic = await prisma.epic.update({
      where: { id: params.id },
      data: {
        ...(body.name !== undefined && { name: body.name }),
        ...(body.description !== undefined && { description: body.description }),
        ...(body.program_id !== undefined && { programId: body.program_id }),
        ...(body.project_id !== undefined && { projectId: body.project_id }),
        ...(body.cost_center_id !== undefined && { costCenterId: body.cost_center_id }),
        ...(body.owner_id !== undefined && { ownerId: body.owner_id }),
        ...(body.type !== undefined && { type: body.type }),
        ...(body.psp_elements !== undefined && { pspElements: body.psp_elements }),
        ...(body.cost_accounting_circle !== undefined && { costAccountingCircle: body.cost_accounting_circle }),
        ...(body.jira_id !== undefined && { jiraId: body.jira_id }),
        ...(body.jira_link !== undefined && { jiraLink: body.jira_link }),
        ...(body.release_status !== undefined && { releaseStatus: body.release_status }),
        ...(body.start_date !== undefined && {
          startDate: body.start_date ? new Date(body.start_date) : null,
        }),
        ...(body.end_date !== undefined && {
          endDate: body.end_date ? new Date(body.end_date) : null,
        }),
        ...(body.budget !== undefined && { budget: body.budget }),
        ...(body.story_points !== undefined && { storyPoints: body.story_points }),
        ...(body.is_active !== undefined && { isActive: body.is_active }),
      },
      include: {
        owner: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },
        project: {
          select: {
            id: true,
            name: true,
            internalId: true,
          },
        },
        costCenter: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    const epicDTO = {
      id: epic.id,
      name: epic.name,
      description: epic.description,
      program_id: epic.programId,
      project_id: epic.projectId,
      cost_center_id: epic.costCenterId,
      owner_id: epic.ownerId,
      type: epic.type as "personal_team" | "personal_management" | "material",
      psp_elements: epic.pspElements,
      cost_accounting_circle: epic.costAccountingCircle,
      jira_id: epic.jiraId,
      jira_link: epic.jiraLink,
      release_status: epic.releaseStatus as "backlog" | "implementing" | "done",
      start_date: epic.startDate?.toISOString(),
      end_date: epic.endDate?.toISOString(),
      budget: epic.budget?.toNumber(),
      story_points: epic.storyPoints,
      is_active: epic.isActive,
      created_date: epic.createdDate.toISOString(),
      updated_date: epic.updatedDate.toISOString(),
      owner: epic.owner
        ? {
            id: epic.owner.id,
            first_name: epic.owner.firstName,
            last_name: epic.owner.lastName,
          }
        : null,
      project: epic.project
        ? {
            id: epic.project.id,
            name: epic.project.name,
            internal_id: epic.project.internalId,
          }
        : null,
      cost_center: epic.costCenter
        ? {
            id: epic.costCenter.id,
            name: epic.costCenter.name,
          }
        : null,
    };

    // Infomeldung nur dann, wenn die Projektumteilung erlaubt war UND für das
    // Epic PSP-Nummern hinterlegt sind. Ohne PSP-Nummern erfolgt keine weitere
    // Aktion.
    const epicHasPsp = (epic.pspElements ?? []).some(
      (p) => typeof p === "string" && p.trim().length > 0
    );

    return NextResponse.json({
      ...epicDTO,
      ...(projectChangedAndAllowed && epicHasPsp
        ? { info: ISTDATEN_INFO_MESSAGES.noIstdaten }
        : {}),
    });
  } catch (error) {
    console.error("Error updating epic:", error);
    return NextResponse.json(
      { error: "Failed to update epic" },
      { status: 500 }
    );
  }
}

// DELETE /api/epics/[id] - Delete an epic

async function _DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    // First check if epic exists
    const epic = await prisma.epic.findUnique({
      where: { id: params.id },
    });

    if (!epic) {
      return NextResponse.json(
        { error: "Epic not found" },
        { status: 404 }
      );
    }

    // Check if epic is still active
    if (epic.isActive) {
      return NextResponse.json(
        { error: "Epic muss zuerst deaktiviert werden, bevor es gelöscht werden kann." },
        { status: 400 }
      );
    }

    // Check for linked cost plans (Sachmittel) — count distinct table rows as
    // shown on /planung/sachmittel, not the raw CostPlan record count.
    const linkedSachmittelRows = await countLinkedSachmittelRows(epic.id);
    if (linkedSachmittelRows > 0) {
      return NextResponse.json(
        { error: `Epic hat ${linkedSachmittelRows} verknüpfte Sachmittel. Bitte entfernen Sie zuerst die Verknüpfungen.` },
        { status: 400 }
      );
    }

    // Check for actual hours on this epic's PSP elements
    if (epic.pspElements && epic.pspElements.length > 0) {
      const actualHoursCount = await prisma.actualHour.count({
        where: {
          pspElement: {
            in: epic.pspElements,
          },
        },
      });

      if (actualHoursCount > 0) {
        return NextResponse.json(
          { error: `Auf die PSP-Elemente dieses Epics wurden ${actualHoursCount} Ist-Stunden importiert. Löschen ist nicht möglich.` },
          { status: 400 }
        );
      }
    }

    // Delete the epic
    await prisma.epic.delete({
      where: { id: params.id },
    });

    return NextResponse.json({
      success: true,
      message: "Epic deleted successfully",
    });
  } catch (error) {
    console.error("Error deleting epic:", error);

    // Provide more detailed error information
    if (error instanceof Error) {
      return NextResponse.json(
        {
          error: "Failed to delete epic",
          details: error.message,
        },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { error: "Failed to delete epic" },
      { status: 500 }
    );
  }
}


export const DELETE = withApiGuard(_DELETE);
export const GET = withApiGuard(_GET);
export const PATCH = withApiGuard(_PATCH);
