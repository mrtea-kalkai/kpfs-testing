import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/reports/mitarbeiter-from-istdaten
 *
 * Returns a list of unique employees relevant for the given programs and
 * optionally projects. The list is the UNION of two sources:
 *
 *  1) Ist-Daten (ActualHour):
 *     Resolved via the chain
 *       Programm → Projekt → Kostenträger (CostCenter) → Epic → PSP-Element
 *     An ActualHour belongs to a Program/Project if its pspElement is
 *     contained in an Epic that belongs to a CostCenter of that Project/
 *     Program.
 *
 *  2) Personalplanung (ResourcePlan):
 *     ResourcePlan rows are directly linked to a programId / projectId and
 *     reference a Mitarbeiter via mitarbeiterId. Generic (mitarbeiterId =
 *     null) plans contribute no concrete employee and are skipped.
 *
 * Duplicates are removed via the personalNumber as a stable key.
 */
async function _GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    
    const rawProgramId = searchParams.get("programId") || "";
    const rawProjectId = searchParams.get("projectId") || "";
    
    // Parse program IDs - support "__all__" or comma-separated IDs
    let programIds: string[] = [];
    
    if (rawProgramId === "__all__") {
      const allPrograms = await prisma.program.findMany({
        where: {
          isActive: true,
          status: { in: ["planning", "active"] },
        },
        select: { id: true },
      });
      programIds = allPrograms.map((p) => p.id);
    } else if (rawProgramId.includes(",")) {
      programIds = rawProgramId.split(",").filter(Boolean);
    } else if (rawProgramId) {
      programIds = [rawProgramId];
    }
    
    if (programIds.length === 0) {
      return NextResponse.json({
        success: true,
        mitarbeiter: [],
      });
    }
    
    // Parse project IDs
    let projectIds: string[] | undefined;
    if (rawProjectId && rawProjectId !== "__all__") {
      if (rawProjectId.includes(",")) {
        projectIds = rawProjectId.split(",").filter(Boolean);
      } else {
        projectIds = [rawProjectId];
      }
    }
    
    // ------------------------------------------------------------------
    // Unified result map. Key = personalNumber (stable de-dup key across
    // both sources). Whichever source finds the employee first writes the
    // entry; later sources only fill in missing fields (e.g. names).
    // ------------------------------------------------------------------
    const resultMap = new Map<string, {
      id: string;
      personal_number: string;
      first_name: string;
      last_name: string;
    }>();

    // ==================================================================
    // Source 1: Ist-Daten (ActualHour) via PSP-element chain
    // ==================================================================

    // Get valid PSP elements by following the chain:
    // Programm → Projekt → Kostenträger (CostCenter) → Epic → PSP-Element
    const validPspElements = await getValidPspElementsForFilters(programIds, projectIds);

    // Collect personnel numbers from ActualHour (only if there are any
    // valid PSP elements — otherwise we'd return *every* booking).
    const filteredActualHours: Array<{
      personnelNumber: string;
      employeeName: string | null;
    }> = [];

    if (validPspElements.size > 0) {
      const actualHours = await prisma.actualHour.findMany({
        where: {
          isActive: true,
          personnelNumber: { not: null },
          pspElement: { not: null },
        },
        select: {
          personnelNumber: true,
          employeeName: true,
          pspElement: true,
        },
      });

      for (const ah of actualHours) {
        if (
          ah.personnelNumber &&
          ah.pspElement &&
          validPspElements.has(ah.pspElement)
        ) {
          filteredActualHours.push({
            personnelNumber: ah.personnelNumber,
            employeeName: ah.employeeName,
          });
        }
      }
    }

    // ==================================================================
    // Source 2: Personalplanung (ResourcePlan)
    // ResourcePlan is linked directly to programId / projectId and to a
    // Mitarbeiter via mitarbeiterId. Generic plans (mitarbeiterId = null)
    // are skipped because they don't reference a concrete employee.
    // ==================================================================

    interface ResourcePlanWhereClause {
      isActive: boolean;
      mitarbeiterId: { not: null };
      programId: { in: string[] };
      projectId?: { in: string[] };
    }

    const resourcePlanWhere: ResourcePlanWhereClause = {
      isActive: true,
      mitarbeiterId: { not: null },
      programId: { in: programIds },
    };

    if (projectIds && projectIds.length > 0) {
      resourcePlanWhere.projectId = { in: projectIds };
    }

    const resourcePlans = await prisma.resourcePlan.findMany({
      where: resourcePlanWhere,
      select: {
        mitarbeiter: {
          select: {
            id: true,
            personalNumber: true,
            firstName: true,
            lastName: true,
            isActive: true,
          },
        },
      },
    });

    // ==================================================================
    // Resolve Mitarbeiter master data for all personnel numbers seen in
    // ActualHour, then merge both sources into resultMap.
    // ==================================================================

    const istPersonnelNumbers = [
      ...new Set(filteredActualHours.map((ah) => ah.personnelNumber)),
    ];

    const mitarbeiterFromIst = istPersonnelNumbers.length > 0
      ? await prisma.mitarbeiter.findMany({
          where: {
            personalNumber: { in: istPersonnelNumbers },
            isActive: true,
          },
          select: {
            id: true,
            personalNumber: true,
            firstName: true,
            lastName: true,
          },
        })
      : [];

    const mitarbeiterMap = new Map(
      mitarbeiterFromIst.map((m) => [m.personalNumber, m]),
    );

    // Merge ActualHour-derived employees
    for (const ah of filteredActualHours) {
      if (resultMap.has(ah.personnelNumber)) continue;

      const mitarbeiterRecord = mitarbeiterMap.get(ah.personnelNumber);

      if (mitarbeiterRecord) {
        resultMap.set(ah.personnelNumber, {
          id: mitarbeiterRecord.id,
          personal_number: mitarbeiterRecord.personalNumber,
          first_name: mitarbeiterRecord.firstName,
          last_name: mitarbeiterRecord.lastName,
        });
      } else if (ah.employeeName) {
        // Fallback: employee booked time but is not in Mitarbeiter table.
        // Parse "Lastname Firstname" heuristically.
        const nameParts = ah.employeeName.split(" ");
        const lastName = nameParts[0] || "";
        const firstName = nameParts.slice(1).join(" ") || "";

        resultMap.set(ah.personnelNumber, {
          id: ah.personnelNumber, // no DB id available
          personal_number: ah.personnelNumber,
          first_name: firstName,
          last_name: lastName,
        });
      }
    }

    // Merge ResourcePlan-derived employees (skip inactive Mitarbeiter to
    // stay consistent with the Ist-Daten branch above).
    for (const rp of resourcePlans) {
      const m = rp.mitarbeiter;
      if (!m || !m.isActive) continue;
      if (resultMap.has(m.personalNumber)) continue;

      resultMap.set(m.personalNumber, {
        id: m.id,
        personal_number: m.personalNumber,
        first_name: m.firstName,
        last_name: m.lastName,
      });
    }

    const result = Array.from(resultMap.values());
    
    return NextResponse.json({
      success: true,
      mitarbeiter: result,
    });
  } catch (error) {
    console.error("Error loading mitarbeiter from Ist-Daten:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Fehler beim Laden der Mitarbeiter",
        mitarbeiter: [],
      },
      { status: 500 }
    );
  }
}

