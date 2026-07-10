import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { resolveUserIdsToMitarbeiterIds } from "@/lib/absence-resolution";

/**
 * Resolve every identifier that may have been used to store an absence for a
 * single person.
 *
 * Absences are referenced by `userId`, but two different identity systems can
 * end up in that column:
 *   - the `User` (auth) id  -> used when a person creates their own absence
 *   - the `Mitarbeiter` (HR) id -> used when a KPFS administrator creates an
 *     absence on behalf of an employee via the Mitarbeiter-Auswahl.
 *
 * These two ids differ for the same physical person, the only shared attribute
 * is the e-mail address. To make "Meine Abwesenheiten" show every absence of a
 * person regardless of who created it, we resolve the incoming id to an e-mail
 * and then collect all User-ids and Mitarbeiter-ids that share that e-mail.
 */
async function resolveAbsenceUserIds(userId: string): Promise<string[]> {
  const ids = new Set<string>([userId]);

  // Find the e-mail for the incoming id (it may be a User id or a Mitarbeiter id).
  const [user, mitarbeiter] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    }),
    prisma.mitarbeiter.findUnique({
      where: { id: userId },
      select: { email: true },
    }),
  ]);

  const email = (user?.email ?? mitarbeiter?.email)?.toLowerCase() ?? null;

  if (email) {
    const [usersByEmail, mitarbeiterByEmail] = await Promise.all([
      prisma.user.findMany({
        where: { email: { equals: email, mode: "insensitive" } },
        select: { id: true },
      }),
      prisma.mitarbeiter.findMany({
        where: { email: { equals: email, mode: "insensitive" } },
        select: { id: true },
      }),
    ]);
    for (const u of usersByEmail) ids.add(u.id);
    for (const m of mitarbeiterByEmail) ids.add(m.id);
  }

  return Array.from(ids);
}

// GET /api/absences - List absences with optional filters
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const id = searchParams.get("id");
    const userId = searchParams.get("user_id");
    const status = searchParams.get("status");
    const year = searchParams.get("year");
    const month = searchParams.get("month");
    const resolveMitarbeiter = searchParams.get("resolve_mitarbeiter") === "true";

    // Get single absence by ID
    if (id) {
      const absence = await prisma.absence.findUnique({
        where: { id },
      });

      if (!absence) {
        return NextResponse.json(
          { error: "Absence not found" },
          { status: 404 }
        );
      }

      const absenceDTO = {
        id: absence.id,
        user_id: absence.userId,
        user_name: absence.userName,
        start_date: absence.startDate.toISOString().split('T')[0],
        end_date: absence.endDate.toISOString().split('T')[0],
        absence_percentage: absence.absencePercentage,
        absence_type: absence.absenceType,
        description: absence.description,
        status: absence.status,
        approved_by: absence.approvedBy,
        approved_date: absence.approvedDate?.toISOString(),
        created_date: absence.createdDate.toISOString(),
        updated_date: absence.updatedDate.toISOString(),
      };

      return NextResponse.json(absenceDTO);
    }

    // List absences with optional filters
    const whereClause: any = {};
    if (userId) {
      // Resolve every identifier that may belong to the same person so that
      // absences created by the user themselves AND those created by a KPFS
      // administrator (via the Mitarbeiter-Auswahl) are all returned.
      const userIds = await resolveAbsenceUserIds(userId);
      whereClause.userId = { in: userIds };
    }
    if (status) {
      whereClause.status = status;
    }

    // Year / month overlap filter: an absence is included when its
    // [startDate, endDate] range overlaps with the requested period.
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
      whereClause.AND = [
        { startDate: { lte: rangeEnd } },
        { endDate: { gte: rangeStart } },
      ];
    }

    const absences = await prisma.absence.findMany({
      where: whereClause,
      orderBy: {
        startDate: "desc",
      },
    });

    const absencesDTO = absences.map((absence) => ({
      id: absence.id,
      user_id: absence.userId,
      user_name: absence.userName,
      start_date: absence.startDate.toISOString().split('T')[0],
      end_date: absence.endDate.toISOString().split('T')[0],
      absence_percentage: absence.absencePercentage,
      absence_type: absence.absenceType,
      description: absence.description,
      status: absence.status,
      approved_by: absence.approvedBy,
      approved_date: absence.approvedDate?.toISOString(),
      created_date: absence.createdDate.toISOString(),
      updated_date: absence.updatedDate.toISOString(),
    }));

    // Optionally enrich each absence with the resolved Mitarbeiter (HR) id so
    // that the personnel planning can match absences to planning rows that
    // reference a `mitarbeiter_id`. An absence's `userId` may already be a
    // Mitarbeiter id (admin-created) or a User id (self-created) — the only
    // shared attribute is the e-mail address.
    if (resolveMitarbeiter && absencesDTO.length > 0) {
      const userIdToMitarbeiterId = await resolveUserIdsToMitarbeiterIds(
        absencesDTO.map((a) => a.user_id)
      );

      const enriched = absencesDTO.map((a) => ({
        ...a,
        mitarbeiter_id: userIdToMitarbeiterId.get(a.user_id) ?? null,
      }));

      return NextResponse.json(enriched);
    }

    return NextResponse.json(absencesDTO);
  } catch (error) {
    console.error("Error fetching absences:", error);
    return NextResponse.json(
      { error: "Failed to fetch absences" },
      { status: 500 }
    );
  }
}

