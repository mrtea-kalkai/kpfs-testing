"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { Calculator, Info } from "lucide-react";
import {
  BudgetDTO,
  BudgetDTOArraySchema,
  CostCenterDTO,
  CostCenterDTOArraySchema,
  ProjectDTO,
  ProjectDTOArraySchema,
} from "@/lib/types";
import { fetchAPI } from "@/lib/api";

// Format number with Swiss locale (apostrophe as thousands separator)
function formatNumber(value: number): string {
  return value.toLocaleString('de-CH');
}

interface BudgetPlanningCostCentersCardProps {
  programId: string;
  selectedProjectId?: string | null; // "__all__" or project id
  typeFilter?: string; // "all", "LBC", "SLA", "Sonstiges"
  statusFilter?: string; // "all", "active", "inactive"
  refreshKey?: number; // Trigger to reload data
  activeYears?: number[]; // Filter by active years
}

export default function BudgetPlanningCostCentersCard({
  programId,
  selectedProjectId,
  typeFilter = "all",
  statusFilter = "all",
  refreshKey = 0,
  activeYears = [],
}: BudgetPlanningCostCentersCardProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [budgets, setBudgets] = useState<BudgetDTO[]>([]);
  const [costCenters, setCostCenters] = useState<CostCenterDTO[]>([]);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);

  // Load data
  const loadData = useCallback(async () => {
    setIsLoading(true);

    try {
      const [budgetsData, costCentersData, projectsData] = await Promise.all([
        fetchAPI<BudgetDTO[]>(
          `/api/budgets?program_id=${programId}`,
          BudgetDTOArraySchema
        ),
        fetchAPI<CostCenterDTO[]>(
          `/api/cost-centers?program_id=${programId}`,
          CostCenterDTOArraySchema
        ),
        fetchAPI<ProjectDTO[]>(
          `/api/projects?program_id=${programId}`,
          ProjectDTOArraySchema
        ),
      ]);

      setBudgets(budgetsData);
      setCostCenters(costCentersData);
      setProjects(projectsData);
    } catch (error) {
      console.error("Error loading data for budget planning:", error);
    } finally {
      setIsLoading(false);
    }
  }, [programId]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshKey]);

  // Calculate totals based on filters
  const calculatedData = useMemo(() => {
    // Determine if we're looking at a specific project or the entire program
    const isProjectSelected =
      selectedProjectId && selectedProjectId !== "__all__";

    // Check if we have year filter - if activeYears is empty, exclude everything
    const hasYearFilter = activeYears && activeYears.length > 0;
    
    // If no years are selected, return zeros
    if (!hasYearFilter) {
      return {
        isProjectSelected,
        hasYearFilter: false,
        programProjectBudgetTotal: 0,
        programProjectApprovedBudgetTotal: 0,
        costCenterBudgetTotal: 0,
        costCenterApprovedBudgetTotal: 0,
        budgetDelta: 0,
        approvedBudgetDelta: 0,
      };
    }

    // Filter cost centers based on type and status filters
    // Also filter by year if activeYears is provided
    const filteredCostCenters = costCenters.filter((cc) => {
      // Type filter
      const typeMatch = typeFilter === "all" || cc.type === typeFilter;

      // Status filter
      const statusMatch =
        statusFilter === "all" ||
        (statusFilter === "active" && cc.is_active) ||
        (statusFilter === "inactive" && !cc.is_active);

      // Project filter - if a project is selected, only show cost centers for that project
      const projectMatch =
        !isProjectSelected || cc.project_id === selectedProjectId;

      // Year filter - filter by cost center date range
      let yearMatch = true;
      if (cc.start_date && cc.end_date) {
        const ccStartYear = new Date(cc.start_date).getFullYear();
        const ccEndYear = new Date(cc.end_date).getFullYear();
        // Check if any active year overlaps with cost center date range
        yearMatch = activeYears.some(year => year >= ccStartYear && year <= ccEndYear);
      }

      return typeMatch && statusMatch && projectMatch && yearMatch;
    });

    // Calculate cost center totals
    // Budget = sum of all cost center budgets
    // Approved Budget = sum of cost centers with approval_status = "freigegeben" OR "abgeschlossen"
    let costCenterBudgetTotal = 0;
    let costCenterApprovedBudgetTotal = 0;

    filteredCostCenters.forEach((cc) => {
      costCenterBudgetTotal += cc.budget || 0;
      if (cc.approval_status === "freigegeben" || cc.approval_status === "abgeschlossen") {
        costCenterApprovedBudgetTotal += cc.budget || 0;
      }
    });

    // Calculate program/project budget totals from the budgets table
    // Use the "total" period_type budgets directly from the program or project
    let programProjectBudgetTotal = 0;
    let programProjectApprovedBudgetTotal = 0;

    if (isProjectSelected) {
      // Get project total budgets (period_type = "total")
      // Sum both eigenleistung and fremdleistung for the selected project
      const projectTotalBudgets = budgets.filter(
        (b) =>
          b.project_id === selectedProjectId && 
          b.period_type === "total"
      );

      projectTotalBudgets.forEach((b) => {
        programProjectBudgetTotal += b.amount || 0;
        programProjectApprovedBudgetTotal += b.approved_amount || 0;
      });
    } else {
      // No specific project selected - use program total budgets (period_type = "total", no project_id)
      // This represents the overall program budget (Eigenleistung + Fremdleistung)
      const programTotalBudgets = budgets.filter(
        (b) => 
          !b.project_id && 
          b.period_type === "total"
      );

      programTotalBudgets.forEach((b) => {
        programProjectBudgetTotal += b.amount || 0;
        programProjectApprovedBudgetTotal += b.approved_amount || 0;
      });
    }

    // Calculate deltas
    const budgetDelta = programProjectBudgetTotal - costCenterBudgetTotal;
    const approvedBudgetDelta =
      programProjectApprovedBudgetTotal - costCenterApprovedBudgetTotal;

    return {
      isProjectSelected,
      hasYearFilter,
      programProjectBudgetTotal,
      programProjectApprovedBudgetTotal,
      costCenterBudgetTotal,
      costCenterApprovedBudgetTotal,
      budgetDelta,
      approvedBudgetDelta,
    };
  }, [budgets, costCenters, selectedProjectId, typeFilter, statusFilter, activeYears]);

  // Get row label based on context
  const getFirstRowLabel = () => {
    if (calculatedData.isProjectSelected) {
      const project = projects.find((p) => p.id === selectedProjectId);
      return project ? `Projektbudget (${project.name})` : "Projektbudget";
    }
    return "Programm- / Projekt";
  };

  // Format delta with color coding
  const formatDelta = (value: number) => {
    const isPositive = value > 0;
    const isNegative = value < 0;
    const formattedValue = formatNumber(Math.abs(value));

    if (isPositive) {
      return (
        <span className="text-green-600 font-semibold">{formattedValue}</span>
      );
    } else if (isNegative) {
      return (
        <span className="text-red-600 font-semibold">-{formattedValue}</span>
      );
    }
    return <span className="font-semibold">{formattedValue}</span>;
  };

  if (isLoading) {
    return (
      <Card className="glass-effect mb-6">
        <CardHeader>
          <Skeleton className="h-6 w-64" />
        </CardHeader>
        <CardContent>
          <Skeleton className="h-32 w-full" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="glass-effect mb-6">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Calculator className="w-5 h-5" />
          Budgetplanung Kostenträger
        </CardTitle>
        <p className="hidden text-sm text-muted-foreground">
          Filter werden berücksichtigt
        </p>
      </CardHeader>
      <CardContent>
        <div className="border rounded-lg overflow-hidden">
          <Table>
            <TableHeader className="bg-slate-50">
              <TableRow>
                <TableHead className="w-1/3"></TableHead>
                <TableHead className="text-right">
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="inline-flex items-center gap-1 cursor-help">
                          Budget (Total)
                          <Info className="w-3 h-3 text-gray-400" />
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>Es werden alle Kostenträger berücksichtigt.</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </TableHead>
                <TableHead className="text-right">
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="inline-flex items-center gap-1 cursor-help">
                          Freigeg. Budget (Total)
                          <Info className="w-3 h-3 text-gray-400" />
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>Es werden nur Kostenträger mit Status &apos;freigegeben&apos; und &apos;abgeschlossen&apos; berücksichtigt.</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {/* Row 1: Program or Project Budget */}
              <TableRow>
                <TableCell className="font-medium text-gray-600">
                  {getFirstRowLabel()}
                </TableCell>
                <TableCell className="text-right">
                  {formatNumber(calculatedData.programProjectBudgetTotal)}
                </TableCell>
                <TableCell className="text-right">
                  {formatNumber(
                    calculatedData.programProjectApprovedBudgetTotal
                  )}
                </TableCell>
              </TableRow>

              {/* Row 2: Cost Center Totals */}
              <TableRow>
                <TableCell className="font-medium text-gray-600">
                  - Kostenträger
                </TableCell>
                <TableCell className="text-right">
                  {formatNumber(calculatedData.costCenterBudgetTotal)}
                </TableCell>
                <TableCell className="text-right">
                  {formatNumber(calculatedData.costCenterApprovedBudgetTotal)}
                </TableCell>
              </TableRow>

              {/* Row 3: Delta */}
              <TableRow className="bg-slate-50/50">
                <TableCell className="font-semibold">Delta</TableCell>
                <TableCell className="text-right">
                  {formatDelta(calculatedData.budgetDelta)}
                </TableCell>
                <TableCell className="text-right">
                  {formatDelta(calculatedData.approvedBudgetDelta)}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
