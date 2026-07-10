import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const EntryCreateSchema = z.object({
  start_date: z.string(),
  end_date: z.string(),
  entry_type: z.enum(["Feiertag", "Abwesenheit"]),
  description: z.string().nullable().optional(),
});

const EntryUpdateSchema = z.object({
  start_date: z.string().optional(),
  end_date: z.string().optional(),
  entry_type: z.enum(["Feiertag", "Abwesenheit"]).optional(),
  description: z.string().nullable().optional(),
});

interface StandardCalendarEntryRow {
  id: string;
  startDate: Date;
  endDate: Date;
  entryType: string;
  description: string | null;
  createdDate: Date;
  updatedDate: Date;
}

function toDTO(e: StandardCalendarEntryRow) {
  return {
    id: e.id,
    start_date: e.startDate.toISOString().split("T")[0],
    end_date: e.endDate.toISOString().split("T")[0],
    entry_type: e.entryType,
    description: e.description,
    created_date: e.createdDate.toISOString(),
    updated_date: e.updatedDate.toISOString(),
  };
}

/**
 * Standardkalender priority: Feiertag has higher priority than Abwesenheit.
 *
 * Entries of *different* priority (Feiertag vs. Abwesenheit) may overlap — in
 * that case only the higher-priority type is shown in the calendar view. But
 * two entries of the *same* type/priority must NOT overlap, since that would be
 * a genuine double-booking. This helper returns an error message when such a
 * same-priority overlap exists, or `null` when the range is free.
 */
async function findSamePriorityOverlap(
  startDate: Date,
  endDate: Date,
  entryType: string,
  excludeId: string | null
): Promise<string | null> {
  const overlapping = await prisma.standardCalendarEntry.findMany({
    where: {
      entryType,
      AND: [{ startDate: { lte: endDate } }, { endDate: { gte: startDate } }],
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    orderBy: { startDate: "asc" },
  });

  if (overlapping.length === 0) return null;

  const first = overlapping[0];
  const s = first.startDate.toISOString().split("T")[0];
  const e = first.endDate.toISOString().split("T")[0];
  const zeitraum = s === e ? s : `${s} – ${e}`;
  return `Es existiert bereits ein "${entryType}"-Eintrag (${zeitraum}), der sich mit diesem Zeitraum überschneidet. Einträge mit gleicher Priorität dürfen sich nicht überlappen.`;
}


async function _GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const id = searchParams.get("id");
    const year = searchParams.get("year");
    const month = searchParams.get("month");
    const entryType = searchParams.get("entry_type");

    if (id) {
      const entry = await prisma.standardCalendarEntry.findUnique({
        where: { id },
      });
      if (!entry) {
        return NextResponse.json({ error: "Entry not found" }, { status: 404 });
      }
      return NextResponse.json(toDTO(entry));
    }

    const where: {
      entryType?: string;
      OR?: Array<{
        startDate?: { gte?: Date; lte?: Date };
        endDate?: { gte?: Date; lte?: Date };
        AND?: Array<{ startDate?: { lte: Date }; endDate?: { gte: Date } }>;
      }>;
    } = {};

    if (entryType) {
      where.entryType = entryType;
    }

    if (year) {
      const y = parseInt(year, 10);
      let rangeStart: Date;
      let rangeEnd: Date;
      if (month && month !== "all") {
        const m = parseInt(month, 10);
        rangeStart = new Date(Date.UTC(y, m - 1, 1));
        rangeEnd = new Date(Date.UTC(y, m, 0, 23, 59, 59));
      } else {
        rangeStart = new Date(Date.UTC(y, 0, 1));
        rangeEnd = new Date(Date.UTC(y, 11, 31, 23, 59, 59));
      }
      // Overlap: startDate <= rangeEnd AND endDate >= rangeStart
      where.OR = [
        {
          AND: [
            { startDate: { lte: rangeEnd } },
            { endDate: { gte: rangeStart } },
          ],
        },
      ];
    }

    const entries = await prisma.standardCalendarEntry.findMany({
      where,
      orderBy: { startDate: "asc" },
    });

    return NextResponse.json(entries.map(toDTO));
  } catch (error) {
    console.error("Error fetching standard calendar entries:", error);
    return NextResponse.json(
      { error: "Failed to fetch entries" },
      { status: 500 }
    );
  }
}

async function _POST(request: NextRequest) {
  try {
    const body = await request.json();
    const data = EntryCreateSchema.parse(body);

    const startDate = new Date(data.start_date);
    const endDate = new Date(data.end_date);
    if (endDate < startDate) {
      return NextResponse.json(
        { error: "end_date must be on or after start_date" },
        { status: 400 }
      );
    }

    const conflict = await findSamePriorityOverlap(
      startDate,
      endDate,
      data.entry_type,
      null
    );
    if (conflict) {
      return NextResponse.json({ error: conflict }, { status: 409 });
    }

    const created = await prisma.standardCalendarEntry.create({
      data: {
        startDate,
        endDate,
        entryType: data.entry_type,
        description: data.description ?? null,
      },
    });

    return NextResponse.json(toDTO(created), { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid request data", details: error.issues },
        { status: 400 }
      );
    }
    console.error("Error creating standard calendar entry:", error);
    return NextResponse.json(
      { error: "Failed to create entry" },
      { status: 500 }
    );
  }
}

async function _PATCH(request: NextRequest) {
  try {
    const id = request.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Entry ID required" }, { status: 400 });
    }

    const body = await request.json();
    const data = EntryUpdateSchema.parse(body);

    // Determine the effective values after the update so we can validate the
    // same-priority overlap rule against the entry's final state.
    const existing = await prisma.standardCalendarEntry.findUnique({
      where: { id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Entry not found" }, { status: 404 });
    }

    const effStart = data.start_date
      ? new Date(data.start_date)
      : existing.startDate;
    const effEnd = data.end_date ? new Date(data.end_date) : existing.endDate;
    const effType = data.entry_type ?? existing.entryType;

    if (effEnd < effStart) {
      return NextResponse.json(
        { error: "end_date must be on or after start_date" },
        { status: 400 }
      );
    }

    const conflict = await findSamePriorityOverlap(
      effStart,
      effEnd,
      effType,
      id
    );
    if (conflict) {
      return NextResponse.json({ error: conflict }, { status: 409 });
    }

    const updateData: {
      startDate?: Date;
      endDate?: Date;
      entryType?: string;
      description?: string | null;
    } = {};
    if (data.start_date) updateData.startDate = new Date(data.start_date);
    if (data.end_date) updateData.endDate = new Date(data.end_date);
    if (data.entry_type) updateData.entryType = data.entry_type;
    if (data.description !== undefined) updateData.description = data.description ?? null;

    const updated = await prisma.standardCalendarEntry.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json(toDTO(updated));
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid request data", details: error.issues },
        { status: 400 }
      );
    }
    console.error("Error updating standard calendar entry:", error);
    return NextResponse.json(
      { error: "Failed to update entry" },
      { status: 500 }
    );
  }
}

async function _DELETE(request: NextRequest) {
  try {
    const id = request.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Entry ID required" }, { status: 400 });
    }

    await prisma.standardCalendarEntry.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting standard calendar entry:", error);
    return NextResponse.json(
      { error: "Failed to delete entry" },
      { status: 500 }
    );
  }
}


export const DELETE = withApiGuard(_DELETE);
export const GET = withApiGuard(_GET);
export const PATCH = withApiGuard(_PATCH);
export const POST = withApiGuard(_POST);