// POST /api/absences - Create a new absence request

async function _POST(request: NextRequest) {
  try {
    const body = await request.json();

    const schema = z.object({
      user_id: z.string().uuid(),
      user_name: z.string().min(1),
      start_date: z.string(),
      end_date: z.string(),
      absence_percentage: z.number().int().min(0).max(100).optional().default(100),
      absence_type: z.enum(['Abwesenheit', 'Urlaub', 'Krankheit', 'Fortbildung', 'Sonstiges']),
      description: z.string().nullable().optional(),
      status: z.enum(['Eingereicht', 'Genehmigt', 'Abgelehnt']).optional().default('Eingereicht'),
    });

    const data = schema.parse(body);

    const newAbsence = await prisma.absence.create({
      data: {
        userId: data.user_id,
        userName: data.user_name,
        startDate: new Date(data.start_date),
        endDate: new Date(data.end_date),
        absencePercentage: data.absence_percentage,
        absenceType: data.absence_type,
        description: data.description,
        status: data.status,
      },
    });

    const absenceDTO = {
      id: newAbsence.id,
      user_id: newAbsence.userId,
      user_name: newAbsence.userName,
      start_date: newAbsence.startDate.toISOString().split('T')[0],
      end_date: newAbsence.endDate.toISOString().split('T')[0],
      absence_percentage: newAbsence.absencePercentage,
      absence_type: newAbsence.absenceType,
      description: newAbsence.description,
      status: newAbsence.status,
      approved_by: newAbsence.approvedBy,
      approved_date: newAbsence.approvedDate?.toISOString(),
      created_date: newAbsence.createdDate.toISOString(),
      updated_date: newAbsence.updatedDate.toISOString(),
    };

    return NextResponse.json(absenceDTO, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid request data", details: error.issues },
        { status: 400 }
      );
    }
    console.error("Error creating absence:", error);
    return NextResponse.json(
      { error: "Failed to create absence" },
      { status: 500 }
    );
  }
}

// PATCH /api/absences - Update an absence (approve/reject)

async function _PATCH(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { error: "Absence ID is required" },
        { status: 400 }
      );
    }

    const body = await request.json();

    const schema = z.object({
      start_date: z.string().optional(),
      end_date: z.string().optional(),
      absence_percentage: z.number().int().min(0).max(100).optional(),
      absence_type: z
        .enum(['Abwesenheit', 'Urlaub', 'Krankheit', 'Fortbildung', 'Sonstiges'])
        .optional(),
      description: z.string().nullable().optional(),
      status: z.enum(['Eingereicht', 'Genehmigt', 'Abgelehnt']).optional(),
      approved_by: z.string().optional(),
      approved_date: z.string().optional(),
    });

    const data = schema.parse(body);

    const updateData: any = {};
    if (data.start_date) {
      updateData.startDate = new Date(data.start_date);
    }
    if (data.end_date) {
      updateData.endDate = new Date(data.end_date);
    }
    if (data.absence_percentage !== undefined) {
      updateData.absencePercentage = data.absence_percentage;
    }
    if (data.absence_type) {
      updateData.absenceType = data.absence_type;
    }
    if (data.description !== undefined) {
      updateData.description = data.description;
    }
    if (data.status) {
      updateData.status = data.status;
    }
    if (data.approved_by) {
      updateData.approvedBy = data.approved_by;
    }
    if (data.approved_date) {
      updateData.approvedDate = new Date(data.approved_date);
    }

    const updatedAbsence = await prisma.absence.update({
      where: { id },
      data: updateData,
    });

    const absenceDTO = {
      id: updatedAbsence.id,
      user_id: updatedAbsence.userId,
      user_name: updatedAbsence.userName,
      start_date: updatedAbsence.startDate.toISOString().split('T')[0],
      end_date: updatedAbsence.endDate.toISOString().split('T')[0],
      absence_percentage: updatedAbsence.absencePercentage,
      absence_type: updatedAbsence.absenceType,
      description: updatedAbsence.description,
      status: updatedAbsence.status,
      approved_by: updatedAbsence.approvedBy,
      approved_date: updatedAbsence.approvedDate?.toISOString(),
      created_date: updatedAbsence.createdDate.toISOString(),
      updated_date: updatedAbsence.updatedDate.toISOString(),
    };

    return NextResponse.json(absenceDTO);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid request data", details: error.issues },
        { status: 400 }
      );
    }
    console.error("Error updating absence:", error);
    return NextResponse.json(
      { error: "Failed to update absence" },
      { status: 500 }
    );
  }
}

async function _DELETE(request: NextRequest) {
  try {
    const id = request.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json(
        { error: "Absence ID is required" },
        { status: 400 }
      );
    }

    await prisma.absence.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting absence:", error);
    return NextResponse.json(
      { error: "Failed to delete absence" },
      { status: 500 }
    );
  }
}


export const DELETE = withApiGuard(_DELETE);
export const GET = withApiGuard(_GET);
export const PATCH = withApiGuard(_PATCH);
export const POST = withApiGuard(_POST);
