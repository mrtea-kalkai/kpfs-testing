import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

export const dynamic = "force-dynamic";

// TZ-sicheres Parsen eines yyyy-MM-dd Strings als UTC-Mitternacht, damit der
// Kalendertag unabhängig von der Server-Zeitzone stabil bleibt.
function parseBookingDate(s: string): Date {
  const datePart = s.length >= 10 ? s.slice(0, 10) : s;
  return new Date(`${datePart}T00:00:00.000Z`);
}

const ImportRowSchema = z.object({
  personnel_number: z.string(),
  employee_name: z.string().nullable().optional(),
  booking_date: z.string(),
  sender_cost_center: z.string().nullable().optional(),
  service_type: z.string().nullable().optional(),
  service_type_code: z.string().nullable().optional(),
  psp_element: z.string().nullable().optional(),
  accounting_text: z.string().nullable().optional(),
  short_text: z.string().nullable().optional(),
  long_text: z.string().nullable().optional(),
  hours: z.number().nullable().optional(),
  status: z.string().nullable().optional(),
  program_id: z.string().uuid().nullable().optional(),
});

const ImportRequestSchema = z.object({
  rows: z.array(ImportRowSchema),
  date_from: z.string(), // ISO date yyyy-MM-dd
  date_to: z.string(),   // ISO date yyyy-MM-dd
  program_id: z.string().uuid().nullable().optional(),
});

async function _POST(request: NextRequest) {
  try {
    const body = await request.json();
    const data = ImportRequestSchema.parse(body);

    const dateFrom = parseBookingDate(data.date_from);
    const dateTo = parseBookingDate(data.date_to);

    if (isNaN(dateFrom.getTime()) || isNaN(dateTo.getTime())) {
      return NextResponse.json(
        { success: false, error: "Ungültiges Zeitfenster (Datum von / Datum bis)." },
        { status: 400 },
      );
    }

    if (dateFrom > dateTo) {
      return NextResponse.json(
        { success: false, error: "\"Datum von\" darf nicht nach \"Datum bis\" liegen." },
        { status: 400 },
      );
    }

    // ========================================================================
    // Transactional: delete range then bulk-insert – all or nothing
    // ========================================================================
    const result = await prisma.$transaction(async (tx) => {
      // 1) Delete all existing records in the given date range
      const deleted = await tx.actualHour.deleteMany({
        where: {
          bookingDate: {
            gte: dateFrom,
            lte: dateTo,
          },
        },
      });

      // 2) Insert all new rows
      let created = 0;
      for (const row of data.rows) {
        const bookingDate = parseBookingDate(row.booking_date);
        const programId = row.program_id || data.program_id || null;

        await tx.actualHour.create({
          data: {
            personnelNumber: row.personnel_number,
            employeeName: row.employee_name,
            bookingDate: bookingDate,
            senderCostCenter: row.sender_cost_center || null,
            serviceType: row.service_type || null,
            serviceTypeCode: row.service_type_code,
            pspElement: row.psp_element || null,
            accountingText: row.accounting_text || null,
            shortText: row.short_text || null,
            longText: row.long_text || null,
            hours: row.hours,
            status: row.status,
            programId: programId,
            importDate: new Date(),
            hasErrors: false,
          },
        });
        created++;
      }

      return { deleted: deleted.count, created };
    }, {
      timeout: 120000,
    });

    return NextResponse.json({
      success: true,
      deleted: result.deleted,
      created: result.created,
      total: data.rows.length,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: "Ungültige Datenstruktur",
          details: error.issues.map((issue) => ({
            field: issue.path.join("."),
            message: issue.message,
          })),
        },
        { status: 400 },
      );
    }

    console.error("Error importing actual hours:", error);

    const errMsg = error instanceof Error ? error.message : String(error);
    const userMessage =
      "Import fehlgeschlagen – Es wurden keine Daten gespeichert. Die Transaktion wurde zurückgerollt.";

    return NextResponse.json(
      {
        success: false,
        error: userMessage,
        detail: process.env.NODE_ENV === "development" ? errMsg : undefined,
      },
      { status: 500 },
    );
  }
}


export const POST = withApiGuard(_POST);
