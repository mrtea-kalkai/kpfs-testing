import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { TeamCostRateAssignmentDTO, TeamCostRateAssignmentDTOSchema } from "@/lib/types";

// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const programId = searchParams.get("program_id");

    const whereClause = programId ? { programId } : {};

    const assignments = await prisma.teamCostRateAssignment.findMany({
      where: whereClause,
      orderBy: {
        createdDate: "desc",
      },
    });

    // Convert camelCase to snake_case for frontend compatibility
    const assignmentsDTO: TeamCostRateAssignmentDTO[] = assignments.map((a) => ({
      id: a.id,
      team_id: a.teamId,
      cost_rate_id: a.costRateId,
      program_id: a.programId,
      is_active: a.isActive,
      created_date: a.createdDate.toISOString(),
      updated_date: a.updatedDate.toISOString(),
    }));

    return NextResponse.json(assignmentsDTO);
  } catch (error: any) {
    console.error("Error fetching team cost rate assignments:", error);
    return NextResponse.json(
      { error: "Fehler beim Laden der Zuweisungen", details: error.message },
      { status: 500 }
    );
  }
}


async function _POST(request: NextRequest) {
  try {
    const body = await request.json();
    const validatedData = TeamCostRateAssignmentDTOSchema.parse(body);

    const assignment = await prisma.teamCostRateAssignment.create({
      data: {
        teamId: validatedData.team_id,
        costRateId: validatedData.cost_rate_id,
        programId: validatedData.program_id,
        isActive: validatedData.is_active ?? true,
      },
    });

    // Convert camelCase to snake_case for frontend compatibility
    const assignmentDTO: TeamCostRateAssignmentDTO = {
      id: assignment.id,
      team_id: assignment.teamId,
      cost_rate_id: assignment.costRateId,
      program_id: assignment.programId,
      is_active: assignment.isActive,
      created_date: assignment.createdDate.toISOString(),
      updated_date: assignment.updatedDate.toISOString(),
    };

    return NextResponse.json(assignmentDTO);
  } catch (error: any) {
    console.error("Error creating team cost rate assignment:", error);
    return NextResponse.json(
      { error: "Fehler beim Erstellen der Zuweisung", details: error.message },
      { status: 500 }
    );
  }
}


export const GET = withApiGuard(_GET);
export const POST = withApiGuard(_POST);
