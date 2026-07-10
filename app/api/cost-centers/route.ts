import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CostCenterDTO } from "@/lib/types";

// GET /api/cost-centers - List all cost centers (optionally filtered by program_id)
// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

async function _GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const programId = searchParams.get("program_id");

    console.log('[CostCenters API] Fetching cost centers for program:', programId);

    // Use raw SQL to avoid Prisma Client cache issues
    const sql = programId 
      ? `SELECT * FROM "cost_centers" WHERE "program_id" = $1::uuid ORDER BY "name" ASC`
      : `SELECT * FROM "cost_centers" ORDER BY "name" ASC`;
    
    const costCenters = programId
      ? await prisma.$queryRawUnsafe(sql, programId) as any[]
      : await prisma.$queryRawUnsafe(sql) as any[];

    console.log('[CostCenters API] Found cost centers:', costCenters.length);

    // Get unique project IDs
    const projectIds = Array.from(new Set(costCenters.map(cc => cc.project_id).filter(Boolean))) as string[];
    
    // Get unique owner IDs
    const ownerIds = Array.from(new Set(costCenters.map(cc => cc.owner_id).filter(Boolean))) as string[];
    
    console.log('[CostCenters API] Project IDs to fetch:', projectIds);
    console.log('[CostCenters API] Owner IDs to fetch:', ownerIds);
    
    // Fetch projects separately if needed
    const projects = projectIds.length > 0 ? await prisma.project.findMany({
      where: {
        id: { in: projectIds }
      },
      select: {
        id: true,
        name: true,
        internalId: true,
        budget: true,
      }
    }) : [];

    // Fetch owners (Mitarbeiter) separately if needed
    const owners = ownerIds.length > 0 ? await prisma.mitarbeiter.findMany({
      where: {
        id: { in: ownerIds }
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
      }
    }) : [];

    console.log('[CostCenters API] Found projects:', projects.length);
    console.log('[CostCenters API] Found owners:', owners.length);

    // Map projects and owners by ID for quick lookup
    const projectsMap = new Map(projects.map(p => [p.id, p]));
    const ownersMap = new Map(owners.map(o => [o.id, o]));

    const costCentersDTO = costCenters.map((costCenter) => {
      const project = costCenter.project_id ? projectsMap.get(costCenter.project_id) : null;
      const owner = costCenter.owner_id ? ownersMap.get(costCenter.owner_id) : null;
      
      return {
        id: costCenter.id,
        name: costCenter.name,
        description: costCenter.description ?? undefined,
        type: costCenter.type as "LBC" | "SLA" | "Sonstiges",
        dlv: costCenter.dlv ?? undefined,
        budget: costCenter.budget ? parseFloat(costCenter.budget) : undefined,
        currency: costCenter.currency ?? undefined,
        approval_status: costCenter.approval_status as "offen" | "freigegeben" | "abgeschlossen",
        url_link: costCenter.url_link ?? undefined,
        start_date: costCenter.start_date ? costCenter.start_date.toISOString().split('T')[0] : null,
        end_date: costCenter.end_date ? costCenter.end_date.toISOString().split('T')[0] : null,
        owner_id: costCenter.owner_id ?? undefined,
        owner: owner ? {
          id: owner.id,
          first_name: owner.firstName,
          last_name: owner.lastName,
        } : null,
        program_id: costCenter.program_id,
        project_id: costCenter.project_id ?? undefined,
        project: project ? {
          id: project.id,
          name: project.name,
          internal_id: project.internalId,
          budget: project.budget?.toNumber(),
        } : null,
        is_active: costCenter.is_active,
        created_date: costCenter.created_date.toISOString(),
        updated_date: costCenter.updated_date.toISOString(),
      };
    });

    console.log('[CostCenters API] Returning DTOs with projects:', 
      costCentersDTO.filter(cc => cc.project).length, '/', costCentersDTO.length);

    return NextResponse.json(costCentersDTO);
  } catch (error: any) {
    console.error("[CostCenters API] Error fetching cost centers:", error);
    console.error("[CostCenters API] Error stack:", error.stack);
    return NextResponse.json(
      { error: "Failed to fetch cost centers", details: error.message },
      { status: 500 }
    );
  }
}

// POST /api/cost-centers - Create a new cost center

