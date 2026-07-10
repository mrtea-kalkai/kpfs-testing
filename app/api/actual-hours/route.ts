import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

// GET /api/actual-hours - List actual hours with optional filters
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

// TZ-sicheres yyyy-MM-dd Formatieren eines reinen Kalenderdatums.
// Prisma liefert @db.Date als Date in UTC-Mitternacht zurück. Wir verwenden
// daher die UTC-Komponenten, damit das Datum unabhängig von der Zeitzone
// des Servers stabil bleibt. .toISOString() ist hier riskant und wird vermieden.
function formatBookingDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// TZ-sicheres Parsen eines yyyy-MM-dd Strings als UTC-Mitternacht.
// `new Date("2025-03-14")` ist zwar laut Spec UTC, aber sobald eine Uhrzeit
// dranhängt (`"2025-03-14T00:00:00"`) wäre es lokal. Wir normalisieren hier.
function parseBookingDate(s: string): Date {
  const datePart = s.length >= 10 ? s.slice(0, 10) : s;
  return new Date(`${datePart}T00:00:00.000Z`);
}

async function _GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const id = searchParams.get("id");
    const programId = searchParams.get("program_id");
    const projectId = searchParams.get("project_id");
    const isActive = searchParams.get("is_active");

    // Get single record by ID
    if (id) {
      const actualHour = await prisma.actualHour.findUnique({
        where: { id },
      });

      if (!actualHour) {
        return NextResponse.json(
          { error: "Actual hour record not found" },
          { status: 404 }
        );
      }

      const actualHourDTO = {
        id: actualHour.id,
        program_id: actualHour.programId,
        project_id: actualHour.projectId,
        booking_date: formatBookingDate(actualHour.bookingDate),
        employee_name: actualHour.employeeName,
        personnel_number: actualHour.personnelNumber,
        psp_element: actualHour.pspElement,
        epic_name: actualHour.epicName,
        service_type: actualHour.serviceType,
        service_type_code: actualHour.serviceTypeCode,
        role_name: actualHour.roleName,
        fte_type: actualHour.fteType,
        sender_cost_center: actualHour.senderCostCenter,
        accounting_text: actualHour.accountingText,
        short_text: actualHour.shortText,
        long_text: actualHour.longText,
        hours: actualHour.hours ? Number(actualHour.hours) : null,
        calculated_costs: actualHour.calculatedCosts
          ? Number(actualHour.calculatedCosts)
          : null,
        has_errors: actualHour.hasErrors,
        status: actualHour.status,
        import_date: actualHour.importDate?.toISOString(),
        is_active: actualHour.isActive,
        created_date: actualHour.createdDate.toISOString(),
        updated_date: actualHour.updatedDate.toISOString(),
      };

      return NextResponse.json(actualHourDTO);
    }

    // List records with optional filters
    const whereClause: any = {};
    if (programId) whereClause.programId = programId;
    if (projectId) whereClause.projectId = projectId;
    if (isActive !== null && isActive !== undefined) {
      whereClause.isActive = isActive === "true";
    }

    const actualHours = await prisma.actualHour.findMany({
      where: whereClause,
      orderBy: {
        bookingDate: "desc",
      },
    });

    const actualHoursDTO = actualHours.map((actualHour) => ({
      id: actualHour.id,
      program_id: actualHour.programId,
      project_id: actualHour.projectId,
      booking_date: formatBookingDate(actualHour.bookingDate),
      employee_name: actualHour.employeeName,
      personnel_number: actualHour.personnelNumber,
      psp_element: actualHour.pspElement,
      epic_name: actualHour.epicName,
      service_type: actualHour.serviceType,
      service_type_code: actualHour.serviceTypeCode,
      role_name: actualHour.roleName,
      fte_type: actualHour.fteType,
      sender_cost_center: actualHour.senderCostCenter,
      accounting_text: actualHour.accountingText,
      short_text: actualHour.shortText,
      long_text: actualHour.longText,
      hours: actualHour.hours ? Number(actualHour.hours) : null,
      calculated_costs: actualHour.calculatedCosts
        ? Number(actualHour.calculatedCosts)
        : null,
      has_errors: actualHour.hasErrors,
      status: actualHour.status,
      import_date: actualHour.importDate?.toISOString(),
      is_active: actualHour.isActive,
      created_date: actualHour.createdDate.toISOString(),
      updated_date: actualHour.updatedDate.toISOString(),
    }));

    return NextResponse.json(actualHoursDTO);
  } catch (error) {
    console.error("Error fetching actual hours:", error);
    return NextResponse.json(
      { error: "Failed to fetch actual hours" },
      { status: 500 }
    );
  }
}

// POST /api/actual-hours - Create a new actual hour record