/**
 * Get all valid PSP elements for the given program and project filters.
 * 
 * The chain is: Programm → Projekt → Kostenträger (CostCenter) → Epic → PSP-Element
 * 
 * @param programIds Array of program IDs to filter by
 * @param projectIds Optional array of project IDs to filter by (more specific)
 * @returns Set of valid PSP element strings
 */
async function getValidPspElementsForFilters(
  programIds: string[],
  projectIds?: string[]
): Promise<Set<string>> {
  // Build the where clause for CostCenters
  // CostCenter belongs to a Program (programId) and optionally to a Project (projectId)
  interface CostCenterWhereClause {
    isActive: boolean;
    programId: { in: string[] };
    projectId?: { in: string[] } | string;
  }
  
  const costCenterWhere: CostCenterWhereClause = {
    isActive: true,
    programId: { in: programIds },
  };
  
  // If project IDs are specified, filter by them
  if (projectIds && projectIds.length > 0) {
    if (projectIds.length === 1) {
      costCenterWhere.projectId = projectIds[0];
    } else {
      costCenterWhere.projectId = { in: projectIds };
    }
  }
  
  // Get all CostCenters matching the filters
  const costCenters = await prisma.costCenter.findMany({
    where: costCenterWhere,
    select: { id: true },
  });
  
  const costCenterIds = costCenters.map((cc) => cc.id);
  
  if (costCenterIds.length === 0) {
    return new Set();
  }
  
  // Get all Epics belonging to these CostCenters
  const epics = await prisma.epic.findMany({
    where: {
      isActive: true,
      costCenterId: { in: costCenterIds },
    },
    select: {
      pspElements: true,
    },
  });
  
  // Collect all PSP elements from the epics
  const pspElements = new Set<string>();
  for (const epic of epics) {
    if (epic.pspElements && Array.isArray(epic.pspElements)) {
      for (const psp of epic.pspElements) {
        if (psp) {
          pspElements.add(psp);
        }
      }
    }
  }
  
  return pspElements;
}


export const GET = withApiGuard(_GET);
