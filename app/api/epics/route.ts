import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { EpicDTO } from "@/lib/types";

// GET /api/epics - List all epics (optionally filtered by program_id)
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const programId = searchParams.get("program_id");
    const pspCheck = searchParams.get("psp_check");

    // Lightweight, program-spanning list used to validate PSP-element uniqueness
    // across ALL epics (regardless of selected program / filters).
    if (pspCheck === "1" || pspCheck === "true") {
      const epics = await prisma.epic.findMany({
        where: {
          pspElements: { isEmpty: false },
        },
        select: {
          id: true,
          name: true,
          pspElements: true,
          programId: true,
          program: { select: { id: true, name: true } },
          project: { select: { id: true, name: true, internalId: true } },
        },
        orderBy: { name: "asc" },
      });

      const result = epics.map((e) => ({
        id: e.id,
        name: e.name,
        psp_elements: e.pspElements,
        program_id: e.programId,
        program: e.program
          ? { id: e.program.id, name: e.program.name }
          : null,
        project: e.project
          ? {
              id: e.project.id,
              name: e.project.name,
              internal_id: e.project.internalId,
            }
          : null,
      }));

      return NextResponse.json(result);
    }

    const epics = await prisma.epic.findMany({
      where: programId ? { programId } : undefined,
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
      orderBy: {
        name: "asc",
      },
    });

    const epicsDTO = epics.map((epic) => ({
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
      // Relations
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
    }));

    return NextResponse.json(epicsDTO);
  } catch (error) {
    console.error("Error fetching epics:", error);
    return NextResponse.json(
      { error: "Failed to fetch epics" },
      { status: 500 }
    );
  }
}

// POST /api/epics - Create a new epic

async function _POST(request: NextRequest) {
  try {
    const body: EpicDTO = await request.json();

    // Validate required fields
    if (!body.name || !body.program_id || !body.cost_center_id) {
      return NextResponse.json(
        { error: "Missing required fields: name, program_id, cost_center_id" },
        { status: 400 }
      );
    }

    const epic = await prisma.epic.create({
      data: {
        name: body.name,
        description: body.description || null,
        programId: body.program_id,
        projectId: body.project_id || null,
        costCenterId: body.cost_center_id,
        ownerId: body.owner_id || null,
        type: body.type || "personal_team",
        pspElements: body.psp_elements || [],
        costAccountingCircle: body.cost_accounting_circle || null,
        jiraId: body.jira_id || null,
        jiraLink: body.jira_link || null,
        releaseStatus: body.release_status || "backlog",
        startDate: body.start_date ? new Date(body.start_date) : null,
        endDate: body.end_date ? new Date(body.end_date) : null,
        budget: body.budget || null,
        storyPoints: body.story_points || null,
        isActive: body.is_active !== undefined ? body.is_active : true,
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

    return NextResponse.json(epicDTO, { status: 201 });
  } catch (error) {
    console.error("Error creating epic:", error);
    return NextResponse.json(
      { error: "Failed to create epic" },
      { status: 500 }
    );
  }
}


export const GET = withApiGuard(_GET);
export const POST = withApiGuard(_POST);
