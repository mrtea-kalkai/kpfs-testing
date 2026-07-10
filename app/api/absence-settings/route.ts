import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireWrite } from "@/lib/permissions-server";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Absence settings — currently only the "Grenztag" (cutoff date).
 *
 * The underlying table (`absence_settings`) is a singleton guarded by the
 * `singleton` boolean column (always `true`), so there is at most one row.
 */

function toISODate(d: Date | null): string | null {
  if (!d) return null;
  return d.toISOString().split("T")[0];
}

async function _GET() {
  try {
    const settings = await prisma.absenceSettings.findUnique({
      where: { singleton: true },
    });
    return NextResponse.json({
      cutoff_date: settings ? toISODate(settings.cutoffDate) : null,
    });
  } catch (error) {
    console.error("Error fetching absence settings:", error);
    return NextResponse.json(
      { error: "Failed to fetch absence settings" },
      { status: 500 },
    );
  }
}

const UpdateSchema = z.object({
  // null clears the cutoff (no limit); a "YYYY-MM-DD" string sets it.
  cutoff_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "cutoff_date must be YYYY-MM-DD")
    .nullable(),
});

async function _PUT(request: NextRequest) {
  // Only users who may write the standard calendar (KPFS administrators) may
  // change the Grenztag.
  const forbidden = await requireWrite("planung.standardkalender");
  if (forbidden) return forbidden;

  try {
    const body = await request.json();
    const data = UpdateSchema.parse(body);

    // Build a UTC-midnight Date for the DATE column to avoid timezone shifts.
    const cutoff = data.cutoff_date
      ? new Date(`${data.cutoff_date}T00:00:00.000Z`)
      : null;

    const saved = await prisma.absenceSettings.upsert({
      where: { singleton: true },
      create: { singleton: true, cutoffDate: cutoff },
      update: { cutoffDate: cutoff },
    });

    return NextResponse.json({ cutoff_date: toISODate(saved.cutoffDate) });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid request data", details: error.issues },
        { status: 400 },
      );
    }
    console.error("Error updating absence settings:", error);
    return NextResponse.json(
      { error: "Failed to update absence settings" },
      { status: 500 },
    );
  }
}

export const GET = withApiGuard(_GET);
export const PUT = withApiGuard(_PUT);
