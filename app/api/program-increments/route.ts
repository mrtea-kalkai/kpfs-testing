import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ProgramIncrementDTO } from "@/lib/types";

// GET /api/program-increments - List all program increments (optionally filtered by program_id)
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const programId = searchParams.get("program_id");

    const programIncrements = await prisma.programIncrement.findMany({
      where: programId ? { programId } : undefined,
      orderBy: {
        startDate: "asc",
      },
    });

    const programIncrementsDTO = programIncrements.map((pi) => ({
      id: pi.id,
      name: pi.name,
      program_id: pi.programId,
      start_date: pi.startDate.toISOString(),
      end_date: pi.endDate.toISOString(),
      is_active: pi.isActive,
      created_date: pi.createdDate.toISOString(),
      updated_date: pi.updatedDate.toISOString(),
    }));

    return NextResponse.json(programIncrementsDTO);
  } catch (error) {
    console.error("Error fetching program increments:", error);
    return NextResponse.json(
      { error: "Failed to fetch program increments" },
      { status: 500 }
    );
  }
}

// POST /api/program-increments - Create a new program increment

async function _POST(request: NextRequest) {
  try {
    const body: ProgramIncrementDTO = await request.json();

    // Validate required fields
    if (!body.name || !body.program_id || !body.start_date || !body.end_date) {
      return NextResponse.json(
        { error: "Missing required fields: name, program_id, start_date, end_date" },
        { status: 400 }
      );
    }

    const programIncrement = await prisma.programIncrement.create({
      data: {
        name: body.name,
        programId: body.program_id,
        startDate: new Date(body.start_date),
        endDate: new Date(body.end_date),
        isActive: body.is_active !== undefined ? body.is_active : true,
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

    return NextResponse.json(programIncrementDTO, { status: 201 });
  } catch (error) {
    console.error("Error creating program increment:", error);
    return NextResponse.json(
      { error: "Failed to create program increment" },
      { status: 500 }
    );
  }
}


export const GET = withApiGuard(_GET);
export const POST = withApiGuard(_POST);
