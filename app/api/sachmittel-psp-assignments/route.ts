import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

export interface SachmittelPspAssignmentDTO {
  id: string;
  program_id: string | null;
  row_key: string;
  psp_element: string;
}

// GET /api/sachmittel-psp-assignments?program_id=...
// Returns all explicit PSP-Element assignments (optionally scoped to a program).
async function _GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const programId = searchParams.get("program_id");

    const rows = await prisma.sachmittelPspAssignment.findMany({
      where: {
        ...(programId ? { programId } : {}),
      },
    });

    const dto: SachmittelPspAssignmentDTO[] = rows.map((r) => ({
      id: r.id,
      program_id: r.programId,
      row_key: r.rowKey,
      psp_element: r.pspElement,
    }));

    return NextResponse.json(dto);
  } catch (error) {
    console.error("Error fetching Sachmittel PSP assignments:", error);
    return NextResponse.json(
      { error: "Failed to fetch Sachmittel PSP assignments" },
      { status: 500 }
    );
  }
}

// POST /api/sachmittel-psp-assignments
// Body: { row_key: string, program_id?: string | null, psp_element: string | null }
// - When psp_element is a non-empty string, the assignment is upserted.
// - When psp_element is null / empty, any existing assignment for the row_key is removed.
async function _POST(request: NextRequest) {
  try {
    const body = await request.json();
    const rowKey: string | undefined = body?.row_key;
    const programId: string | null = body?.program_id ?? null;
    const rawPsp: unknown = body?.psp_element;
    const pspElement =
      typeof rawPsp === "string" && rawPsp.trim().length > 0
        ? rawPsp.trim()
        : null;

    if (!rowKey || typeof rowKey !== "string") {
      return NextResponse.json(
        { error: "row_key is required" },
        { status: 400 }
      );
    }

    if (pspElement === null) {
      // Removal: delete any existing assignment for this row.
      await prisma.sachmittelPspAssignment.deleteMany({
        where: { rowKey },
      });
      return NextResponse.json({ ok: true, deleted: true });
    }

    const saved = await prisma.sachmittelPspAssignment.upsert({
      where: { rowKey },
      update: { pspElement, programId },
      create: { rowKey, pspElement, programId },
    });

    const dto: SachmittelPspAssignmentDTO = {
      id: saved.id,
      program_id: saved.programId,
      row_key: saved.rowKey,
      psp_element: saved.pspElement,
    };

    return NextResponse.json(dto);
  } catch (error) {
    console.error("Error saving Sachmittel PSP assignment:", error);
    return NextResponse.json(
      { error: "Failed to save Sachmittel PSP assignment" },
      { status: 500 }
    );
  }
}

export const GET = withApiGuard(_GET);
export const POST = withApiGuard(_POST);
