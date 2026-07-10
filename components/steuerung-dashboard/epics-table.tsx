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
import { OptionMultiSelect } from "@/components/steuerung-dashboard/option-multi-select";
import {
  EPIC_STATUS_OPTIONS,
  EPIC_TYPE_OPTIONS,
} from "@/lib/dashboard-filter-options";
import { FolderOpen, ArrowRight, RefreshCw, Loader2 } from "lucide-react";
import Link from "next/link";
import { DashboardEpic } from "@/lib/steuerung-dashboard-types";
import {
  fetchProgramDeadline,
  fetchAllDataDumpRows,
  stichtagToTime,
  aggregateIstAndPlan,
  type ForecastDataDumpRow,
} from "@/lib/forecast-aggregation";
import { toast } from "sonner";
import { usePermissions } from "@/hooks/use-permissions";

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

interface EpicsTableProps {
  epics: DashboardEpic[];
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
  personal_team: "bg-blue-100 text-blue-800 border-blue-200",
  personal_management: "bg-green-100 text-green-800 border-green-200",
  material: "bg-gray-100 text-gray-800 border-gray-200",
};

const TYPE_LABELS: Record<string, string> = {
  personal_team: "Personal (Team)",
  personal_management: "Personal (Führung)",
  material: "Sachmittel",
};

const RELEASE_STATUS_COLORS: Record<string, string> = {
  backlog: "bg-gray-100 text-gray-800 border-gray-200",
  implementing: "bg-yellow-100 text-yellow-800 border-yellow-200",
  done: "bg-green-100 text-green-800 border-green-200",
};

const RELEASE_STATUS_LABELS: Record<string, string> = {
  backlog: "Backlog",
  implementing: "Implementing",
  done: "Done",
};