async function _POST(request: NextRequest) {
  try {
    const body = await request.json();

    const schema = z.object({
      program_id: z.string().uuid().nullable().optional(),
      project_id: z.string().uuid().nullable().optional(),
      booking_date: z.string(),
      employee_name: z.string().nullable().optional(),
      psp_element: z.string().nullable().optional(),
      epic_name: z.string().nullable().optional(),
      service_type: z.string().nullable().optional(),
      role_name: z.string().nullable().optional(),
      fte_type: z.string().nullable().optional(),
      hours: z.number().nullable().optional(),
      calculated_costs: z.number().nullable().optional(),
      has_errors: z.boolean().optional().default(false),
      import_date: z.string().nullable().optional(),
    });

    const data = schema.parse(body);

    const newActualHour = await prisma.actualHour.create({
      data: {
        programId: data.program_id,
        projectId: data.project_id,
        bookingDate: parseBookingDate(data.booking_date),
        employeeName: data.employee_name,
        pspElement: data.psp_element,
        epicName: data.epic_name,
        serviceType: data.service_type,
        roleName: data.role_name,
        fteType: data.fte_type,
        hours: data.hours,
        calculatedCosts: data.calculated_costs,
        hasErrors: data.has_errors,
        importDate: data.import_date ? new Date(data.import_date) : new Date(),
      },
    });

    const actualHourDTO = {
      id: newActualHour.id,
      program_id: newActualHour.programId,
      project_id: newActualHour.projectId,
      booking_date: formatBookingDate(newActualHour.bookingDate),
      employee_name: newActualHour.employeeName,
      personnel_number: newActualHour.personnelNumber,
      psp_element: newActualHour.pspElement,
      epic_name: newActualHour.epicName,
      service_type: newActualHour.serviceType,
      service_type_code: newActualHour.serviceTypeCode,
      role_name: newActualHour.roleName,
      fte_type: newActualHour.fteType,
      sender_cost_center: newActualHour.senderCostCenter,
      accounting_text: newActualHour.accountingText,
      short_text: newActualHour.shortText,
      long_text: newActualHour.longText,
      hours: newActualHour.hours ? Number(newActualHour.hours) : null,
      calculated_costs: newActualHour.calculatedCosts
        ? Number(newActualHour.calculatedCosts)
        : null,
      has_errors: newActualHour.hasErrors,
      status: newActualHour.status,
      import_date: newActualHour.importDate?.toISOString(),
      is_active: newActualHour.isActive,
      created_date: newActualHour.createdDate.toISOString(),
      updated_date: newActualHour.updatedDate.toISOString(),
    };

    return NextResponse.json(actualHourDTO, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid request data", details: error.issues },
        { status: 400 }
      );
    }
    console.error("Error creating actual hour:", error);
    return NextResponse.json(
      { error: "Failed to create actual hour" },
      { status: 500 }
    );
  }
}

// PATCH /api/actual-hours - Update an actual hour record

async function _PATCH(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { error: "Actual hour ID is required" },
        { status: 400 }
      );
    }

    const body = await request.json();

    const schema = z.object({
      program_id: z.string().uuid().nullable().optional(),
      project_id: z.string().uuid().nullable().optional(),
      booking_date: z.string().optional(),
      employee_name: z.string().nullable().optional(),
      psp_element: z.string().nullable().optional(),
      epic_name: z.string().nullable().optional(),
      service_type: z.string().nullable().optional(),
      role_name: z.string().nullable().optional(),
      fte_type: z.string().nullable().optional(),
      hours: z.number().nullable().optional(),
      calculated_costs: z.number().nullable().optional(),
      has_errors: z.boolean().optional(),
      is_active: z.boolean().optional(),
    });

    const data = schema.parse(body);

    const updateData: any = {};
    if (data.program_id !== undefined) updateData.programId = data.program_id;
    if (data.project_id !== undefined) updateData.projectId = data.project_id;
    if (data.booking_date)
      updateData.bookingDate = parseBookingDate(data.booking_date);
    if (data.employee_name !== undefined)
      updateData.employeeName = data.employee_name;
    if (data.psp_element !== undefined)
      updateData.pspElement = data.psp_element;
    if (data.epic_name !== undefined) updateData.epicName = data.epic_name;
    if (data.service_type !== undefined)
      updateData.serviceType = data.service_type;
    if (data.role_name !== undefined) updateData.roleName = data.role_name;
    if (data.fte_type !== undefined) updateData.fteType = data.fte_type;
    if (data.hours !== undefined) updateData.hours = data.hours;
    if (data.calculated_costs !== undefined)
      updateData.calculatedCosts = data.calculated_costs;
    if (data.has_errors !== undefined) updateData.hasErrors = data.has_errors;
    if (data.is_active !== undefined) updateData.isActive = data.is_active;

    const updatedActualHour = await prisma.actualHour.update({
      where: { id },
      data: updateData,
    });

    const actualHourDTO = {
      id: updatedActualHour.id,
      program_id: updatedActualHour.programId,
      project_id: updatedActualHour.projectId,
      booking_date: formatBookingDate(updatedActualHour.bookingDate),
      employee_name: updatedActualHour.employeeName,
      personnel_number: updatedActualHour.personnelNumber,
      psp_element: updatedActualHour.pspElement,
      epic_name: updatedActualHour.epicName,
      service_type: updatedActualHour.serviceType,
      service_type_code: updatedActualHour.serviceTypeCode,
      role_name: updatedActualHour.roleName,
      fte_type: updatedActualHour.fteType,
      sender_cost_center: updatedActualHour.senderCostCenter,
      accounting_text: updatedActualHour.accountingText,
      short_text: updatedActualHour.shortText,
      long_text: updatedActualHour.longText,
      hours: updatedActualHour.hours ? Number(updatedActualHour.hours) : null,
      calculated_costs: updatedActualHour.calculatedCosts
        ? Number(updatedActualHour.calculatedCosts)
        : null,
      has_errors: updatedActualHour.hasErrors,
      status: updatedActualHour.status,
      import_date: updatedActualHour.importDate?.toISOString(),
      is_active: updatedActualHour.isActive,
      created_date: updatedActualHour.createdDate.toISOString(),
      updated_date: updatedActualHour.updatedDate.toISOString(),
    };

    return NextResponse.json(actualHourDTO);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid request data", details: error.issues },
        { status: 400 }
      );
    }
    console.error("Error updating actual hour:", error);
    return NextResponse.json(
      { error: "Failed to update actual hour" },
      { status: 500 }
    );
  }
}


export const GET = withApiGuard(_GET);
export const PATCH = withApiGuard(_PATCH);
export const POST = withApiGuard(_POST);
