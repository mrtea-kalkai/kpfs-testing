import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ProgramIncrementDTO } from "@/lib/types";

// GET /api/program-increments/[id] - Get a single program increment
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const programIncrement = await prisma.programIncrement.findUnique({
      where: { id: params.id },
    });

    if (!programIncrement) {
      return NextResponse.json({ error: "Program increment not found" }, { status: 404 });
    }

    const programIncrementDTO = {
      id: programIncrement.id,
      name: programIncrement.name,
      program_id: programIncrement.programId,
      start_date: programIncrement.startDate.toISOString(),
      end_date: programIncrement.endDate.toISOString(),
      is_active: programIncrement.isActive,
      created_date: programIncrement.createdDate.toISOString(),
      updated_date: programIncrement.updatedDate.toISOString(),
    };

    return NextResponse.json(programIncrementDTO);
  } catch (error) {
    console.error("Error fetching program increment:", error);
    return NextResponse.json(
      { error: "Failed to fetch program increment" },
      { status: 500 }
    );
  }
}

// PATCH /api/program-increments/[id] - Update a program increment

async function _PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const body: Partial<ProgramIncrementDTO> = await request.json();

    const programIncrement = await prisma.programIncrement.update({
      where: { id: params.id },
      data: {
        ...(body.name !== undefined && { name: body.name }),
        ...(body.program_id !== undefined && { programId: body.program_id }),
        ...(body.start_date !== undefined && {
          startDate: new Date(body.start_date),
        }),
        ...(body.end_date !== undefined && {
          endDate: new Date(body.end_date),
        }),
        ...(body.is_active !== undefined && { isActive: body.is_active }),
      },
    });

    const programIncrementDTO = {
      id: programIncrement.id,
      name: programIncrement.name,
      program_id: programIncrement.programId,
      start_date: programIncrement.startDate.toISOString(),
      end_date: programIncrement.endDate.toISOString(),
      is_active: programIncrement.isActive,
      created_date: programIncrement.createdDate.toISOString(),
      updated_date: programIncrement.updatedDate.toISOString(),
    };

    return NextResponse.json(programIncrementDTO);
  } catch (error) {
    console.error("Error updating program increment:", error);
    return NextResponse.json(
      { error: "Failed to update program increment" },
      { status: 500 }
    );
  }
}

// DELETE /api/program-increments/[id] - Delete a program increment

async function _DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    // First check if PI exists and has related data
    const pi = await prisma.programIncrement.findUnique({
      where: { id: params.id },
      include: {
        sprints: true,
        resourcePlans: true,
      },
    });

    if (!pi) {
      return NextResponse.json(
        { error: "Program Increment not found" },
        { status: 404 }
      );
    }

    // Log info about related data
    if (pi.sprints.length > 0 || pi.resourcePlans.length > 0) {
      console.log(
        `PI has ${pi.sprints.length} sprints and ${pi.resourcePlans.length} resource plans that will be handled by cascade/set null rules`
      );
    }

    // Delete the PI (related data will be handled by database constraints)
    await prisma.programIncrement.delete({
      where: { id: params.id },
    });

    return NextResponse.json({
      success: true,
      message: "Program Increment deleted successfully",
    });
  } catch (error) {
    console.error("Error deleting program increment:", error);

    // Provide more detailed error information
    if (error instanceof Error) {
      return NextResponse.json(
        {
          error: "Failed to delete program increment",
          details: error.message,
        },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { error: "Failed to delete program increment" },
      { status: 500 }
    );
  }
}


export const DELETE = withApiGuard(_DELETE);
export const GET = withApiGuard(_GET);
export const PATCH = withApiGuard(_PATCH);
