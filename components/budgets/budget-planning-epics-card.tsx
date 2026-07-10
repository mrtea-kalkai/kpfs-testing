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
import { Skeleton } from "@/components/ui/skeleton";
import { Calculator } from "lucide-react";
import {
  CostCenterDTO,
  CostCenterDTOArraySchema,
  EpicDTO,
  EpicDTOArraySchema,
} from "@/lib/types";
import { fetchAPI } from "@/lib/api";

// Format number with Swiss locale (apostrophe as thousands separator)
function formatNumber(value: number): string {
  return value.toLocaleString("de-CH");
}

interface BudgetPlanningEpicsCardProps {
  programId: string;
  selectedProjectId?: string | null; // Project filter from parent
  lbcFilter?: string; // Cost center filter (LBC)
  typeFilter?: string; // Type filter
  statusFilter?: string; // Status filter
  showInactive?: boolean;
  cutoffDate?: string;
  pspFilter?: string;
  refreshKey?: number; // Trigger to reload data
  activeYears?: number[]; // Filter by active years
}

export default function BudgetPlanningEpicsCard({
  programId,
  selectedProjectId,
  lbcFilter = "",
  typeFilter = "all",
  statusFilter = "all",
  // showInactive wird absichtlich nicht mehr verwendet:
  // Die Kalkulation bezieht immer alle Epics (aktive und inaktive) ein.
  cutoffDate,
  pspFilter = "",
  refreshKey = 0,
  activeYears = [],
}: BudgetPlanningEpicsCardProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [costCenters, setCostCenters] = useState<CostCenterDTO[]>([]);
  const [epics, setEpics] = useState<EpicDTO[]>([]);

  // Load data
  const loadData = useCallback(async () => {
    setIsLoading(true);

    try {
      const [costCentersData, epicsData] = await Promise.all([
        fetchAPI<CostCenterDTO[]>(
          `/api/cost-centers?program_id=${programId}`,
          CostCenterDTOArraySchema
        ),
        fetchAPI<EpicDTO[]>(
          `/api/epics?program_id=${programId}`,
          EpicDTOArraySchema
        ),
      ]);

      setCostCenters(costCentersData);
      setEpics(epicsData);
    } catch (error) {
      console.error("Error loading data for epic budget planning:", error);
    } finally {
      setIsLoading(false);
    }
  }, [programId]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshKey]);

  // Calculate totals based on filters
  const calculatedData = useMemo(() => {
    // Check if we should filter by years - if activeYears is empty, exclude everything
    const hasYearFilter = activeYears && activeYears.length > 0;

    // If no years are selected, return zeros
    if (!hasYearFilter) {
      return {
        costCenterBudgetTotal: 0,
        epicBudgetTotal: 0,
        budgetDelta: 0,
        filteredEpicsCount: 0,
        filteredCostCentersCount: 0,
        hasYearFilter: false,
      };
    }

    // Check if project filter is active
    const hasProjectFilter = selectedProjectId && selectedProjectId !== "__all__";

    // Inaktive Epics werden bewusst NICHT herausgefiltert –
    // die Kalkulation bezieht immer alle Epics (aktive und inaktive) ein.
    const filteredEpics = epics
      .filter((epic) => {
        // Project filter
        if (!hasProjectFilter) return true;
        return epic.project_id === selectedProjectId;
      })
      .filter((epic) => {
        if (!epic.end_date || !cutoffDate) return true;
        return new Date(epic.end_date) >= new Date(cutoffDate);
      })
      .filter((epic) => {
        if (!pspFilter.trim()) return true;
        const filterLower = pspFilter.toLowerCase();
        return epic.psp_elements?.some((psp) =>
          psp.toLowerCase().includes(filterLower)
        );
      })
      .filter((epic) => {
        if (!lbcFilter || lbcFilter === "__all__") return true;
        return epic.cost_center_id === lbcFilter;
      })
      .filter((epic) => {
        // Type filter
        if (typeFilter === "all") return true;
        return epic.type === typeFilter;
      })
      .filter((epic) => {
        // Status filter
        if (statusFilter === "all") return true;
        return epic.release_status === statusFilter;
      })
      .filter((epic) => {
        // Year filter - filter by epic date range
        if (!epic.start_date && !epic.end_date) return true;
        
        const epicStartYear = epic.start_date 
          ? new Date(epic.start_date).getFullYear() 
          : Number.MIN_SAFE_INTEGER;
        const epicEndYear = epic.end_date 
          ? new Date(epic.end_date).getFullYear() 
          : Number.MAX_SAFE_INTEGER;
        
        // Check if any active year overlaps with epic date range
        return activeYears.some(year => year >= epicStartYear && year <= epicEndYear);
      });

    // Filter cost centers based on LBC filter, project filter and year filter
    const filteredCostCenters = costCenters.filter((cc) => {
      const lbcMatch = !lbcFilter || lbcFilter === "__all__" ? cc.is_active : cc.id === lbcFilter;
      
      // Project filter
      const projectMatch = !hasProjectFilter || cc.project_id === selectedProjectId;
      
      // Year filter - filter by cost center date range
      if (!cc.start_date && !cc.end_date) return lbcMatch && projectMatch;
      
      const ccStartYear = cc.start_date 
        ? new Date(cc.start_date).getFullYear() 
        : Number.MIN_SAFE_INTEGER;
      const ccEndYear = cc.end_date 
        ? new Date(cc.end_date).getFullYear() 
        : Number.MAX_SAFE_INTEGER;
      
      // Check if any active year overlaps with cost center date range
      const yearMatch = activeYears.some(year => year >= ccStartYear && year <= ccEndYear);
      return lbcMatch && projectMatch && yearMatch;
    });

    // Calculate cost center budget total (sum of filtered cost center budgets)
    const costCenterBudgetTotal = filteredCostCenters.reduce(
      (sum, cc) => sum + (cc.budget || 0),
      0
    );

    // Calculate epic budget total (sum of filtered epic budgets)
    const epicBudgetTotal = filteredEpics.reduce(
      (sum, epic) => sum + (epic.budget || 0),
      0
    );

    // Calculate delta
    const budgetDelta = costCenterBudgetTotal - epicBudgetTotal;

    return {
      costCenterBudgetTotal,
      epicBudgetTotal,
      budgetDelta,
      filteredEpicsCount: filteredEpics.length,
      filteredCostCentersCount: filteredCostCenters.length,
      hasYearFilter,
    };
  }, [epics, costCenters, lbcFilter, typeFilter, statusFilter, selectedProjectId, cutoffDate, pspFilter, activeYears]);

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

  // Get cost center label based on filter
  const getCostCenterLabel = () => {
    if (lbcFilter && lbcFilter !== "__all__") {
      const costCenter = costCenters.find((cc) => cc.id === lbcFilter);
      return costCenter ? `Kostenträger (${costCenter.name})` : "Kostenträger";
    }
    return "Kostenträger";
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
          Budgetplanung Epics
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
                <TableHead className="w-1/2"></TableHead>
                <TableHead className="text-right">Budget (Total)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {/* Row 1: Cost Center Budget */}
              <TableRow>
                <TableCell className="font-medium text-gray-600">
                  {getCostCenterLabel()}
                </TableCell>
                <TableCell className="text-right">
                  {formatNumber(calculatedData.costCenterBudgetTotal)}
                </TableCell>
              </TableRow>

              {/* Row 2: Epic Budget Total */}
              <TableRow>
                <TableCell className="font-medium text-gray-600">
                  - Epics
                </TableCell>
                <TableCell className="text-right">
                  {formatNumber(calculatedData.epicBudgetTotal)}
                </TableCell>
              </TableRow>

              {/* Row 3: Delta */}
              <TableRow className="bg-slate-50/50">
                <TableCell className="font-semibold">Delta</TableCell>
                <TableCell className="text-right">
                  {formatDelta(calculatedData.budgetDelta)}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
