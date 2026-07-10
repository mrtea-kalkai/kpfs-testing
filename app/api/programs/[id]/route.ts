import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ProgramDTO } from "@/lib/types";

// GET /api/programs/[id] - Get a single program
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const program = await prisma.program.findUnique({
      where: { id: params.id },
    });

    if (!program) {
      return NextResponse.json({ error: "Program not found" }, { status: 404 });
    }

    const programDTO = {
      id: program.id,
      name: program.name,
      program_shortcut: program.programShortcut,
      description: program.description,
      status: program.status,
      start_date: program.startDate?.toISOString(),
      end_date: program.endDate?.toISOString(),
      initialization_start_date: program.initializationStartDate?.toISOString(),
      initialization_end_date: program.initializationEndDate?.toISOString(),
      execution_start_date: program.executionStartDate?.toISOString(),
      execution_end_date: program.executionEndDate?.toISOString(),
      closure_start_date: program.closureStartDate?.toISOString(),
      closure_end_date: program.closureEndDate?.toISOString(),
      total_budget: program.totalBudget?.toNumber(),
      program_manager: program.programManager,
      priority: program.priority,
      attendance_factor: program.attendanceFactor?.toNumber(),
      daily_hours: program.dailyHours?.toNumber(),
      pi_cadence: program.piCadence,
      deadline: program.deadline?.toISOString(),
      pmo: program.pmo,
      is_active: program.isActive,
      created_date: program.createdDate.toISOString(),
      updated_date: program.updatedDate.toISOString(),
    };

    return NextResponse.json(programDTO);
  } catch (error) {
    console.error("Error fetching program:", error);
    return NextResponse.json(
      { error: "Failed to fetch program" },
      { status: 500 }
    );
  }
}

// PATCH /api/programs/[id] - Update a program

async function _PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const body: Partial<ProgramDTO> = await request.json();

    const program = await prisma.program.update({
      where: { id: params.id },
      data: {
        ...(body.name !== undefined && { name: body.name }),
        ...(body.program_shortcut !== undefined && { programShortcut: body.program_shortcut }),
        ...(body.description !== undefined && { description: body.description }),
        ...(body.status !== undefined && { status: body.status }),
        ...(body.start_date !== undefined && {
          startDate: body.start_date ? new Date(body.start_date) : null,
        }),
        ...(body.end_date !== undefined && {
          endDate: body.end_date ? new Date(body.end_date) : null,
        }),
        ...(body.initialization_start_date !== undefined && {
          initializationStartDate: body.initialization_start_date
            ? new Date(body.initialization_start_date)
            : null,
        }),
        ...(body.initialization_end_date !== undefined && {
          initializationEndDate: body.initialization_end_date
            ? new Date(body.initialization_end_date)
            : null,
        }),
        ...(body.execution_start_date !== undefined && {
          executionStartDate: body.execution_start_date
            ? new Date(body.execution_start_date)
            : null,
        }),
        ...(body.execution_end_date !== undefined && {
          executionEndDate: body.execution_end_date
            ? new Date(body.execution_end_date)
            : null,
        }),
        ...(body.closure_start_date !== undefined && {
          closureStartDate: body.closure_start_date
            ? new Date(body.closure_start_date)
            : null,
        }),
        ...(body.closure_end_date !== undefined && {
          closureEndDate: body.closure_end_date
            ? new Date(body.closure_end_date)
            : null,
        }),
        ...(body.total_budget !== undefined && { totalBudget: body.total_budget }),
        ...(body.program_manager !== undefined && { programManager: body.program_manager }),
        ...(body.priority !== undefined && { priority: body.priority }),
        ...(body.attendance_factor !== undefined && { attendanceFactor: body.attendance_factor }),
        ...(body.daily_hours !== undefined && { dailyHours: body.daily_hours }),
        ...(body.pi_cadence !== undefined && { piCadence: body.pi_cadence }),
        ...(body.deadline !== undefined && {
          deadline: body.deadline ? new Date(body.deadline) : null,
        }),
        ...(body.pmo !== undefined && { pmo: body.pmo }),
        ...(body.is_active !== undefined && { isActive: body.is_active }),
      },
    });

    const programDTO = {
      id: program.id,
      name: program.name,
      program_shortcut: program.programShortcut,
      description: program.description,
      status: program.status,
      start_date: program.startDate?.toISOString(),
      end_date: program.endDate?.toISOString(),
      initialization_start_date: program.initializationStartDate?.toISOString(),
      initialization_end_date: program.initializationEndDate?.toISOString(),
      execution_start_date: program.executionStartDate?.toISOString(),
      execution_end_date: program.executionEndDate?.toISOString(),
      closure_start_date: program.closureStartDate?.toISOString(),
      closure_end_date: program.closureEndDate?.toISOString(),
      total_budget: program.totalBudget?.toNumber(),
      program_manager: program.programManager,
      priority: program.priority,
      attendance_factor: program.attendanceFactor?.toNumber(),
      daily_hours: program.dailyHours?.toNumber(),
      pi_cadence: program.piCadence,
      deadline: program.deadline?.toISOString(),
      pmo: program.pmo,
      is_active: program.isActive,
      created_date: program.createdDate.toISOString(),
      updated_date: program.updatedDate.toISOString(),
    };

    return NextResponse.json(programDTO);
  } catch (error) {
    console.error("Error updating program:", error);
    return NextResponse.json(
      { error: "Failed to update program" },
      { status: 500 }
    );
  }
}

// DELETE /api/programs/[id] - Delete a program

async function _DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    // First check if program exists and has related data
    const program = await prisma.program.findUnique({
      where: { id: params.id },
      include: {
        programIncrements: {
          include: {
            sprints: true,
          },
        },
        projects: true,
        resourcePlans: true,
      },
    });

    if (!program) {
      return NextResponse.json(
        { error: "Program not found" },
        { status: 404 }
      );
    }

    // Log info about related data
    const sprintCount = program.programIncrements.reduce(
      (sum, pi) => sum + pi.sprints.length,
      0
    );
    console.log(
      `Program has ${program.programIncrements.length} PIs, ${sprintCount} sprints, ${program.projects.length} projects, and ${program.resourcePlans.length} resource plans that will be handled by cascade/set null rules`
    );

    // Delete the program (related data will be handled by database constraints)
    await prisma.program.delete({
      where: { id: params.id },
    });

    return NextResponse.json({
      success: true,
      message: "Program deleted successfully",
    });
  } catch (error) {
    console.error("Error deleting program:", error);

    // Provide more detailed error information
    if (error instanceof Error) {
      return NextResponse.json(
        {
          error: "Failed to delete program",
          details: error.message,
        },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { error: "Failed to delete program" },
      { status: 500 }
    );
  }
}


export const DELETE = withApiGuard(_DELETE);
export const GET = withApiGuard(_GET);
export const PATCH = withApiGuard(_PATCH);
