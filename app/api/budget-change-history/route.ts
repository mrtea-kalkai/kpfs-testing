import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { BudgetChangeHistoryDTO } from "@/lib/types";

// Force dynamic rendering - disable all caching and prerendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

// GET /api/budget-change-history - Get change history for an entity
async function _GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const entityType = searchParams.get("entity_type");
    const entityId = searchParams.get("entity_id");

    if (!entityType || !entityId) {
      return NextResponse.json(
        { error: "entity_type and entity_id are required" },
        { status: 400 }
      );
    }

    console.log('[BudgetChangeHistory GET] Fetching history for:', { entityType, entityId });

    const history = await prisma.budgetChangeHistory.findMany({
      where: {
        entityType: entityType,
        entityId: entityId,
      },
      orderBy: {
        changedDate: 'desc',
      },
    });

    const historyDTOs: BudgetChangeHistoryDTO[] = history.map((item) => ({
      id: item.id,
      entity_type: item.entityType as 'cost_center' | 'epic',
      entity_id: item.entityId,
      entity_name: item.entityName,
      budget: item.budget?.toNumber() ?? null,
      start_date: item.startDate ? item.startDate.toISOString().split('T')[0] : null,
      end_date: item.endDate ? item.endDate.toISOString().split('T')[0] : null,
      remark: item.remark,
      changed_by: item.changedBy,
      changed_date: item.changedDate.toISOString(),
    }));

    console.log('[BudgetChangeHistory GET] Found:', historyDTOs.length, 'entries');
    return NextResponse.json(historyDTOs);
  } catch (error: unknown) {
    console.error("[BudgetChangeHistory GET] Error:", error);
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to fetch budget change history", details: errorMessage },
      { status: 500 }
    );
  }
}

// POST /api/budget-change-history - Create a new change history entry
async function _POST(request: NextRequest) {
  try {
    const body: BudgetChangeHistoryDTO = await request.json();
    
    console.log('[BudgetChangeHistory POST] Creating entry:', body);

    if (!body.entity_type || !body.entity_id || !body.entity_name || !body.remark || !body.changed_by) {
      return NextResponse.json(
        { error: "entity_type, entity_id, entity_name, remark, and changed_by are required" },
        { status: 400 }
      );
    }

    const history = await prisma.budgetChangeHistory.create({
      data: {
        entityType: body.entity_type,
        entityId: body.entity_id,
        entityName: body.entity_name,
        budget: body.budget ?? null,
        startDate: body.start_date ? new Date(body.start_date) : null,
        endDate: body.end_date ? new Date(body.end_date) : null,
        remark: body.remark,
        changedBy: body.changed_by,
      },
    });

    const historyDTO: BudgetChangeHistoryDTO = {
      id: history.id,
      entity_type: history.entityType as 'cost_center' | 'epic',
      entity_id: history.entityId,
      entity_name: history.entityName,
      budget: history.budget?.toNumber() ?? null,
      start_date: history.startDate ? history.startDate.toISOString().split('T')[0] : null,
      end_date: history.endDate ? history.endDate.toISOString().split('T')[0] : null,
      remark: history.remark,
      changed_by: history.changedBy,
      changed_date: history.changedDate.toISOString(),
    };

    console.log('[BudgetChangeHistory POST] Created entry:', historyDTO.id);
    return NextResponse.json(historyDTO, { status: 201 });
  } catch (error: unknown) {
    console.error("[BudgetChangeHistory POST] Error:", error);
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: "Failed to create budget change history entry", details: errorMessage },
      { status: 500 }
    );
  }
}


export const GET = withApiGuard(_GET);
export const POST = withApiGuard(_POST);