export function EpicsTable({
  epics,
  programId,
  onForecastsUpdated,
  statusFilter,
  typeFilter,
  onStatusFilterChange,
  onTypeFilterChange,
}: EpicsTableProps) {
  const { appRole } = usePermissions();
  const isKpfsAdmin = appRole === "kpfs_admin";
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshingEpicIds, setRefreshingEpicIds] = useState<Set<string>>(
    new Set()
  );
  // Locally cached Budgetverbrauch-Prozentsatz per epic (mirror des
  // persistierten Snapshot-Werts).
  const [localBudgetUsageSnapshot, setLocalBudgetUsageSnapshot] = useState<
    Record<string, number | null>
  >({});

  // Apply status/type filters, then sort by progress descending.
  const statusSet = new Set(statusFilter);
  const typeSet = new Set(typeFilter);
  const filteredEpics = [...epics]
    .filter((epic) => {
      if (!statusSet.has(epic.release_status)) {
        return false;
      }
      if (!typeSet.has(epic.type)) {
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

  const saveEpicSnapshot = async (
    epicId: string,
    actualCostsToDeadline: number,
    programDeadline: string | null,
    budgetReference: number | null,
    budgetUsage: number | null
  ) => {
    try {
      const resp = await fetch(
        `/api/epics/${epicId}/actual-costs-snapshot`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            actualCostsToDeadline,
            programDeadline,
            budgetReference,
            budgetUsage,
          }),
        }
      );
      if (!resp.ok) {
        console.error(
          `Failed to save epic actual costs snapshot ${epicId}: ${resp.status}`
        );
      }
    } catch (err) {
      console.error(`Error saving epic snapshot ${epicId}:`, err);
    }
  };

  // Recalculate Ist-Kosten bis Stichtag for a single epic.
  // Filtering chain: PSP-Element -> Epic (epic.psp_elements). Only data-dump
  // rows whose psp value is contained in epic.psp_elements are counted.
  // Together with the Ist-Kosten the freshly computed Budgetverbrauch-
  // Prozentsatz is persisted into the same snapshot row.
  //
  // `ctx` (optional): pre-fetched program-wide data (rows + Stichtag) shared
  // across all epics of the same program during a "Alle aktualisieren" run.
  // It is exactly what this function would have fetched itself (same
  // programId, planungsversion=Forecast, no projectId; same program
  // deadline), so results are identical — it only avoids re-fetching /
  // re-computing the identical dump once per epic.
  const recalculateEpicActualCosts = async (
    epic: DashboardEpic,
    ctx?: { rows: ForecastDataDumpRow[]; stichtagStr: string | null }
  ): Promise<number | null> => {
    if (!epic.program_id) {
      console.error("Epic has no program:", epic.id);
      return null;
    }
    const budgetRef = epic.budget > 0 ? epic.budget : null;
    const pspSet = new Set<string>(epic.psp_elements || []);
    if (pspSet.size === 0) {
      // Berechnung wurde durchgeführt (nichts zu summieren) → Snapshot
      // mit 0 % persistieren, damit beim Reload "0 %" statt "—" steht.
      const usage = 0;
      await saveEpicSnapshot(epic.id, 0, null, budgetRef, usage);
      setLocalBudgetUsageSnapshot((prev) => ({ ...prev, [epic.id]: usage }));
      return 0;
    }

    const stichtagStr = ctx ? ctx.stichtagStr : await fetchProgramDeadline(epic.program_id);
    const stichtagTime = stichtagToTime(stichtagStr);

    const allRows = ctx ? ctx.rows : await fetchAllDataDumpRows({ programId: epic.program_id });
    const { kostenIstTotal } = aggregateIstAndPlan(allRows, stichtagTime, pspSet);

    // Snapshot wird immer mit einem numerischen Wert gespeichert, damit
    // "—" nur erscheint, wenn noch nie berechnet wurde. Fehlt eine
    // Bezugsgrösse (Budget = 0/nicht gesetzt), wird 0 % persistiert.
    const usage = budgetRef ? (kostenIstTotal / budgetRef) * 100 : 0;

    await saveEpicSnapshot(epic.id, kostenIstTotal, stichtagStr, budgetRef, usage);
    setLocalBudgetUsageSnapshot((prev) => ({ ...prev, [epic.id]: usage }));
    return kostenIstTotal;
  };

  const handleRefreshAll = async () => {
    if (isRefreshing || filteredEpics.length === 0) return;

    setIsRefreshing(true);
    let successCount = 0;
    let errorCount = 0;

    // Per-run cache: fetch each program's Stichtag + full data-dump ONCE and
    // reuse it for every epic of that program. All epics of a program
    // otherwise fetch the exact same rows (same programId,
    // planungsversion=Forecast, no projectId), so results are identical —
    // this only removes the redundant re-fetching / re-computation.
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
      for (const epic of filteredEpics) {
        if (!epic.program_id) {
          errorCount++;
          continue;
        }
        setRefreshingEpicIds(new Set([epic.id]));
        try {
          const ctx = await getProgramCtx(epic.program_id);
          await recalculateEpicActualCosts(epic, ctx);
          successCount++;
        } catch (err) {
          console.error(`Error refreshing epic ${epic.id}:`, err);
          errorCount++;
        }
      }

      if (errorCount === 0) {
        toast.success(`Daten für ${successCount} Epics aktualisiert`);
      } else {
        toast.warning(
          `${successCount} Epics aktualisiert, ${errorCount} Fehler`
        );
      }

      if (onForecastsUpdated) onForecastsUpdated();
    } catch (err) {
      console.error("Error refreshing epics:", err);
      toast.error("Fehler beim Aktualisieren der Daten");
    } finally {
      setIsRefreshing(false);
      setRefreshingEpicIds(new Set());
    }
  };

  return (
    <TooltipProvider>
      <Card className="glass-effect">
        <CardHeader className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <CardTitle className="flex items-center gap-2 text-blue-600 shrink-0">
            <FolderOpen className="w-5 h-5" />
            Epics
          </CardTitle>

          {/* Status- und Typ-Filter zwischen Titel und Aktions-Buttons */}
          <div className="flex flex-1 flex-wrap items-center gap-3 lg:justify-center">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-gray-700">Status</span>
              <OptionMultiSelect
                options={EPIC_STATUS_OPTIONS}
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
                options={EPIC_TYPE_OPTIONS}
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
                    disabled={isRefreshing || filteredEpics.length === 0}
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
                  {"Berechnet den Budgetverbrauch\npro Epic neu.\n\nDie Ist-Kosten bis zum Stichtag\nwerden aus den PSP-Elementen\nzum Epic aggregiert und als\nSnapshot gespeichert."}
                </TooltipContent>
              </Tooltip>
            )}
            <Link
              href={
                programId && programId !== "all"
                  ? `/konfiguration/budgets?tab=epics&program_id=${encodeURIComponent(programId)}`
                  : "/konfiguration/budgets?tab=epics"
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
                <TableHead>Kostenträger</TableHead>
                <TableHead className="text-right">Budget</TableHead>
                <TableHead>Budgetverbrauch</TableHead>
                <TableHead>Zeit</TableHead>
                <TableHead>Owner</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredEpics.map((epic) => {
                // Budgetverbrauch wird ausschliesslich aus dem persistierten
                // Snapshot-Prozentsatz (budget_usage_snapshot) aus der DB
                // gelesen. Lokales Override gilt nur direkt nach Klick auf
                // "Daten aktualisieren". Ist kein Snapshot vorhanden, wird
                // "—" angezeigt.
                const localUsage = localBudgetUsageSnapshot[epic.id];
                const budgetUsageSnapshot =
                  localUsage !== undefined
                    ? localUsage
                    : epic.budget_usage_snapshot;
                const hasSnapshot =
                  typeof budgetUsageSnapshot === "number" &&
                  isFinite(budgetUsageSnapshot);
                const budgetUsage = hasSnapshot ? budgetUsageSnapshot : 0;
                const isEpicRefreshing = refreshingEpicIds.has(epic.id);

                return (
                  <TableRow key={epic.id}>
                    <TableCell className="font-medium">{epic.name}</TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={TYPE_COLORS[epic.type] || TYPE_COLORS.material}
                      >
                        {TYPE_LABELS[epic.type] || epic.type}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={
                          RELEASE_STATUS_COLORS[epic.release_status] ||
                          "bg-gray-100 text-gray-800 border-gray-200"
                        }
                      >
                        {RELEASE_STATUS_LABELS[epic.release_status] ||
                          epic.release_status}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {epic.project ? (
                        <div>
                          <div className="font-medium">{epic.project.name}</div>
                          <div className="text-sm text-gray-500">
                            {epic.project.internal_id}
                          </div>
                        </div>
                      ) : (
                        "-"
                      )}
                    </TableCell>
                    <TableCell>
                      {epic.cost_center ? epic.cost_center.name : "-"}
                    </TableCell>
                    <TableCell className="text-right">
                      {formatCurrency(epic.budget)}
                    </TableCell>
                    {isEpicRefreshing ? (
                      <TableCell>
                        <Loader2 className="w-4 h-4 animate-spin text-gray-400" />
                      </TableCell>
                    ) : hasSnapshot ? (
                      <BudgetUsageCell
                        budgetUsage={budgetUsage}
                        colorClass={getBudgetColor(budgetUsage)}
                        actualCosts={epic.actual_costs_to_deadline}
                      />
                    ) : (
                      <TableCell>
                        <span className="text-sm text-gray-400">—</span>
                      </TableCell>
                    )}
                    {typeof epic.time_progress === "number" ? (
                      <TimeProgressCell
                        timeProgress={epic.time_progress}
                        startIso={epic.time_start}
                        endIso={epic.time_end}
                        stichtagIso={epic.time_stichtag}
                      />
                    ) : (
                      <TableCell>
                        <span className="text-sm text-gray-400">—</span>
                      </TableCell>
                    )}
                    <TableCell>{epic.owner || "-"}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {filteredEpics.length === 0 && (
            <div className="text-center py-8 text-gray-500">
              Keine Epics gefunden
            </div>
          )}
        </CardContent>
      </Card>
    </TooltipProvider>
  );
}
