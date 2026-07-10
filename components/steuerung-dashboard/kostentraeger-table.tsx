"use client";

import React, { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { FolderOpen, ArrowRight, RefreshCw, Loader2 } from "lucide-react";
import Link from "next/link";
import { DashboardCostCenter } from "@/lib/steuerung-dashboard-types";
import {
  fetchProgramDeadline,
  fetchAllDataDumpRows,
  stichtagToTime,
  aggregateIstAndPlan,
  type ForecastDataDumpRow,
} from "@/lib/forecast-aggregation";
import { toast } from "sonner";
import { usePermissions } from "@/hooks/use-permissions";
import { OptionMultiSelect } from "@/components/steuerung-dashboard/option-multi-select";
import {
  COST_CENTER_STATUS_OPTIONS,
  COST_CENTER_TYPE_OPTIONS,
} from "@/lib/dashboard-filter-options";

// Custom Progress Bar with color support
function ColoredProgressBar({
  value,
  colorClass,
}: {
  value: number;
  colorClass: string;
}) {
  return (
    <div className="relative h-2 w-full overflow-hidden rounded-full bg-gray-200">
      <div
        className={`h-full transition-all ${colorClass}`}
        style={{ width: `${Math.min(value, 100)}%` }}
      />
    </div>
  );
}

const formatCurrency = (value: number) => {
  return new Intl.NumberFormat("de-CH", {
    style: "decimal",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
};

/**
 * Budgetverbrauch-Zelle: Der Tooltip bleibt am Balken-Div verankert (Position
 * unverändert), wird aber durch Hover über die gesamte `<td>`-Zelle geöffnet.
 */
function BudgetUsageCell({
  budgetUsage,
  colorClass,
  actualCosts,
}: {
  budgetUsage: number;
  colorClass: string;
  actualCosts: number | null | undefined;
}) {
  const [open, setOpen] = useState(false);
  return (
    <TableCell
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      <div className="flex items-center gap-2">
        <Tooltip open={open} onOpenChange={setOpen}>
          <TooltipTrigger asChild>
            <div className="flex-1 min-w-[80px] cursor-default">
              <ColoredProgressBar value={budgetUsage} colorClass={colorClass} />
            </div>
          </TooltipTrigger>
          <TooltipContent
            side="top"
            align="center"
            className="max-w-xs text-xs leading-snug"
          >
            <div>
              <span className="font-semibold">Ist-Kosten: </span>
              {typeof actualCosts === "number"
                ? `CHF ${formatCurrency(actualCosts)}`
                : "—"}
            </div>
          </TooltipContent>
        </Tooltip>
        <span className="text-sm text-gray-600 w-12 text-right">
          {Math.round(budgetUsage)}%
        </span>
      </div>
    </TableCell>
  );
}

/**
 * Zeit-Zelle: Der Tooltip erklärt die Logik des Zeitfortschritts und bleibt am
 * Balken-Div verankert (Position unverändert), wird aber durch Hover über die
 * gesamte `<td>`-Zelle geöffnet.
 */
function TimeProgressCell({
  timeProgress,
  startIso,
  endIso,
  stichtagIso,
}: {
  timeProgress: number;
  startIso: string | null;
  endIso: string | null;
  stichtagIso: string;
}) {
  const [open, setOpen] = useState(false);
  const formatDate = (iso: string | null): string => {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("de-CH", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  };
  return (
    <TableCell
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      <div className="flex items-center gap-2">
        <Tooltip open={open} onOpenChange={setOpen}>
          <TooltipTrigger asChild>
            <div className="flex-1 min-w-[60px] cursor-default">
              <ColoredProgressBar
                value={timeProgress}
                colorClass="bg-blue-500"
              />
            </div>
          </TooltipTrigger>
          <TooltipContent
            side="top"
            align="center"
            className="text-xs leading-snug"
          >
            <div className="grid grid-cols-[auto_auto] gap-x-2 gap-y-0.5">
              <span className="font-semibold">Startdatum:</span>
              <span>{formatDate(startIso)}</span>
              <span className="font-semibold">Stichtag:</span>
              <span>{formatDate(stichtagIso)}</span>
              <span className="font-semibold">Enddatum:</span>
              <span>{formatDate(endIso)}</span>
            </div>
          </TooltipContent>
        </Tooltip>
        <span className="text-sm text-gray-600 w-12 text-right">
          {Math.round(timeProgress)}%
        </span>
      </div>
    </TableCell>
  );
}

interface KostentraegerTableProps {
  /** Cost centers already filtered by the global project filter. */
  costCenters: DashboardCostCenter[];
  programId?: string;
  onForecastsUpdated?: () => void;
  /** Currently selected status values. */
  statusFilter: string[];
  /** Currently selected type values. */
  typeFilter: string[];
  onStatusFilterChange: (values: string[]) => void;
  onTypeFilterChange: (values: string[]) => void;
}

const TYPE_COLORS: Record<string, string> = {
  LBC: "bg-blue-100 text-blue-800 border-blue-200",
  SLA: "bg-green-100 text-green-800 border-green-200",
  Sonstiges: "bg-gray-100 text-gray-800 border-gray-200",
};

const APPROVAL_STATUS_COLORS: Record<string, string> = {
  freigegeben: "bg-green-100 text-green-800 border-green-200",
  offen: "bg-yellow-100 text-yellow-800 border-yellow-200",
  abgeschlossen: "bg-gray-100 text-gray-600 border-gray-200",
};

const APPROVAL_STATUS_LABELS: Record<string, string> = {
  freigegeben: "Freigegeben",
  offen: "Offen",
  abgeschlossen: "Abgeschlossen",
};

export function KostentraegerTable({
  costCenters,
  programId,
  onForecastsUpdated,
  statusFilter,
  typeFilter,
  onStatusFilterChange,
  onTypeFilterChange,
}: KostentraegerTableProps) {
  const { appRole } = usePermissions();
  const isKpfsAdmin = appRole === "kpfs_admin";
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshingCostCenterIds, setRefreshingCostCenterIds] = useState<
    Set<string>
  >(new Set());
  // Locally cached Budgetverbrauch-Prozentsatz per cost center (mirror des
  // persistierten Snapshot-Werts).
  const [localBudgetUsageSnapshot, setLocalBudgetUsageSnapshot] = useState<
    Record<string, number | null>
  >({});

  // Apply status/type filters, then sort by progress descending.
  const statusSet = new Set(statusFilter);
  const typeSet = new Set(typeFilter);
  const filteredCostCenters = [...costCenters]
    .filter((cc) => {
      if (!statusSet.has(cc.approval_status)) {
        return false;
      }
      if (!typeSet.has(cc.type)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.progress - a.progress);

  // Get color class based on budget usage
  const getBudgetColor = (usage: number) => {
    if (usage < 80) return "bg-green-500";
    if (usage <= 100) return "bg-yellow-500";
    return "bg-red-500";
  };

  const saveCostCenterSnapshot = async (
    costCenterId: string,
    actualCostsToDeadline: number,
    programDeadline: string | null,
    budgetReference: number | null,
    budgetUsage: number | null,
  ) => {
    try {
      const resp = await fetch(
        `/api/cost-centers/${costCenterId}/actual-costs-snapshot`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            actualCostsToDeadline,
            programDeadline,
            budgetReference,
            budgetUsage,
          }),
        },
      );
      if (!resp.ok) {
        console.error(
          `Failed to save cost center actual costs snapshot ${costCenterId}: ${resp.status}`,
        );
      }
    } catch (err) {
      console.error(`Error saving cost center snapshot ${costCenterId}:`, err);
    }
  };

  // Recalculate Ist-Kosten bis Stichtag for a single cost center.
  // Filtering chain: PSP-Element -> Epic -> CostCenter. The union of all
  // PSP-Elements of the cost center's epics is provided by the API in
  // `cc.psp_elements`. Together with the Ist-Kosten the freshly computed
  // Budgetverbrauch-Prozentsatz is persisted into the same snapshot row.
  //
  // `ctx` (optional): pre-fetched program-wide data (rows + Stichtag) that
  // is shared across all cost centers of the same program during a
  // "Alle aktualisieren" run. Passing it changes NOTHING about the result —
  // the rows are exactly what this function would have fetched itself
  // (same programId, planungsversion=Forecast, no projectId) and the
  // Stichtag is the same program deadline — it only avoids re-fetching /
  // re-computing the identical dump once per cost center.
  const recalculateCostCenterActualCosts = async (
    cc: DashboardCostCenter,
    ctx?: { rows: ForecastDataDumpRow[]; stichtagStr: string | null },
  ): Promise<number | null> => {
    if (!cc.program_id) {
      console.error("Cost center has no program:", cc.id);
      return null;
    }
    const budgetRef = cc.budget > 0 ? cc.budget : null;
    const pspSet = new Set<string>(cc.psp_elements || []);
    if (pspSet.size === 0) {
      // Berechnung wurde durchgeführt (es gibt nur nichts zu summieren) →
      // Snapshot mit 0 % persistieren, nicht null. Damit zeigt die Tabelle
      // beim Reload "0 %" statt "—".
      const usage = 0;
      await saveCostCenterSnapshot(cc.id, 0, null, budgetRef, usage);
      setLocalBudgetUsageSnapshot((prev) => ({ ...prev, [cc.id]: usage }));
      return 0;
    }

    const stichtagStr = ctx ? ctx.stichtagStr : await fetchProgramDeadline(cc.program_id);
    const stichtagTime = stichtagToTime(stichtagStr);

    const allRows = ctx ? ctx.rows : await fetchAllDataDumpRows({ programId: cc.program_id });
    const { kostenIstTotal } = aggregateIstAndPlan(
      allRows,
      stichtagTime,
      pspSet,
    );

    // Snapshot wird immer mit einem numerischen Wert gespeichert, damit
    // "—" nur erscheint, wenn noch nie berechnet wurde. Fehlt eine
    // Bezugsgrösse (Budget = 0/nicht gesetzt), wird 0 % persistiert.
    const usage = budgetRef ? (kostenIstTotal / budgetRef) * 100 : 0;

    await saveCostCenterSnapshot(
      cc.id,
      kostenIstTotal,
      stichtagStr,
      budgetRef,
      usage,
    );
    setLocalBudgetUsageSnapshot((prev) => ({ ...prev, [cc.id]: usage }));
    return kostenIstTotal;
  };

  const handleRefreshAll = async () => {
    if (isRefreshing || filteredCostCenters.length === 0) return;

    setIsRefreshing(true);
    let successCount = 0;
    let errorCount = 0;

    // Per-run cache: fetch each program's Stichtag + full data-dump ONCE and
    // reuse it for every cost center of that program. All cost centers of a
    // program otherwise fetch the exact same rows (same programId,
    // planungsversion=Forecast, no projectId), so this is guaranteed to
    // produce identical results — just far fewer (and cheaper) requests.
    const programCtxCache = new Map<
      string,
      Promise<{ rows: ForecastDataDumpRow[]; stichtagStr: string | null }>
    >();
    const getProgramCtx = (programId: string) => {
      const existing = programCtxCache.get(programId);
      if (existing) return existing;
      const p = (async () => {
        const [stichtagStr, rows] = await Promise.all([
          fetchProgramDeadline(programId),
          fetchAllDataDumpRows({ programId }),
        ]);
        return { rows, stichtagStr };
      })();
      programCtxCache.set(programId, p);
      return p;
    };

    try {
      for (const cc of filteredCostCenters) {
        if (!cc.program_id) {
          errorCount++;
          continue;
        }
        setRefreshingCostCenterIds(new Set([cc.id]));
        try {
          const ctx = await getProgramCtx(cc.program_id);
          await recalculateCostCenterActualCosts(cc, ctx);
          successCount++;
        } catch (err) {
          console.error(`Error refreshing cost center ${cc.id}:`, err);
          errorCount++;
        }
      }

      if (errorCount === 0) {
        toast.success(`Daten für ${successCount} Kostenträger aktualisiert`);
      } else {
        toast.warning(
          `${successCount} Kostenträger aktualisiert, ${errorCount} Fehler`,
        );
      }

      if (onForecastsUpdated) onForecastsUpdated();
    } catch (err) {
      console.error("Error refreshing cost centers:", err);
      toast.error("Fehler beim Aktualisieren der Daten");
    } finally {
      setIsRefreshing(false);
      setRefreshingCostCenterIds(new Set());
    }
  };

  return (
    <TooltipProvider>
      <Card className="glass-effect">
        <CardHeader className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <CardTitle className="flex items-center gap-2 text-blue-600 shrink-0">
            <FolderOpen className="w-5 h-5" />
            Kostenträger
          </CardTitle>

          {/* Status- und Typ-Filter zwischen Titel und Aktions-Buttons */}
          <div className="flex flex-1 flex-wrap items-center gap-3 lg:justify-center">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-gray-700">Status</span>
              <OptionMultiSelect
                options={COST_CENTER_STATUS_OPTIONS}
                selectedValues={statusFilter}
                onChange={onStatusFilterChange}
                noun="Status"
                allLabel="Alle Status"
                selectAllLabel="Alle Status auswählen"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-gray-700">Typ</span>
              <OptionMultiSelect
                options={COST_CENTER_TYPE_OPTIONS}
                selectedValues={typeFilter}
                onChange={onTypeFilterChange}
                noun="Typen"
                allLabel="Alle Typen"
                selectAllLabel="Alle Typen auswählen"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isKpfsAdmin && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1"
                    onClick={handleRefreshAll}
                    disabled={isRefreshing || filteredCostCenters.length === 0}
                  >
                    {isRefreshing ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <RefreshCw className="w-4 h-4" />
                    )}
                    Daten aktualisieren
                  </Button>
                </TooltipTrigger>
                <TooltipContent className="max-w-xs whitespace-pre-line text-center">
                  {
                    "Berechnet den Budgetverbrauch\npro Kostenträger neu.\n\nDie Ist-Kosten bis zum Stichtag\nwerden aus den PSP-Elementen\nüber die Epics zum Kostenträger\naggregiert und als Snapshot\ngespeichert."
                  }
                </TooltipContent>
              </Tooltip>
            )}
            <Link
              href={
                programId && programId !== "all"
                  ? `/konfiguration/budgets?tab=cost-centers&program_id=${encodeURIComponent(programId)}`
                  : "/konfiguration/budgets?tab=cost-centers"
              }
            >
              <Button variant="outline" size="sm" className="gap-1">
                Alle anzeigen
                <ArrowRight className="w-4 h-4" />
              </Button>
            </Link>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Typ</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Projekt</TableHead>
                <TableHead className="text-right">Budget</TableHead>
                <TableHead>Budgetverbrauch</TableHead>
                <TableHead>Zeit</TableHead>
                <TableHead>Owner</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredCostCenters.map((costCenter) => {
                // Budgetverbrauch wird ausschliesslich aus dem persistierten
                // Snapshot-Prozentsatz (budget_usage_snapshot) aus der DB
                // gelesen. Lokales Override gilt nur direkt nach Klick auf
                // "Daten aktualisieren". Ist kein Snapshot vorhanden, wird
                // "—" angezeigt.
                const localUsage = localBudgetUsageSnapshot[costCenter.id];
                const budgetUsageSnapshot =
                  localUsage !== undefined
                    ? localUsage
                    : costCenter.budget_usage_snapshot;
                const hasSnapshot =
                  typeof budgetUsageSnapshot === "number" &&
                  isFinite(budgetUsageSnapshot);
                const budgetUsage = hasSnapshot ? budgetUsageSnapshot : 0;
                const isCcRefreshing = refreshingCostCenterIds.has(
                  costCenter.id,
                );

                return (
                  <TableRow key={costCenter.id}>
                    <TableCell className="font-medium">
                      {costCenter.name}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={
                          TYPE_COLORS[costCenter.type] || TYPE_COLORS.Sonstiges
                        }
                      >
                        {costCenter.type}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={
                          APPROVAL_STATUS_COLORS[costCenter.approval_status] ||
                          "bg-gray-100 text-gray-800 border-gray-200"
                        }
                      >
                        {APPROVAL_STATUS_LABELS[costCenter.approval_status] ||
                          costCenter.approval_status}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {costCenter.project ? (
                        <div>
                          <div className="font-medium">
                            {costCenter.project.name}
                          </div>
                          <div className="text-sm text-gray-500">
                            {costCenter.project.internal_id}
                          </div>
                        </div>
                      ) : (
                        "-"
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {formatCurrency(costCenter.budget)}
                    </TableCell>
                    {isCcRefreshing ? (
                      <TableCell>
                        <Loader2 className="w-4 h-4 animate-spin text-gray-400" />
                      </TableCell>
                    ) : hasSnapshot ? (
                      <BudgetUsageCell
                        budgetUsage={budgetUsage}
                        colorClass={getBudgetColor(budgetUsage)}
                        actualCosts={costCenter.actual_costs_to_deadline}
                      />
                    ) : (
                      <TableCell>
                        <span className="text-sm text-gray-400">—</span>
                      </TableCell>
                    )}
                    {typeof costCenter.time_progress === "number" ? (
                      <TimeProgressCell
                        timeProgress={costCenter.time_progress}
                        startIso={costCenter.time_start}
                        endIso={costCenter.time_end}
                        stichtagIso={costCenter.time_stichtag}
                      />
                    ) : (
                      <TableCell>
                        <span className="text-sm text-gray-400">—</span>
                      </TableCell>
                    )}
                    <TableCell>{costCenter.owner || "-"}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {filteredCostCenters.length === 0 && (
            <div className="text-center py-8 text-gray-500">
              Keine Kostenträger gefunden
            </div>
          )}
        </CardContent>
      </Card>
    </TooltipProvider>
  );
}