async function _POST(request: NextRequest) {
  try {
    const body: CostCenterDTO = await request.json();

    console.log('[CostCenters POST] Creating cost center:', body.name);

    // Validate required fields
    if (!body.name || !body.program_id) {
      return NextResponse.json(
        { error: "Missing required fields: name, program_id" },
        { status: 400 }
      );
    }

    // Use raw SQL to avoid Prisma Client cache issues
    // Handle project_id and owner_id separately because they can be null
    const hasProjectId = body.project_id && body.project_id !== "none" && body.project_id !== "";
    const hasOwnerId = body.owner_id && body.owner_id !== "none" && body.owner_id !== "";
    
    let paramIndex = 1;
    const columns = ['"name"', '"description"', '"type"', '"dlv"', '"budget"', '"currency"',
      '"approval_status"', '"url_link"', '"start_date"', '"end_date"', '"program_id"'];
    const placeholders: string[] = [];
    const values: any[] = [];

    // name
    placeholders.push(`$${paramIndex++}`);
    values.push(body.name);
    
    // description
    placeholders.push(`$${paramIndex++}`);
    values.push(body.description || null);
    
    // type
    placeholders.push(`$${paramIndex++}::"CostCenterType"`);
    values.push(body.type || "LBC");
    
    // dlv
    placeholders.push(`$${paramIndex++}`);
    values.push(body.dlv || null);
    
    // budget
    placeholders.push(`$${paramIndex++}`);
    values.push(body.budget || 0);
    
    // currency
    placeholders.push(`$${paramIndex++}`);
    values.push(body.currency || "CHF");
    
    // approval_status
    placeholders.push(`$${paramIndex++}::"ApprovalStatus"`);
    values.push(body.approval_status || "offen");
    
    // url_link
    placeholders.push(`$${paramIndex++}`);
    values.push(body.url_link || null);
    
    // start_date
    placeholders.push(body.start_date ? `$${paramIndex++}::date` : 'NULL');
    if (body.start_date) values.push(body.start_date);
    
    // end_date
    placeholders.push(body.end_date ? `$${paramIndex++}::date` : 'NULL');
    if (body.end_date) values.push(body.end_date);
    
    // program_id
    placeholders.push(`$${paramIndex++}::uuid`);
    values.push(body.program_id);
    
    // project_id
    columns.push('"project_id"');
    if (hasProjectId) {
      placeholders.push(`$${paramIndex++}::uuid`);
      values.push(body.project_id);
    } else {
      placeholders.push('NULL');
    }
    
    // owner_id
    columns.push('"owner_id"');
    if (hasOwnerId) {
      placeholders.push(`$${paramIndex++}::uuid`);
      values.push(body.owner_id);
    } else {
      placeholders.push('NULL');
    }
    
    // is_active
    columns.push('"is_active"');
    placeholders.push(`$${paramIndex++}`);
    values.push(body.is_active !== undefined ? body.is_active : true);

    const sql = `INSERT INTO "cost_centers" (${columns.join(', ')}) VALUES (${placeholders.join(', ')}) RETURNING *`;

    console.log('[CostCenters POST] SQL:', sql);
    console.log('[CostCenters POST] Values:', values);

    const result = await prisma.$queryRawUnsafe(sql, ...values) as any[];

    if (!result || result.length === 0) {
      throw new Error('Failed to create cost center');
    }

    const costCenter = result[0];
    console.log('[CostCenters POST] Created successfully:', costCenter.id);

    // Fetch project separately if needed
    let project = null;
    if (costCenter.project_id) {
      project = await prisma.project.findUnique({
        where: { id: costCenter.project_id },
        select: {
          id: true,
          name: true,
          internalId: true,
          budget: true,
        },
      });
    }

    // Fetch owner separately if needed
    let owner = null;
    if (costCenter.owner_id) {
      owner = await prisma.mitarbeiter.findUnique({
        where: { id: costCenter.owner_id },
        select: {
          id: true,
          firstName: true,
          lastName: true,
        },
      });
    }

    const costCenterDTO: CostCenterDTO = {
      id: costCenter.id,
      name: costCenter.name,
      description: costCenter.description,
      type: costCenter.type as "LBC" | "SLA" | "Sonstiges",
      dlv: costCenter.dlv,
      budget: costCenter.budget ? parseFloat(costCenter.budget) : undefined,
      currency: costCenter.currency,
      approval_status: costCenter.approval_status as "offen" | "freigegeben" | "abgeschlossen",
      url_link: costCenter.url_link,
      start_date: costCenter.start_date ? costCenter.start_date.toISOString().split('T')[0] : null,
      end_date: costCenter.end_date ? costCenter.end_date.toISOString().split('T')[0] : null,
      owner_id: costCenter.owner_id,
      owner: owner ? {
        id: owner.id,
        first_name: owner.firstName,
        last_name: owner.lastName,
      } : null,
      program_id: costCenter.program_id,
      project_id: costCenter.project_id,
      project: project ? {
        id: project.id,
        name: project.name,
        internal_id: project.internalId,
        budget: project.budget?.toNumber(),
      } : null,
      is_active: costCenter.is_active,
      created_date: costCenter.created_date.toISOString(),
      updated_date: costCenter.updated_date.toISOString(),
    };

    return NextResponse.json(costCenterDTO, { status: 201 });
  } catch (error: any) {
    console.error("[CostCenters POST] Error creating cost center:", error);
    console.error("[CostCenters POST] Error stack:", error.stack);
    return NextResponse.json(
      { error: "Failed to create cost center", details: error.message },
      { status: 500 }
    );
  }
}


export const GET = withApiGuard(_GET);
export const POST = withApiGuard(_POST);
