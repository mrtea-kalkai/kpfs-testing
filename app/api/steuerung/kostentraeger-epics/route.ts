import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Force dynamic rendering - disable all caching and prerendering.
export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * GET /api/steuerung/kostentraeger-epics?program_id=...&project_id=...
 *
 * Liefert die Kostenträger eines Programms (optional auf ein Projekt gefiltert)
 * inklusive der zugeordneten Epics. Für jeden Kostenträger und jedes Epic
 * werden Budget und Ist-Kosten (Sachmittel-Ist nach Datendump-Logik, identisch
 * zum Steuerungs-Dashboard) berechnet.
 *
 * Zusätzlich wird das Programm-/Projekt-Budget zurückgegeben, damit die
 * Total-Zeile das Delta gegenüber dem Kostenträger-Budget berechnen kann.
 */
async function _GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const programId = searchParams.get("program_id");
    const projectId = searchParams.get("project_id");

    if (!programId) {
      return NextResponse.json(
        { error: "program_id ist erforderlich" },
        { status: 400 },
      );
    }
    if (!projectId) {
      return NextResponse.json(
        { error: "project_id ist erforderlich" },
        { status: 400 },
      );
    }

    // ── Stammdaten laden ──────────────────────────────────────────────────
    const [costCenters, epics, costPlans, projectBudgets] = await Promise.all([
      prisma.costCenter.findMany({
        where: {
          isActive: true,
          programId,
          projectId,
        },
        orderBy: { name: "asc" },
      }),
      prisma.epic.findMany({
        where: {
          isActive: true,
          programId,
          projectId,
        },
        orderBy: { name: "asc" },
      }),
      // Kostenpläne für die Ist-Kosten-Berechnung (nur aktive Epics/Projekte).
      prisma.costPlan.findMany({
        where: {
          programId,
          projectId,
          AND: [
            { OR: [{ epicId: null }, { epic: { isActive: true } }] },
          ],
        },
        select: {
          projectId: true,
          costCategory: true,
          epicId: true,
          supplier: true,
          subject: true,
          year: true,
          month: true,
          status: true,
          amount: true,
        },
      }),
      // Projekt-Budget (period_type = "total"), analog zur Budget-Planungskarte.
      prisma.budget.findMany({
        where: {
          projectId,
          periodType: "total",
        },
        select: { amount: true },
      }),
    ]);

    // ── Ist-Kosten (Sachmittel) berechnen — exakt wie im Dashboard ─────────
    type IstCostPlan = (typeof costPlans)[number];
    const computeSachmittelIstCosts = (plans: IstCostPlan[]): number => {
      type Cell = { invoiced: number; accrued: number };
      const cells = new Map<string, Cell>();

      for (const cp of plans) {
        if (cp.status !== "invoiced" && cp.status !== "accrued") continue;
        const cellKey = [
          cp.projectId || "noproject",
          cp.costCategory || "",
          cp.epicId || "none",
          cp.supplier || "none",
          cp.subject || "none",
          cp.year ?? "noyear",
          cp.month ?? "nomonth",
        ].join("|");

        let cell = cells.get(cellKey);
        if (!cell) {
          cell = { invoiced: 0, accrued: 0 };
          cells.set(cellKey, cell);
        }
        const amount = cp.amount?.toNumber() || 0;
        if (cp.status === "invoiced") cell.invoiced += amount;
        else cell.accrued += amount;
      }

      // Pro Zelle: Rechnung schlägt Abgrenzung. Eine leere Rechnung (0) darf
      // eine gefüllte Abgrenzung nicht verdrängen.
      let total = 0;
      for (const cell of cells.values()) {
        if (cell.invoiced !== 0) total += cell.invoiced;
        else total += cell.accrued;
      }
      return total;
    };

    // Kostenpläne pro Epic gruppieren.
    const costPlansByEpicId = new Map<string, IstCostPlan[]>();
    for (const cp of costPlans) {
      if (!cp.epicId) continue;
      const arr = costPlansByEpicId.get(cp.epicId) ?? [];
      arr.push(cp);
      costPlansByEpicId.set(cp.epicId, arr);
    }

    // Epics pro Kostenträger gruppieren.
    const epicsByCostCenterId = new Map<string, typeof epics>();
    for (const epic of epics) {
      const arr = epicsByCostCenterId.get(epic.costCenterId) ?? [];
      arr.push(epic);
      epicsByCostCenterId.set(epic.costCenterId, arr);
    }

    // ── Kostenträger + Epics aufbereiten ──────────────────────────────────
    const costCentersDTO = costCenters.map((cc) => {
      const ccEpics = epicsByCostCenterId.get(cc.id) ?? [];

      const epicsDTO = ccEpics.map((epic) => {
        const epicBudget = epic.budget?.toNumber() ?? 0;
        const epicActualCosts = computeSachmittelIstCosts(
          costPlansByEpicId.get(epic.id) ?? [],
        );
        return {
          id: epic.id,
          name: epic.name,
          type: epic.type,
          budget: epicBudget,
          actual_costs: epicActualCosts,
          rest_budget: epicBudget - epicActualCosts,
          budget_usage: epicBudget > 0 ? (epicActualCosts / epicBudget) * 100 : 0,
        };
      });

      const ccBudget = cc.budget?.toNumber() ?? 0;
      // Ist-Kosten des Kostenträgers: Summe der Ist-Kosten seiner Epics,
      // identisch zur Dashboard-Logik (Sachmittel-Ist der zugeordneten Epics).
      const ccActualCosts = epicsDTO.reduce((s, e) => s + e.actual_costs, 0);
      // Delta des Kostenträgers = Kostenträger-Budget − Summe Epic-Budgets.
      const epicBudgetSum = epicsDTO.reduce((s, e) => s + e.budget, 0);

      return {
        id: cc.id,
        name: cc.name,
        type: cc.type,
        budget: ccBudget,
        actual_costs: ccActualCosts,
        rest_budget: ccBudget - ccActualCosts,
        budget_usage: ccBudget > 0 ? (ccActualCosts / ccBudget) * 100 : 0,
        delta: ccBudget - epicBudgetSum,
        epics: epicsDTO,
      };
    });

    // ── Total-Zeile ───────────────────────────────────────────────────────
    const totalCostCenterBudget = costCentersDTO.reduce(
      (s, cc) => s + cc.budget,
      0,
    );
    const totalActualCosts = costCentersDTO.reduce(
      (s, cc) => s + cc.actual_costs,
      0,
    );
    const programProjectBudget = projectBudgets.reduce(
      (s, b) => s + (b.amount?.toNumber() ?? 0),
      0,
    );

    return NextResponse.json({
      cost_centers: costCentersDTO,
      total: {
        cost_center_budget: totalCostCenterBudget,
        actual_costs: totalActualCosts,
        rest_budget: totalCostCenterBudget - totalActualCosts,
        program_project_budget: programProjectBudget,
        // Delta = Programm-/Projekt-Budget − Kostenträger-Budget.
        delta: programProjectBudget - totalCostCenterBudget,
        budget_usage:
          totalCostCenterBudget > 0
            ? (totalActualCosts / totalCostCenterBudget) * 100
            : 0,
      },
    });
  } catch (error) {
    console.error("Fehler beim Laden der Kostenträger/Epics:", error);
    return NextResponse.json(
      { error: "Interner Serverfehler" },
      { status: 500 },
    );
  }
}

export const GET = withApiGuard(_GET, {
  resources: ["steuerung.berichte", "steuerung.dashboard"],
  mode: "read",
});
