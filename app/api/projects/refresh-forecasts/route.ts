import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Force dynamic rendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

interface DataDumpRow {
  jahr: number;
  monat: number | null;
  tag: number | null;
  kostenIst: number | null;
  kostenPlan: number | null;
}

interface PaginatedDataDumpResponse {
  success: boolean;
  data: DataDumpRow[];
  meta: {
    page: number;
    pageSize: number;
    totalCount: number;
    totalPages: number;
  };
  error?: string;
}

// POST /api/projects/refresh-forecasts - Refresh forecasts for multiple projects
async function _POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { projectIds } = body as { projectIds: string[] };

    if (!projectIds || !Array.isArray(projectIds) || projectIds.length === 0) {
      return NextResponse.json(
        { error: "projectIds array is required" },
        { status: 400 }
      );
    }

    // Fetch all projects with their programs
    const projects = await prisma.project.findMany({
      where: {
        id: { in: projectIds },
      },
      include: {
        program: {
          select: {
            id: true,
            deadline: true,
          },
        },
      },
    });

    const results: {
      projectId: string;
      projectName: string;
      success: boolean;
      forecast?: number;
      error?: string;
    }[] = [];

    // Process each project sequentially
    for (const project of projects) {
      try {
        if (!project.program) {
          results.push({
            projectId: project.id,
            projectName: project.name,
            success: false,
            error: "Project has no associated program",
          });
          continue;
        }

        // Re-fetch the program's deadline to get the latest value
        const currentProgram = await prisma.program.findUnique({
          where: { id: project.program.id },
          select: { deadline: true },
        });

        // Fetch ALL report rows for this program + project (paginated)
        const pageSize = 100;
        let page = 1;
        let totalPages = 1;
        const allRows: DataDumpRow[] = [];

        const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || request.nextUrl.origin;

        do {
          const params = new URLSearchParams({
            programId: project.program.id,
            projectId: project.id,
            planungsversion: "Forecast",
            page: page.toString(),
            pageSize: pageSize.toString(),
          });

          const response = await fetch(
            `${baseUrl}/api/reports/data-dump?${params.toString()}`
          );
          
          if (!response.ok) {
            throw new Error(`Report API returned status ${response.status}`);
          }
          
          const data: PaginatedDataDumpResponse = await response.json();
          if (!data.success) {
            throw new Error(data.error || "Unknown error loading report data");
          }
          
          allRows.push(...data.data);
          totalPages = data.meta.totalPages;
          page += 1;
        } while (page <= totalPages);

        // Stichtag = program.deadline (inclusive for Ist, exclusive for Plan)
        const stichtagStr = currentProgram?.deadline;
        let stichtagTime: number | null = null;
        if (stichtagStr) {
          const parsed = new Date(stichtagStr);
          if (!isNaN(parsed.getTime())) {
            // Normalize to end-of-day UTC for inclusive comparison
            stichtagTime = Date.UTC(
              parsed.getUTCFullYear(),
              parsed.getUTCMonth(),
              parsed.getUTCDate()
            );
          }
        }

        const toRowTime = (row: DataDumpRow): number => {
          return Date.UTC(row.jahr, (row.monat || 1) - 1, row.tag || 1);
        };

        let kostenIstTotal = 0;
        let kostenPlanTotal = 0;

        for (const row of allRows) {
          const rowTime = toRowTime(row);

          if (typeof row.kostenIst === "number" && row.kostenIst !== 0) {
            // Ist: include rows up to and including the stichtag
            if (stichtagTime === null || rowTime <= stichtagTime) {
              kostenIstTotal += row.kostenIst;
            }
          }

          if (typeof row.kostenPlan === "number" && row.kostenPlan !== 0) {
            // Plan: include rows strictly after the stichtag
            if (stichtagTime === null || rowTime > stichtagTime) {
              kostenPlanTotal += row.kostenPlan;
            }
          }
        }

        const totalForecast = kostenIstTotal + kostenPlanTotal;

        // Persist the freshly calculated forecast to the database
        await prisma.project.update({
          where: { id: project.id },
          data: {
            cachedPlanCosts: totalForecast,
            planCostsUpdatedAt: new Date(),
          },
        });

        // Persist the aggregated Ist-Kosten up to the Stichtag in a
        // dedicated snapshot table. This is consumed by the dashboard's
        // "Budgetverbrauch" column (actual costs / project_budget). We
        // also persist the freshly computed Budgetverbrauch-Prozentsatz
        // alongside the Ist-Kosten so the dashboard can always read the
        // last calculated value directly from the snapshot row.
        const projectBudgetNum = project.budget?.toNumber() ?? null;
        const budgetReference =
          projectBudgetNum && projectBudgetNum > 0 ? projectBudgetNum : null;
        const budgetUsage =
          budgetReference !== null
            ? (kostenIstTotal / budgetReference) * 100
            : null;
        await prisma.projectActualCostsSnapshot.upsert({
          where: { projectId: project.id },
          update: {
            actualCostsToDeadline: kostenIstTotal,
            programDeadline: currentProgram?.deadline ?? null,
            budgetReference,
            budgetUsage,
            calculatedAt: new Date(),
          },
          create: {
            projectId: project.id,
            actualCostsToDeadline: kostenIstTotal,
            programDeadline: currentProgram?.deadline ?? null,
            budgetReference,
            budgetUsage,
          },
        });

        results.push({
          projectId: project.id,
          projectName: project.name,
          success: true,
          forecast: totalForecast,
        });
      } catch (error: any) {
        console.error(`Error calculating forecast for project ${project.id}:`, error);
        results.push({
          projectId: project.id,
          projectName: project.name,
          success: false,
          error: error.message || "Unknown error",
        });
      }
    }

    return NextResponse.json({
      success: true,
      results,
      updatedCount: results.filter((r) => r.success).length,
      failedCount: results.filter((r) => !r.success).length,
    });
  } catch (error: any) {
    console.error("Error refreshing forecasts:", error);
    return NextResponse.json(
      { error: "Failed to refresh forecasts", details: error.message },
      { status: 500 }
    );
  }
}


export const POST = withApiGuard(_POST);
