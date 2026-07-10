import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Force dynamic rendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

// GET /api/steuerung/dashboard - Get dashboard data for Steuerung Dashboard
async function _GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const programId = searchParams.get("program_id");

    // Fetch all required data in parallel
    const [programs, projects, costCenters, epics, budgets, costPlans, mitarbeiter, resourcePlans, actualCostsSnapshots, costCenterActualCostsSnapshots, epicActualCostsSnapshots, planCostsBreakdowns, istCostsBreakdowns] = await Promise.all([
      // Programs
      prisma.program.findMany({
        where: { isActive: true },
        orderBy: { name: "asc" },
      }),
      // Projects - only active projects, optionally filtered by program.
      // Inactive projects (deaktiviert auf /konfiguration/projekte) sind im
      // Dashboard weder sichtbar noch Teil der Berechnungen.
      prisma.project.findMany({
        where: {
          isActive: true,
          ...(programId ? { programId } : {}),
        },
        include: {
          program: {
            select: {
              id: true,
              name: true,
              programShortcut: true,
            },
          },
        },
        orderBy: { name: "asc" },
      }),
      // Cost Centers - using raw query to avoid caching.
      // Inactive Kostenträger (deaktiviert auf /konfiguration/budgets) werden
      // im Dashboard weder angezeigt noch berücksichtigt.
      programId
        ? (prisma.$queryRawUnsafe(
            `SELECT cc.*, p.name as program_name, p.program_shortcut,
             proj.name as project_name, proj.internal_id as project_internal_id,
             m.first_name as owner_first_name, m.last_name as owner_last_name
             FROM "cost_centers" cc
             LEFT JOIN "programs" p ON cc.program_id = p.id
             LEFT JOIN "projects" proj ON cc.project_id = proj.id
             LEFT JOIN "mitarbeiter" m ON cc.owner_id = m.id
             WHERE cc.program_id = $1::uuid AND cc.is_active = TRUE
             ORDER BY cc.name ASC`,
            programId
          ) as Promise<any[]>)
        : (prisma.$queryRawUnsafe(
            `SELECT cc.*, p.name as program_name, p.program_shortcut,
             proj.name as project_name, proj.internal_id as project_internal_id,
             m.first_name as owner_first_name, m.last_name as owner_last_name
             FROM "cost_centers" cc
             LEFT JOIN "programs" p ON cc.program_id = p.id
             LEFT JOIN "projects" proj ON cc.project_id = proj.id
             LEFT JOIN "mitarbeiter" m ON cc.owner_id = m.id
             WHERE cc.is_active = TRUE
             ORDER BY cc.name ASC`
          ) as Promise<any[]>),
      // Epics - only active epics, optionally filtered by program.
      // Inactive Epics werden im Dashboard weder angezeigt noch berücksichtigt.
      prisma.epic.findMany({
        where: {
          isActive: true,
          ...(programId ? { programId } : {}),
        },
        include: {
          project: {
            select: {
              id: true,
              name: true,
              internalId: true,
            },
          },
          costCenter: {
            select: {
              id: true,
              name: true,
            },
          },
          owner: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
            },
          },
        },
        orderBy: { name: "asc" },
      }),
      // Budgets - for calculating total budgets (show all when no program filter).
      // Wir schliessen Budgets aus, die zu inaktiven Projekten gehören,
      // damit deaktivierte Elemente nicht in die Dashboard-Werte einfliessen.
      prisma.budget.findMany({
        where: {
          ...(programId ? { programId } : {}),
          OR: [
            { projectId: null },
            { project: { isActive: true } },
          ],
        },
      }),
      // Cost Plans - for calculating actual costs (show all when no program filter).
      // Inactive Projekte/Epics werden auch hier ausgeschlossen.
      prisma.costPlan.findMany({
        where: {
          ...(programId ? { programId } : {}),
          AND: [
            {
              OR: [
                { projectId: null },
                { project: { isActive: true } },
              ],
            },
            {
              OR: [
                { epicId: null },
                { epic: { isActive: true } },
              ],
            },
          ],
        },
      }),
      // Mitarbeiter - for project managers
      prisma.mitarbeiter.findMany({
        select: {
          id: true,
          firstName: true,
          lastName: true,
        },
      }),
      // Resource Plans - for calculating personal costs (Personalplanung).
      // Ressourcenplanungen für inaktive Projekte werden ausgeschlossen.
      prisma.resourcePlan.findMany({
        where: {
          isActive: true,
          ...(programId ? { programId } : {}),
          OR: [
            { projectId: null },
            { project: { isActive: true } },
          ],
        },
        select: {
          id: true,
          projectId: true,
          teamId: true,
          mitarbeiterId: true,
          costRateId: true,
          costCenter: true,
          planningLevel: true,
          piId: true,
          sprintId: true,
          calculatedCosts: true,
        },
      }),
      // Latest Ist-Kosten snapshot per project (filled by "Daten aktualisieren").
      // Snapshots inaktiver Projekte werden ignoriert.
      prisma.projectActualCostsSnapshot.findMany({
        where: {
          project: {
            isActive: true,
            ...(programId ? { programId } : {}),
          },
        },
        select: {
          projectId: true,
          actualCostsToDeadline: true,
          budgetUsage: true,
          programDeadline: true,
          calculatedAt: true,
        },
      }),
      // Latest Ist-Kosten snapshot per cost center.
      // Snapshots inaktiver Kostenträger werden ignoriert.
      prisma.costCenterActualCostsSnapshot.findMany({
        where: {
          costCenter: {
            isActive: true,
            ...(programId ? { programId } : {}),
          },
        },
        select: {
          costCenterId: true,
          actualCostsToDeadline: true,
          budgetUsage: true,
        },
      }),
      // Latest Ist-Kosten snapshot per epic.
      // Snapshots inaktiver Epics werden ignoriert.
      prisma.epicActualCostsSnapshot.findMany({
        where: {
          epic: {
            isActive: true,
            ...(programId ? { programId } : {}),
          },
        },
        select: {
          epicId: true,
          actualCostsToDeadline: true,
          budgetUsage: true,
        },
      }),
      // Persisted "Plan nach Stichtag" breakdown (Personal / Sachmittel) per
      // project, filled by the dashboard "Daten aktualisieren" workflow on
      // the Projekte tab. Filtered to the same active projects (optionally by
      // program) that the dashboard shows, so the Personal- vs. Sachkosten
      // chart sums only the currently displayed projects.
      prisma.projectPlanCostsBreakdown.findMany({
        where: {
          project: {
            isActive: true,
            ...(programId ? { programId } : {}),
          },
        },
        select: {
          projectId: true,
          planCostsPersonal: true,
          planCostsSachmittel: true,
        },
      }),
      // Persisted "Ist bis Stichtag" breakdown (Personal / Sachmittel) per
      // project, filled by the same "Daten aktualisieren" workflow. Filtered
      // to the same active projects so the Personal- vs. Sachkosten chart can
      // add the Ist portion to the Plan portion (counterpart of the plan
      // breakdown above).
      prisma.projectIstCostsBreakdown.findMany({
        where: {
          project: {
            isActive: true,
            ...(programId ? { programId } : {}),
          },
        },
        select: {
          projectId: true,
          istCostsPersonal: true,
          istCostsSachmittel: true,
        },
      }),
    ]);

    // Index snapshots by their key for fast lookup in the mappings.
    // Each entry exposes both the absolute Ist-Kosten value and the
    // persisted Budgetverbrauch-Prozentsatz (snapshot column "budget_usage").
    interface SnapshotEntry {
      actualCosts: number;
      budgetUsage: number | null;
    }
    const actualCostsSnapshotByProjectId = new Map<string, SnapshotEntry>();
    for (const snap of actualCostsSnapshots) {
      actualCostsSnapshotByProjectId.set(snap.projectId, {
        actualCosts: snap.actualCostsToDeadline.toNumber(),
        budgetUsage: snap.budgetUsage?.toNumber() ?? null,
      });
    }

    // Index the Personal/Sachmittel breakdowns by project so each project in
    // the list can expose its own full (Ist + Plan) Personal- and
    // Sachmittelkosten. This lets the Personal- vs. Sachkosten-Grafik be
    // recomputed client-side from exactly the rows shown in the table.
    const personalCostsByProjectId = new Map<string, number>();
    const materialCostsByProjectId = new Map<string, number>();
    for (const b of planCostsBreakdowns) {
      personalCostsByProjectId.set(
        b.projectId,
        (personalCostsByProjectId.get(b.projectId) || 0) +
          (b.planCostsPersonal?.toNumber() || 0)
      );
      materialCostsByProjectId.set(
        b.projectId,
        (materialCostsByProjectId.get(b.projectId) || 0) +
          (b.planCostsSachmittel?.toNumber() || 0)
      );
    }
    for (const b of istCostsBreakdowns) {
      personalCostsByProjectId.set(
        b.projectId,
        (personalCostsByProjectId.get(b.projectId) || 0) +
          (b.istCostsPersonal?.toNumber() || 0)
      );
      materialCostsByProjectId.set(
        b.projectId,
        (materialCostsByProjectId.get(b.projectId) || 0) +
          (b.istCostsSachmittel?.toNumber() || 0)
      );
    }
    const actualCostsSnapshotByCostCenterId = new Map<string, SnapshotEntry>();
    for (const snap of costCenterActualCostsSnapshots) {
      actualCostsSnapshotByCostCenterId.set(snap.costCenterId, {
        actualCosts: snap.actualCostsToDeadline.toNumber(),
        budgetUsage: snap.budgetUsage?.toNumber() ?? null,
      });
    }
    const actualCostsSnapshotByEpicId = new Map<string, SnapshotEntry>();
    for (const snap of epicActualCostsSnapshots) {
      actualCostsSnapshotByEpicId.set(snap.epicId, {
        actualCosts: snap.actualCostsToDeadline.toNumber(),
        budgetUsage: snap.budgetUsage?.toNumber() ?? null,
      });
    }

    // Build a map: costCenterId -> union of PSP-Elements of all its epics
    // (PSP-Element -> Epic -> CostCenter chain). Used by the dashboard to
    // filter data-dump rows when refreshing the cost center snapshot.
    const pspElementsByCostCenterId = new Map<string, Set<string>>();
    for (const epic of epics) {
      const ccId = epic.costCenterId;
      if (!ccId) continue;
      let set = pspElementsByCostCenterId.get(ccId);
      if (!set) {
        set = new Set<string>();
        pspElementsByCostCenterId.set(ccId, set);
      }
      for (const psp of epic.pspElements || []) {
        if (psp) set.add(psp);
      }
    }

    // ──────────────────────────────────────────────────────────────────────
    // Ist-Kosten aus Sachmittel-Kostenplänen (Abgrenzung / Rechnung).
    //
    // ACHTUNG zur Abgrenzung von "Budgetverbrauch":
    // Diese Helper-Funktion deckt NUR die Sachmittel-Seite ab. Der in der
    // Dashboard-Tabelle/Charts angezeigte Budgetverbrauch (Spalte
    // "Budgetverbrauch") wird NICHT aus diesen live-Feldern gespeist,
    // sondern aus dem persistierten Snapshot (actual_costs_to_deadline /
    // budget_usage_snapshot). Der Snapshot wird über die Datendump-Logik
    // berechnet und enthält BEIDES: Personal-Ist-Kosten (gebuchte Stunden ×
    // Kostensatz aus ActualHours) UND Sachmittel-Ist (Rechnung/Abgrenzung) —
    // jeweils bis einschliesslich Stichtag.
    //
    // Die hier berechneten live-Felder (actual_costs / budget_usage pro Zeile
    // sowie *Stats.actualCosts) werden derzeit von der UI nicht gelesen; sie
    // bilden bewusst nur die Sachmittel-Ist-Kosten ab und folgen dabei der
    // Datendump-Logik:
    //   - Gruppierung pro (project, costCategory, epic, supplier, subject,
    //     year, month)-Zelle, identisch zur Sachmittelplanung.
    //   - Pro Zelle gilt die Priorität: Rechnung (invoiced) > Abgrenzung
    //     (accrued). Der Plan-Status (planned) zählt NICHT als Ist-Kosten.
    //   - Ein höherpriorer, aber leerer (0/null) Eintrag darf einen
    //     niederprioren, gefüllten Eintrag nicht verdrängen.
    //
    // So wird pro Zelle genau EIN Ist-Wert gezählt (kein Doppelzählen, wenn
    // sowohl Abgrenzung als auch Rechnung existieren) und Plan-Werte fliessen
    // nicht in die Ist-Kosten ein.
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

      // Pro Zelle: Rechnung schlägt Abgrenzung (höhere Priorität). Eine leere
      // Rechnung (0) darf eine gefüllte Abgrenzung nicht verdrängen.
      let total = 0;
      for (const cell of cells.values()) {
        if (cell.invoiced !== 0) total += cell.invoiced;
        else total += cell.accrued;
      }
      return total;
    };

    // Calculate project statistics
    // Phase calculation must match the client-side getCurrentPhase() logic in projekte-table.tsx
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const getProjectPhase = (project: any): string | null => {
      const phases = {
        initialisierung: {
          start: project.initializationStartDate,
          end: project.initializationEndDate,
        },
        umsetzung: {
          start: project.executionStartDate,
          end: project.executionEndDate,
        },
        abschluss: {
          start: project.closureStartDate,
          end: project.closureEndDate,
        },
      };

      // Mirror the client-side guards in projekte-table.tsx:
      // a phase is only shown for certain statuses ...
      const STATUSES_WITH_PHASE = new Set(["active", "on_hold", "cancelled"]);
      if (!STATUSES_WITH_PHASE.has(project.status)) {
        return null;
      }

      // ... and only when at least one phase has BOTH a start AND end date.
      const isComplete = (p: { start: Date | null; end: Date | null }) =>
        Boolean(p.start && p.end);
      const hasAnyPhaseDates =
        isComplete(phases.initialisierung) ||
        isComplete(phases.umsetzung) ||
        isComplete(phases.abschluss);
      if (!hasAnyPhaseDates) {
        return null;
      }

      const isInPhase = (start: Date | null, end: Date | null): boolean => {
        if (!start) return false;
        const startDate = new Date(start);
        startDate.setHours(0, 0, 0, 0);
        if (!end) {
          return today >= startDate;
        }
        const endDate = new Date(end);
        endDate.setHours(0, 0, 0, 0);
        return today >= startDate && today <= endDate;
      };

      // Check phases in order of priority (abschluss > umsetzung > initialisierung)
      if (isInPhase(phases.abschluss.start, phases.abschluss.end)) {
        return "abschluss";
      }
      if (isInPhase(phases.umsetzung.start, phases.umsetzung.end)) {
        return "umsetzung";
      }
      if (isInPhase(phases.initialisierung.start, phases.initialisierung.end)) {
        return "initialisierung";
      }

      // Fallback: Determine phase based on which dates are set
      if (phases.abschluss.start) {
        const closureStart = new Date(phases.abschluss.start);
        closureStart.setHours(0, 0, 0, 0);
        if (today >= closureStart) {
          return "abschluss";
        }
      }
      if (phases.umsetzung.start) {
        const executionStart = new Date(phases.umsetzung.start);
        executionStart.setHours(0, 0, 0, 0);
        if (today >= executionStart) {
          return "umsetzung";
        }
      }
      return "initialisierung";
    };

    const projectStats = {
      byStatus: {
        planning: projects.filter((p) => p.status === "planning").length,
        active: projects.filter((p) => p.status === "active").length,
        on_hold: projects.filter((p) => p.status === "on_hold").length,
        completed: projects.filter((p) => p.status === "completed").length,
        cancelled: projects.filter((p) => p.status === "cancelled").length,
      },
      byPhase: {
        initialisierung: projects.filter((p) => getProjectPhase(p) === "initialisierung").length,
        umsetzung: projects.filter((p) => getProjectPhase(p) === "umsetzung").length,
        abschluss: projects.filter((p) => getProjectPhase(p) === "abschluss").length,
        keine: projects.filter((p) => getProjectPhase(p) === null).length,
      },
      total: projects.length,
      totalBudget: projects.reduce(
        (sum, p) => sum + (p.budget?.toNumber() || 0),
        0
      ),
      approvedBudget: budgets
        .filter((b) => b.projectId && b.status === "approved")
        .reduce((sum, b) => sum + (b.approvedAmount?.toNumber() || 0), 0),
    };

    // Calculate cost center statistics
    const costCenterStats = {
      byStatus: {
        offen: costCenters.filter((cc: any) => cc.approval_status === "offen")
          .length,
        freigegeben: costCenters.filter(
          (cc: any) => cc.approval_status === "freigegeben"
        ).length,
        abgeschlossen: costCenters.filter(
          (cc: any) => cc.approval_status === "abgeschlossen"
        ).length,
      },
      byType: {
        LBC: costCenters.filter((cc: any) => cc.type === "LBC").length,
        SLA: costCenters.filter((cc: any) => cc.type === "SLA").length,
        Sonstiges: costCenters.filter((cc: any) => cc.type === "Sonstiges")
          .length,
      },
      total: costCenters.length,
      totalBudget: costCenters.reduce(
        (sum: number, cc: any) => sum + (parseFloat(cc.budget) || 0),
        0
      ),
      releasedBudget: costCenters
        .filter(
          (cc: any) =>
            cc.approval_status === "freigegeben" ||
            cc.approval_status === "abgeschlossen"
        )
        .reduce(
          (sum: number, cc: any) => sum + (parseFloat(cc.budget) || 0),
          0
        ),
      // Istkosten der Kostenträger: Sachmittel-Ist-Kosten aus den Kostenplänen,
      // zugeordnet über das Epic des Kostenplans (epic.costCenterId).
      // Pro (Zeile, Monat)-Zelle gilt: Rechnung (invoiced) > Abgrenzung
      // (accrued); Plan-Einträge (status "planned") zählen NICHT als Ist.
      actualCosts: computeSachmittelIstCosts(
        costPlans.filter((cp) => {
          const epic = epics.find((e) => e.id === cp.epicId);
          return epic?.costCenterId != null;
        })
      ),
      completed: costCenters.filter(
        (cc: any) => cc.approval_status === "abgeschlossen"
      ).length,
    };

    // Calculate epic statistics
    const epicStats = {
      byStatus: {
        backlog: epics.filter((e) => e.releaseStatus === "backlog").length,
        implementing: epics.filter((e) => e.releaseStatus === "implementing")
          .length,
        done: epics.filter((e) => e.releaseStatus === "done").length,
      },
      byType: {
        personal_team: epics.filter((e) => e.type === "personal_team").length,
        personal_management: epics.filter((e) => e.type === "personal_management")
          .length,
        material: epics.filter((e) => e.type === "material").length,
      },
      total: epics.length,
      totalBudget: epics.reduce(
        (sum, e) => sum + (e.budget?.toNumber() || 0),
        0
      ),
      implementingBudget: epics
        .filter(
          (e) =>
            e.releaseStatus === "implementing" || e.releaseStatus === "done"
        )
        .reduce((sum, e) => sum + (e.budget?.toNumber() || 0), 0),
      // Istkosten der Epics: Sachmittel-Ist-Kosten aus den Kostenplänen des
      // Epics. Pro (Zeile, Monat)-Zelle gilt: Rechnung (invoiced) >
      // Abgrenzung (accrued); Plan-Einträge (status "planned") zählen NICHT.
      actualCosts: computeSachmittelIstCosts(
        costPlans.filter((cp) => cp.epicId !== null)
      ),
      completed: epics.filter((e) => e.releaseStatus === "done").length,
    };

    // Calculate overall budget stats
    const totalProjectBudget = projects.reduce(
      (sum, p) => sum + (p.budget?.toNumber() || 0),
      0
    );
    const totalCostCenterBudget = costCenters.reduce(
      (sum: number, cc: any) => sum + (parseFloat(cc.budget) || 0),
      0
    );
    const totalActualCosts = costPlans.reduce(
      (sum, cp) => sum + (cp.amount?.toNumber() || 0),
      0
    );

    // Calculate personal costs from ResourcePlan (Personalplanung)
    // This must match "Total Plankosten (gefiltert)" from the Personalplanung page
    // (default view: program-level, no project filter, viewMode='pi', showInactiveRows=false)
    //
    // Logic from Personalplanung:
    // - Rows are grouped by (project, costRate, team, mitarbeiter, costCenter)
    // - In PI mode, for each row and each PI: prefer aggregated sprint costs of that PI;
    //   if no sprint costs exist for the PI, fall back to the stored PI costs.
    // - The grand total is the sum across all rows and all PIs.
    //
    // Equivalent simplification per row: if the row has ANY sprint costs, sum all
    // sprint costs of the row (these would aggregate up into PI buckets anyway).
    // For PIs that have no sprint data, add the stored PI costs on top.
    const personalPlanGroups = new Map<
      string,
      { piCosts: Map<string, number>; sprintCosts: Map<string, number>; sprintToPi: Map<string, string> }
    >();

    // Build a sprint -> PI lookup so we know which PI a sprint contributes to
    const sprintIdToPiId = new Map<string, string>();
    resourcePlans.forEach((rp) => {
      if (rp.sprintId && rp.piId) {
        sprintIdToPiId.set(rp.sprintId, rp.piId);
      }
    });

    resourcePlans.forEach((rp) => {
      // Row key matching Personalplanung grouping
      const rowKey = [
        rp.projectId || 'noproject',
        rp.costRateId,
        rp.teamId,
        rp.mitarbeiterId || 'nomitarbeiter',
        rp.costCenter || 'nocostcenter',
      ].join('-');

      const costs = rp.calculatedCosts?.toNumber() || 0;

      if (!personalPlanGroups.has(rowKey)) {
        personalPlanGroups.set(rowKey, {
          piCosts: new Map(),
          sprintCosts: new Map(),
          sprintToPi: new Map(),
        });
      }

      const group = personalPlanGroups.get(rowKey)!;

      if (rp.planningLevel === 'rough' && rp.piId) {
        const existing = group.piCosts.get(rp.piId) || 0;
        group.piCosts.set(rp.piId, existing + costs);
      } else if (rp.planningLevel === 'detailed' && rp.sprintId) {
        const existing = group.sprintCosts.get(rp.sprintId) || 0;
        group.sprintCosts.set(rp.sprintId, existing + costs);
        const piId = rp.piId || sprintIdToPiId.get(rp.sprintId);
        if (piId) {
          group.sprintToPi.set(rp.sprintId, piId);
        }
      }
    });

    // Per row: for each PI, prefer aggregated sprint costs; fall back to stored PI costs.
    // NOTE: totalPersonalCosts is no longer surfaced in budgetOverview (the
    // Personal- vs. Sachkosten chart now reads the persisted
    // ProjectPlanCostsBreakdown sums instead). The computation is retained
    // for now in case other future consumers need it.
    let totalPersonalCosts = 0;
    personalPlanGroups.forEach((group) => {
      // Aggregate sprint costs per PI
      const aggregatedSprintCostsByPi = new Map<string, number>();
      group.sprintCosts.forEach((cost, sprintId) => {
        const piId = group.sprintToPi.get(sprintId);
        if (!piId) return; // sprint without PI mapping cannot be assigned to a PI bucket
        aggregatedSprintCostsByPi.set(
          piId,
          (aggregatedSprintCostsByPi.get(piId) || 0) + cost
        );
      });

      // Union of all PIs that appear (either via PI plan or via sprints)
      const allPiIds = new Set<string>([
        ...group.piCosts.keys(),
        ...aggregatedSprintCostsByPi.keys(),
      ]);

      allPiIds.forEach((piId) => {
        const sprintAgg = aggregatedSprintCostsByPi.get(piId) || 0;
        if (sprintAgg > 0) {
          totalPersonalCosts += sprintAgg;
        } else {
          totalPersonalCosts += group.piCosts.get(piId) || 0;
        }
      });
    });
    void totalPersonalCosts;

    // Calculate material costs (Sachkosten) from CostPlan
    // This must match "Total Forecast (Ist- und Planwerte)" from the Sachmittelplanung page
    // (default view: program-level, no project filter, no month filter, all available years).
    //
    // Logic from Sachmittelplanung:
    // - Rows are grouped by (project_id, cost_category, epic_id, supplier, subject) across years
    // - Per (year, month) cell: pick invoiced > accrued > planned (highest priority that is > 0;
    //   for "planned" we take the planned value even if 0/empty since plan==fallback)
    // - Sum forecast across all month cells of all rows
    const costPlanCellGroups = new Map<
      string,
      { invoiced: number; accrued: number; planned: number }
    >();

    costPlans.forEach((cp) => {
      // Group key by row + month cell, matching the Sachmittel page semantics
      const cellKey = [
        cp.projectId || 'noproject',
        cp.costCategory || '',
        cp.epicId || 'none',
        cp.supplier || 'none',
        cp.subject || 'none',
        cp.year ?? 'noyear',
        cp.month ?? 'nomonth',
      ].join('|');

      const amount = cp.amount?.toNumber() || 0;

      if (!costPlanCellGroups.has(cellKey)) {
        costPlanCellGroups.set(cellKey, { invoiced: 0, accrued: 0, planned: 0 });
      }

      const cell = costPlanCellGroups.get(cellKey)!;
      if (cp.status === 'invoiced') {
        cell.invoiced += amount;
      } else if (cp.status === 'accrued') {
        cell.accrued += amount;
      } else {
        // Default / 'planned'
        cell.planned += amount;
      }
    });

    // For each (row, month) cell pick invoiced > accrued > planned (matching the page).
    // NOTE: totalMaterialCosts is no longer surfaced in budgetOverview (see
    // the totalPersonalCosts note above). Retained for potential future use.
    const totalMaterialCosts = Array.from(costPlanCellGroups.values()).reduce(
      (sum, cell) => {
        if (cell.invoiced > 0) return sum + cell.invoiced;
        if (cell.accrued > 0) return sum + cell.accrued;
        return sum + cell.planned;
      },
      0
    );
    void totalMaterialCosts;

    // Create a map of mitarbeiter IDs to names for quick lookup
    const mitarbeiterMap = new Map<string, string>();
    mitarbeiter.forEach((m) => {
      mitarbeiterMap.set(m.id, `${m.firstName} ${m.lastName}`);
    });

    // Helper function to calculate approved budget for a project from budget table
    // This should match "Freigegeben (Total)" from Budget-Planung: sum of all approved_amount for period_type=total
    const calculateProjectApprovedBudget = (projectId: string): number => {
      const projectBudgets = budgets.filter(
        (b) => b.projectId === projectId && b.periodType === "total"
      );
      // Sum approved_amount from both eigenleistung and fremdleistung with period_type=total
      return projectBudgets.reduce(
        (sum, b) => sum + (b.approvedAmount?.toNumber() || 0),
        0
      );
    };

    // ------------------------------------------------------------------
    // Zeit-Fortschritt (time progress)
    // ------------------------------------------------------------------
    // Berechnet als Anzahl Kalendertage vom Start bis zum Stichtag
    // geteilt durch Anzahl Kalendertage der gesamten Laufzeit.
    // Fehlt ein Stichtag im Programm, wird das aktuelle Datum verwendet.
    // Liefert null, wenn Start- oder Enddatum fehlt oder Start >= Ende.
    const programDeadlineById = new Map<string, Date | null>();
    for (const p of programs) {
      programDeadlineById.set(p.id, p.deadline ?? null);
    }
    const todayForTime = new Date();
    todayForTime.setHours(0, 0, 0, 0);

    const MS_PER_DAY = 1000 * 60 * 60 * 24;
    const normalizeDay = (d: Date): Date => {
      const x = new Date(d);
      x.setHours(0, 0, 0, 0);
      return x;
    };
    const calcTimeProgress = (
      start: Date | null | undefined,
      end: Date | null | undefined,
      programId: string | null | undefined
    ): number | null => {
      if (!start || !end) return null;
      const startDay = normalizeDay(start);
      const endDay = normalizeDay(end);
      const totalDays = (endDay.getTime() - startDay.getTime()) / MS_PER_DAY;
      if (totalDays <= 0) return null;
      const stichtag =
        (programId && programDeadlineById.get(programId)) || null;
      const stichtagDay = stichtag ? normalizeDay(stichtag) : todayForTime;
      const elapsedDays =
        (stichtagDay.getTime() - startDay.getTime()) / MS_PER_DAY;
      const pct = (elapsedDays / totalDays) * 100;
      if (pct < 0) return 0;
      if (pct > 100) return 100;
      return pct;
    };

    // Liefert den Stichtag, der für die Berechnung des Zeit-Fortschritts
    // verwendet wird (entweder die Programm-Deadline, oder als Fallback
    // das heutige Datum). Wird als ISO-Datums-String an den Client geliefert,
    // damit der Tooltip in der "Zeit"-Spalte exakt denselben Wert anzeigt,
    // der auch in die Prozent-Berechnung einfliesst.
    const getStichtagIsoFor = (
      programId: string | null | undefined
    ): string => {
      const stichtag =
        (programId && programDeadlineById.get(programId)) || null;
      const day = stichtag ? normalizeDay(stichtag) : todayForTime;
      return day.toISOString();
    };

    const toIsoOrNull = (d: Date | null | undefined): string | null =>
      d ? d.toISOString() : null;

    // Map projects for the list
    const projectsList = projects.map((project) => ({
      id: project.id,
      name: project.name,
      internal_id: project.internalId,
      status: project.status,
      // Use the same getProjectPhase function for consistency with the chart
      phase: getProjectPhase(project),
      project_budget: project.budget?.toNumber() || 0,
      // Use the approved budget calculation that matches Budget-Planung
      approved_budget: calculateProjectApprovedBudget(project.id),
      // Use cached_plan_costs (Forecast) from the project
      forecast: project.cachedPlanCosts?.toNumber() || 0,
      actual_costs:
        costPlans
          .filter(
            (cp) =>
              cp.projectId === project.id &&
              (cp.status === "accrued" || cp.status === "invoiced")
          )
          .reduce((sum, cp) => sum + (cp.amount?.toNumber() || 0), 0) || 0,
      // Aggregated Ist-Kosten of this project up to the program's Stichtag,
      // populated by the forecast recalculation logic. Used by the
      // "Budgetverbrauch" column in the dashboard projects table.
      actual_costs_to_deadline:
        actualCostsSnapshotByProjectId.get(project.id)?.actualCosts ?? null,
      // Persisted Budgetverbrauch-Prozentsatz (zuletzt berechneter Wert).
      budget_usage_snapshot:
        actualCostsSnapshotByProjectId.get(project.id)?.budgetUsage ?? null,
      // Full (Ist + Plan) Personal- bzw. Sachmittelkosten dieses Projekts,
      // aus den persistierten Breakdown-Tabellen. Ermöglicht es der
      // Personal- vs. Sachkosten-Grafik, sich aus genau den in der Tabelle
      // gefilterten Projekten neu zu berechnen.
      personal_costs: personalCostsByProjectId.get(project.id) || 0,
      material_costs: materialCostsByProjectId.get(project.id) || 0,
      progress: project.progress || 0,
      time_progress: calcTimeProgress(
        project.startDate,
        project.endDate,
        project.programId
      ),
      time_start: toIsoOrNull(project.startDate),
      time_end: toIsoOrNull(project.endDate),
      time_stichtag: getStichtagIsoFor(project.programId),
      project_manager: project.projectManager 
        ? mitarbeiterMap.get(project.projectManager) || null
        : null,
      program: project.program
        ? {
            id: project.program.id,
            name: project.program.name,
            shortcut: project.program.programShortcut,
          }
        : null,
      // Phase dates for dynamic phase calculation on the client
      phases: {
        initialisierung: {
          start: project.initializationStartDate?.toISOString() || null,
          end: project.initializationEndDate?.toISOString() || null,
        },
        umsetzung: {
          start: project.executionStartDate?.toISOString() || null,
          end: project.executionEndDate?.toISOString() || null,
        },
        abschluss: {
          start: project.closureStartDate?.toISOString() || null,
          end: project.closureEndDate?.toISOString() || null,
        },
      },
    }));

    // Map cost centers for the list
    const costCentersList = costCenters.map((cc: any) => {
      const ccCostPlans = costPlans.filter((cp) => {
        const epic = epics.find((e) => e.id === cp.epicId);
        return epic?.costCenterId === cc.id;
      });
      // Ist-Kosten dieses Kostenträgers: Sachmittel-Ist nach Datendump-Logik
      // (pro Zelle Rechnung > Abgrenzung; Plan zählt nicht).
      const actualCosts = computeSachmittelIstCosts(ccCostPlans);
      const budget = parseFloat(cc.budget) || 0;
      const pspElements = Array.from(
        pspElementsByCostCenterId.get(cc.id) || []
      );

      return {
        id: cc.id,
        name: cc.name,
        type: cc.type,
        approval_status: cc.approval_status,
        budget: budget,
        actual_costs: actualCosts,
        actual_costs_to_deadline:
          actualCostsSnapshotByCostCenterId.get(cc.id)?.actualCosts ?? null,
        budget_usage_snapshot:
          actualCostsSnapshotByCostCenterId.get(cc.id)?.budgetUsage ?? null,
        budget_usage: budget > 0 ? (actualCosts / budget) * 100 : 0,
        progress:
          cc.approval_status === "abgeschlossen"
            ? 100
            : cc.approval_status === "freigegeben"
              ? 50
              : 0,
        time_progress: calcTimeProgress(
          cc.start_date ? new Date(cc.start_date) : null,
          cc.end_date ? new Date(cc.end_date) : null,
          (cc.program_id as string) ?? null
        ),
        time_start: cc.start_date
          ? new Date(cc.start_date as string).toISOString()
          : null,
        time_end: cc.end_date
          ? new Date(cc.end_date as string).toISOString()
          : null,
        time_stichtag: getStichtagIsoFor((cc.program_id as string) ?? null),
        owner: cc.owner_first_name
          ? `${cc.owner_first_name} ${cc.owner_last_name}`
          : null,
        program_id: (cc.program_id as string) ?? null,
        psp_elements: pspElements,
        project_id: (cc.project_id as string) ?? null,
        project: cc.project_name
          ? {
              name: cc.project_name,
              internal_id: cc.project_internal_id,
            }
          : null,
      };
    });

    // Map epics for the list
    const epicsList = epics.map((epic) => {
      const epicCostPlans = costPlans.filter((cp) => cp.epicId === epic.id);
      // Ist-Kosten dieses Epics: Sachmittel-Ist nach Datendump-Logik
      // (pro Zelle Rechnung > Abgrenzung; Plan zählt nicht).
      const actualCosts = computeSachmittelIstCosts(epicCostPlans);
      const budget = epic.budget?.toNumber() || 0;

      return {
        id: epic.id,
        name: epic.name,
        type: epic.type,
        release_status: epic.releaseStatus,
        budget: budget,
        actual_costs: actualCosts,
        actual_costs_to_deadline:
          actualCostsSnapshotByEpicId.get(epic.id)?.actualCosts ?? null,
        budget_usage_snapshot:
          actualCostsSnapshotByEpicId.get(epic.id)?.budgetUsage ?? null,
        budget_usage: budget > 0 ? (actualCosts / budget) * 100 : 0,
        progress:
          epic.releaseStatus === "done"
            ? 100
            : epic.releaseStatus === "implementing"
              ? 50
              : 0,
        time_progress: calcTimeProgress(
          epic.startDate,
          epic.endDate,
          epic.programId
        ),
        time_start: toIsoOrNull(epic.startDate),
        time_end: toIsoOrNull(epic.endDate),
        time_stichtag: getStichtagIsoFor(epic.programId),
        owner: epic.owner
          ? `${epic.owner.firstName} ${epic.owner.lastName}`
          : null,
        program_id: epic.programId ?? null,
        psp_elements: (epic.pspElements || []).filter(
          (s): s is string => typeof s === "string" && s.length > 0
        ),
        project_id: epic.project?.id ?? null,
        project: epic.project
          ? {
              name: epic.project.name,
              internal_id: epic.project.internalId,
            }
          : null,
        cost_center: epic.costCenter
          ? {
              id: epic.costCenter.id,
              name: epic.costCenter.name,
            }
          : null,
      };
    });

    // Sum the persisted "Plan nach Stichtag" breakdown across the currently
    // displayed projects. Projects that have never been recalculated have no
    // breakdown row and therefore contribute 0.
    const planCostsPersonalTotal = planCostsBreakdowns.reduce(
      (sum, b) => sum + (b.planCostsPersonal?.toNumber() || 0),
      0
    );
    const planCostsSachmittelTotal = planCostsBreakdowns.reduce(
      (sum, b) => sum + (b.planCostsSachmittel?.toNumber() || 0),
      0
    );

    // Sum the persisted "Ist bis Stichtag" breakdown across the same
    // projects. Counterpart of the plan totals above.
    const istCostsPersonalTotal = istCostsBreakdowns.reduce(
      (sum, b) => sum + (b.istCostsPersonal?.toNumber() || 0),
      0
    );
    const istCostsSachmittelTotal = istCostsBreakdowns.reduce(
      (sum, b) => sum + (b.istCostsSachmittel?.toNumber() || 0),
      0
    );

    // The Personal- vs. Sachkosten chart shows the FULL costs per type, i.e.
    // Ist (bis Stichtag) + Plan (nach Stichtag). Previously only the Plan
    // portion was surfaced, which is why the values looked too small.
    const personalCostsTotal = istCostsPersonalTotal + planCostsPersonalTotal;
    const materialCostsTotal =
      istCostsSachmittelTotal + planCostsSachmittelTotal;

    // Return dashboard data
    return NextResponse.json({
      programs: programs.map((p) => ({
        id: p.id,
        name: p.name,
        shortcut: p.programShortcut,
      })),
      projectStats,
      costCenterStats,
      epicStats,
      budgetOverview: {
        // Programm-Budget: Summe aus Eigenleistung + Fremdleistung der
        // Programm-Budget-Datensätze (project_id = null, period_type = "total").
        // Entspricht der Zeile "Programm-Budget" / Spalte "Budget (Total)"
        // auf der Seite /konfiguration/budgets im Tab "Programm".
        totalBudget: budgets
          .filter(
            (b) =>
              b.projectId === null &&
              b.periodType === "total"
          )
          .reduce((sum, b) => sum + (b.amount?.toNumber() || 0), 0),
        actualCosts: totalActualCosts,
        plannedCosts: costPlans
          .filter((cp) => cp.status === "planned")
          .reduce((sum, cp) => sum + (cp.amount?.toNumber() || 0), 0),
        totalCostCenterBudget,
        // Personalkosten der Personal- vs. Sachkosten-Grafik:
        // Summe aus Ist (bis Stichtag) + Plan (nach Stichtag) der
        // Personalplanung über alle aktuell angezeigten Projekte (aus
        // ProjectIstCostsBreakdown + ProjectPlanCostsBreakdown, befüllt
        // durch "Daten aktualisieren" im Projekte-Tab).
        personalCosts: personalCostsTotal,
        // Sachmittelkosten der Personal- vs. Sachkosten-Grafik:
        // Summe aus Ist (bis Stichtag) + Plan (nach Stichtag) der Sachmittel
        // über alle aktuell angezeigten Projekte.
        materialCosts: materialCostsTotal,
        // Freigegebenes Programm-Budget: Summe aus Eigenleistung + Fremdleistung
        // der Programm-Budget-Datensätze (project_id = null, period_type = "total").
        // Entspricht der Zeile "Programm-Budget" / Spalte "Freigeg. (Total)"
        // auf der Seite /konfiguration/budgets im Tab "Programm".
        releasedBudget: budgets
          .filter(
            (b) =>
              b.projectId === null &&
              b.periodType === "total"
          )
          .reduce(
            (sum, b) => sum + (b.approvedAmount?.toNumber() || 0),
            0
          ),
        // Sum of "Forecast" column from projects list (same as project table)
        totalForecast: projectsList.reduce(
          (sum, p) => sum + (p.forecast || 0),
          0
        ),
      },
      projects: projectsList,
      costCenters: costCentersList,
      epics: epicsList,
    });
  } catch (error: any) {
    console.error("Error fetching dashboard data:", error);
    return NextResponse.json(
      { error: "Failed to fetch dashboard data", details: error.message },
      { status: 500 }
    );
  }
}


export const GET = withApiGuard(_GET);
