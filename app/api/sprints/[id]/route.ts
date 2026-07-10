import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { SprintDTO } from "@/lib/types";

// GET /api/sprints/[id] - Get a single sprint
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const sprint = await prisma.sprint.findUnique({
      where: { id: params.id },
    });

    if (!sprint) {
      return NextResponse.json({ error: "Sprint not found" }, { status: 404 });
    }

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

    return NextResponse.json(sprintDTO);
  } catch (error) {
    console.error("Error fetching sprint:", error);
    return NextResponse.json(
      { error: "Failed to fetch sprint" },
      { status: 500 }
    );
  }
}

// PATCH /api/sprints/[id] - Update a sprint

async function _PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const body: Partial<SprintDTO> = await request.json();

    const sprint = await prisma.sprint.update({
      where: { id: params.id },
      data: {
        ...(body.name !== undefined && { name: body.name }),
        ...(body.program_increment_id !== undefined && { programIncrementId: body.program_increment_id }),
        ...(body.start_date !== undefined && {
          startDate: new Date(body.start_date),
        }),
        ...(body.end_date !== undefined && {
          endDate: new Date(body.end_date),
        }),
        ...(body.is_active !== undefined && { isActive: body.is_active }),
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

    return NextResponse.json(sprintDTO);
  } catch (error) {
    console.error("Error updating sprint:", error);
    return NextResponse.json(
      { error: "Failed to update sprint" },
      { status: 500 }
    );
  }
}

// DELETE /api/sprints/[id] - Delete a sprint

async function _DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    // First check if sprint exists
    const sprint = await prisma.sprint.findUnique({
      where: { id: params.id },
      include: {
        resourcePlans: true,
      },
    });

    if (!sprint) {
      return NextResponse.json({ error: "Sprint not found" }, { status: 404 });
    }

    // Log info about resource plans
    if (sprint.resourcePlans.length > 0) {
      console.log(`Sprint has ${sprint.resourcePlans.length} resource plans that will be updated (sprint_id set to null)`);
    }

    // Delete the sprint (resource plans will have their sprint_id set to null due to onDelete: SetNull)
    await prisma.sprint.delete({
      where: { id: params.id },
    });

    return NextResponse.json({ 
      message: "Sprint deleted successfully",
      success: true 
    });
  } catch (error) {
    console.error("Error deleting sprint:", error);
    
    // Provide more detailed error information
    if (error instanceof Error) {
      return NextResponse.json(
        { 
          error: "Failed to delete sprint",
          details: error.message 
        },
        { status: 500 }
      );
    }
    
    return NextResponse.json(
      { error: "Failed to delete sprint" },
      { status: 500 }
    );
  }
}


export const DELETE = withApiGuard(_DELETE);
export const GET = withApiGuard(_GET);
export const PATCH = withApiGuard(_PATCH);
