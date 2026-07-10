import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { SprintDTO } from "@/lib/types";

// GET /api/sprints - List all sprints (optionally filtered by program_increment_id)
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const programIncrementId = searchParams.get("program_increment_id");

    const sprints = await prisma.sprint.findMany({
      where: programIncrementId ? { programIncrementId } : undefined,
      orderBy: {
        startDate: "asc",
      },
    });

    const sprintsDTO = sprints.map((sprint) => ({
      id: sprint.id,
      name: sprint.name,
      program_increment_id: sprint.programIncrementId,
      start_date: sprint.startDate.toISOString(),
      end_date: sprint.endDate.toISOString(),
      is_active: sprint.isActive,
      created_date: sprint.createdDate.toISOString(),
      updated_date: sprint.updatedDate.toISOString(),
    }));

    return NextResponse.json(sprintsDTO);
  } catch (error) {
    console.error("Error fetching sprints:", error);
    return NextResponse.json(
      { error: "Failed to fetch sprints" },
      { status: 500 }
    );
  }
}

// POST /api/sprints - Create a new sprint

async function _POST(request: NextRequest) {
  try {
    const body: SprintDTO = await request.json();

    // Validate required fields
    if (!body.name || !body.program_increment_id || !body.start_date || !body.end_date) {
      return NextResponse.json(
        { error: "Missing required fields: name, program_increment_id, start_date, end_date" },
        { status: 400 }
      );
    }

    const sprint = await prisma.sprint.create({
      data: {
        name: body.name,
        programIncrementId: body.program_increment_id,
        startDate: new Date(body.start_date),
        endDate: new Date(body.end_date),
        isActive: body.is_active !== undefined ? body.is_active : true,
      },
    });

    const sprintDTO = {
      id: sprint.id,
      name: sprint.name,
      program_increment_id: sprint.programIncrementId,
      start_date: sprint.startDate.toISOString(),
      end_date: sprint.endDate.toISOString(),
      is_active: sprint.isActive,
      created_date: sprint.createdDate.toISOString(),
      updated_date: sprint.updatedDate.toISOString(),
    };

    return NextResponse.json(sprintDTO, { status: 201 });
  } catch (error) {
    console.error("Error creating sprint:", error);
    return NextResponse.json(
      { error: "Failed to create sprint" },
      { status: 500 }
    );
  }
}


export const GET = withApiGuard(_GET);
export const POST = withApiGuard(_POST);
