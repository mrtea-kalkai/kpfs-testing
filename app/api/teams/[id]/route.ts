import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { TeamDTO } from "@/lib/types";

// GET /api/teams/[id] - Get a single team
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const team = await prisma.team.findUnique({
      where: { id: params.id },
    });

    if (!team) {
      return NextResponse.json({ error: "Team not found" }, { status: 404 });
    }

    const teamDTO = {
      id: team.id,
      name: team.name,
      description: team.description,
      program_id: team.programId,
      project_id: team.projectId,
      start_date: team.startDate.toISOString(),
      end_date: team.endDate?.toISOString(),
      is_active: team.isActive,
      created_date: team.createdDate.toISOString(),
      updated_date: team.updatedDate.toISOString(),
    };

    return NextResponse.json(teamDTO);
  } catch (error) {
    console.error("Error fetching team:", error);
    return NextResponse.json(
      { error: "Failed to fetch team" },
      { status: 500 }
    );
  }
}

// PATCH /api/teams/[id] - Update a team

async function _PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const body: Partial<TeamDTO> = await request.json();

    // If the project assignment is being changed, ensure the team has no plan data
    if (body.project_id !== undefined && body.project_id) {
      const existing = await prisma.team.findUnique({
        where: { id: params.id },
        select: {
          name: true,
          projectId: true,
          _count: { select: { resourcePlans: true } },
        },
      });

      if (!existing) {
        return NextResponse.json({ error: "Team not found" }, { status: 404 });
      }

      const projectChanged = existing.projectId !== body.project_id;
      if (projectChanged && existing._count.resourcePlans > 0) {
        return NextResponse.json(
          {
            error: `Die Projektzuweisung kann nicht geändert werden, solange dem Team Plandaten zugewiesen sind.`,
            code: "HAS_PLAN_DATA",
          },
          { status: 409 }
        );
      }
    }

    const team = await prisma.team.update({
      where: { id: params.id },
      data: {
        ...(body.name !== undefined && { name: body.name }),
        ...(body.description !== undefined && { description: body.description }),
        ...(body.project_id !== undefined && body.project_id && {
          projectId: body.project_id,
        }),
        ...(body.program_id !== undefined && body.program_id && {
          programId: body.program_id,
        }),
        ...(body.start_date !== undefined && body.start_date && {
          startDate: new Date(body.start_date),
        }),
        ...(body.end_date !== undefined && {
          endDate: body.end_date ? new Date(body.end_date) : null,
        }),
        ...(body.is_active !== undefined && { isActive: body.is_active }),
      },
    });

    const teamDTO = {
      id: team.id,
      name: team.name,
      description: team.description,
      program_id: team.programId,
      project_id: team.projectId,
      start_date: team.startDate.toISOString(),
      end_date: team.endDate?.toISOString(),
      is_active: team.isActive,
      created_date: team.createdDate.toISOString(),
      updated_date: team.updatedDate.toISOString(),
    };

    return NextResponse.json(teamDTO);
  } catch (error) {
    console.error("Error updating team:", error);
    return NextResponse.json(
      { error: "Failed to update team" },
      { status: 500 }
    );
  }
}

// DELETE /api/teams/[id] - Delete a team

async function _DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    // First check if team exists and has related data
    const team = await prisma.team.findUnique({
      where: { id: params.id },
      include: {
        resourcePlans: true,
        teamCostRateAssignments: true,
      },
    });

    if (!team) {
      return NextResponse.json(
        { error: "Team not found" },
        { status: 404 }
      );
    }

    // Block deletion if the team has plan data (Plandaten) from Personalplanung
    if (team.resourcePlans.length > 0) {
      return NextResponse.json(
        {
          error: `Das Team „${team.name}“ kann nicht gelöscht werden, solange ihm Plandaten zugewiesen sind.`,
          code: "HAS_PLAN_DATA",
        },
        { status: 409 }
      );
    }

    // Log info about related data
    if (team.teamCostRateAssignments.length > 0) {
      console.log(
        `Team has ${team.teamCostRateAssignments.length} cost rate assignments that will be handled by cascade/restrict rules`
      );
    }

    // Delete the team (related data will be handled by database constraints)
    await prisma.team.delete({
      where: { id: params.id },
    });

    return NextResponse.json({
      success: true,
      message: "Team deleted successfully",
    });
  } catch (error) {
    console.error("Error deleting team:", error);

    // Provide more detailed error information
    if (error instanceof Error) {
      return NextResponse.json(
        {
          error: "Failed to delete team",
          details: error.message,
        },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { error: "Failed to delete team" },
      { status: 500 }
    );
  }
}


export const DELETE = withApiGuard(_DELETE);
export const GET = withApiGuard(_GET);
export const PATCH = withApiGuard(_PATCH);
