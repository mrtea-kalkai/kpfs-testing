import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ProgramDTO } from "@/lib/types";

// GET /api/programs - List all programs
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(request: NextRequest) {
  try {
    const programs = await prisma.program.findMany({
      orderBy: {
        name: "asc",
      },
    });

    const programsDTO = programs.map((program) => ({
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
    }));

    return NextResponse.json(programsDTO);
  } catch (error) {
    console.error("Error fetching programs:", error);
    return NextResponse.json(
      { error: "Failed to fetch programs" },
      { status: 500 }
    );
  }
}

// POST /api/programs - Create a new program

async function _POST(request: NextRequest) {
  try {
    const body: ProgramDTO = await request.json();

    // Validate required fields
    if (!body.name || !body.program_shortcut) {
      return NextResponse.json(
        { error: "Missing required fields: name, program_shortcut" },
        { status: 400 }
      );
    }

    const program = await prisma.program.create({
      data: {
        name: body.name,
        programShortcut: body.program_shortcut,
        description: body.description || null,
        status: body.status || "planning",
        startDate: body.start_date ? new Date(body.start_date) : null,
        endDate: body.end_date ? new Date(body.end_date) : null,
        initializationStartDate: body.initialization_start_date ? new Date(body.initialization_start_date) : null,
        initializationEndDate: body.initialization_end_date ? new Date(body.initialization_end_date) : null,
        executionStartDate: body.execution_start_date ? new Date(body.execution_start_date) : null,
        executionEndDate: body.execution_end_date ? new Date(body.execution_end_date) : null,
        closureStartDate: body.closure_start_date ? new Date(body.closure_start_date) : null,
        closureEndDate: body.closure_end_date ? new Date(body.closure_end_date) : null,
        totalBudget: body.total_budget,
        programManager: body.program_manager || null,
        priority: body.priority || "medium",
        attendanceFactor: body.attendance_factor,
        dailyHours: body.daily_hours || 8.4,
        piCadence: body.pi_cadence || 10,
        deadline: body.deadline ? new Date(body.deadline) : null,
        pmo: body.pmo || null,
        isActive: body.is_active !== undefined ? body.is_active : true,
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

    return NextResponse.json(programDTO, { status: 201 });
  } catch (error) {
    console.error("Error creating program:", error);
    return NextResponse.json(
      { error: "Failed to create program" },
      { status: 500 }
    );
  }
}


export const GET = withApiGuard(_GET);
export const POST = withApiGuard(_POST);
