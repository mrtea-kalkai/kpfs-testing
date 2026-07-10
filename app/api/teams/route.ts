import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { TeamDTO } from "@/lib/types";

// GET /api/teams - List all teams (optionally filtered by program_id)
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const programId = searchParams.get("program_id");

    const teams = await prisma.team.findMany({
      where: programId ? { programId } : undefined,
      orderBy: {
        name: "asc",
      },
      include: {
        _count: {
          select: { resourcePlans: true },
        },
      },
    });

    const teamsDTO = teams.map((team) => ({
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
      has_plan_data: team._count.resourcePlans > 0,
    }));

    return NextResponse.json(teamsDTO);
  } catch (error) {
    console.error("Error fetching teams:", error);
    return NextResponse.json(
      { error: "Failed to fetch teams" },
      { status: 500 }
    );
  }
}

// POST /api/teams - Create a new team

async function _POST(request: NextRequest) {
  try {
    const body: TeamDTO = await request.json();

    // Validate required fields
    if (!body.name || !body.program_id || !body.project_id || !body.start_date) {
      return NextResponse.json(
        { error: "Missing required fields: name, program_id, project_id, start_date" },
        { status: 400 }
      );
    }

    const team = await prisma.team.create({
      data: {
        name: body.name,
        description: body.description || null,
        programId: body.program_id,
        projectId: body.project_id,
        startDate: new Date(body.start_date),
        endDate: body.end_date ? new Date(body.end_date) : null,
        isActive: body.is_active !== undefined ? body.is_active : true,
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

    return NextResponse.json(teamDTO, { status: 201 });
  } catch (error) {
    console.error("Error creating team:", error);
    return NextResponse.json(
      { error: "Failed to create team" },
      { status: 500 }
    );
  }
}


export const GET = withApiGuard(_GET);
export const POST = withApiGuard(_POST);
