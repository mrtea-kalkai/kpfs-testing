"use client";

import React, { useState, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
import { Badge } from "@/components/ui/badge";
import { DashboardProject } from "@/lib/steuerung-dashboard-types";
import {
  fetchProgramDeadline,
  fetchAllDataDumpRows,
  stichtagToTime,
  aggregateIstAndPlan,
  aggregatePlanByKostentyp,
  aggregateIstByKostentyp,
} from "@/lib/forecast-aggregation";
import { toast } from "sonner";
import { usePermissions } from "@/hooks/use-permissions";
import { OptionMultiSelect } from "@/components/steuerung-dashboard/option-multi-select";
import {
  PROJECT_STATUS_OPTIONS,
  PROJECT_PHASE_OPTIONS,
} from "@/lib/dashboard-filter-options";
import { getEffectivePhase, filterProjects } from "@/lib/project-phase";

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

interface ProjekteTableProps {
  /** Full (unfiltered) project list. The table applies the status/phase
   * filter for display; "Daten aktualisieren" still acts on all projects. */
  projects: DashboardProject[];
  onForecastsUpdated?: () => void;
  programId?: string;
  /** Currently selected status values (one per selected status). */
  statusFilter: string[];
  /** Currently selected phase values (one per selected phase). */
  phaseFilter: string[];
  onStatusFilterChange: (values: string[]) => void;
  onPhaseFilterChange: (values: string[]) => void;
}

const PHASE_LABELS: Record<string, string> = {
  initialisierung: "Initialisierung",
  umsetzung: "Umsetzung",
  abschluss: "Abschluss",
};

const STATUS_LABELS: Record<string, string> = {
  planning: "Planung",
  active: "Aktiv",
  on_hold: "Pausiert",
  completed: "Abgeschlossen",
  cancelled: "Abgebrochen",
};

const STATUS_COLORS: Record<string, string> = {
  active: "bg-green-100 text-green-800 border-green-200",
  planning: "bg-blue-100 text-blue-800 border-blue-200",
  on_hold: "bg-yellow-100 text-yellow-800 border-yellow-200",
  completed: "bg-gray-100 text-gray-800 border-gray-200",
  cancelled: "bg-red-100 text-red-800 border-red-200",
};

// The phase column is computed via getEffectivePhase from
// "@/lib/project-phase".

export function ProjekteTable({ projects, onForecastsUpdated, programId, statusFilter, phaseFilter, onStatusFilterChange, onPhaseFilterChange }: ProjekteTableProps) {
  const { appRole } = usePermissions();
  const isKpfsAdmin = appRole === "kpfs_admin";
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshingProjectIds, setRefreshingProjectIds] = useState<Set<string>>(new Set());
  const [localForecasts, setLocalForecasts] = useState<Record<string, number>>({});
  const [localBudgetUsageSnapshot, setLocalBudgetUsageSnapshot] = useState<
    Record<string, number | null>
  >({});

  // Apply the status/phase filter for display, then sort by name. The
  // unfiltered `projects` prop is still used by "Daten aktualisieren".
  const filteredProjects = useMemo(
    () => filterProjects(projects, statusFilter, phaseFilter),
    [projects, statusFilter, phaseFilter]
  );
  const sortedProjects = [...filteredProjects].sort((a, b) =>
    a.name.localeCompare(b.name, "de")
  );

  // Calculate current phases for all projects based on browser's current date.
  // Returns null when the phase should not be displayed (status planning/completed
  // or no phase date ranges defined).
  const projectPhases = useMemo(() => {
    const phases: Record<string, string | null> = {};
    for (const project of projects) {
      phases[project.id] = getEffectivePhase(project);
    }
    return phases;
  }, [projects]);

  // Get color class based on budget usage
  const getBudgetColor = (usage: number) => {
    if (usage < 80) return "bg-green-500";
    if (usage <= 100) return "bg-yellow-500";
    return "bg-red-500";
  };

  // Check if forecast exceeds budget
  const isForecastExceeded = (forecast: number, budget: number) => {
    return forecast > budget;
  };

  // Recalculate forecast for a single project - same logic as /konfiguration/projekte
  const recalculateForecast = async (project: DashboardProject): Promise<number | null> => {
    if (!project.program) {
      console.error("Project has no program:", project.id);
      return null;
    }

    const programId = project.program.id;
    const projectId = project.id;

    try {
      // Re-fetch the program to get the latest deadline (Stichtag)
      const stichtagStr = await fetchProgramDeadline(programId);
      const stichtagTime = stichtagToTime(stichtagStr);

      // Fetch ALL report rows for this program + project (paginated)
      const allRows = await fetchAllDataDumpRows({ programId, projectId });

      // Aggregate Ist (<= Stichtag) and Plan (> Stichtag).
      const { kostenIstTotal, kostenPlanTotal } = aggregateIstAndPlan(
        allRows,
        stichtagTime
      );

      const totalForecast = kostenIstTotal + kostenPlanTotal;

      // Split the "Plan nach Stichtag" portion into its two cost types
      // (Personalplanung / Sachmittel) for the DB-side breakdown. Purely
      // persisted — not read by the frontend.
      const { planCostsPersonal, planCostsSachmittel } =
        aggregatePlanByKostentyp(allRows, stichtagTime);

      // Split the "Ist bis Stichtag" portion into the same two cost types.
      // Persisted alongside the plan breakdown so the dashboard's
      // Personal- vs. Sachkosten chart can sum Ist + Plan per cost type.
      const { istCostsPersonal, istCostsSachmittel } =
        aggregateIstByKostentyp(allRows, stichtagTime);

      // Persist the breakdown into its dedicated table. Best-effort: a
      // failure here must not abort the forecast/snapshot persistence.
      try {
        const breakdownResp = await fetch(
          `/api/projects/${projectId}/plan-costs-breakdown`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              planCostsPersonal,
              planCostsSachmittel,
              programDeadline: stichtagStr ?? null,
            }),
          }
        );
        if (!breakdownResp.ok) {
          console.error(
            `Failed to save plan costs breakdown for project ${projectId}: ${breakdownResp.status}`
          );
        }
      } catch (breakdownErr) {
        console.error(
          `Error saving plan costs breakdown for project ${projectId}:`,
          breakdownErr
        );
      }

      // Persist the Ist breakdown into its dedicated table. Best-effort, same
      // as the plan breakdown above.
      try {
        const istBreakdownResp = await fetch(
          `/api/projects/${projectId}/ist-costs-breakdown`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              istCostsPersonal,
              istCostsSachmittel,
              programDeadline: stichtagStr ?? null,
            }),
          }
        );
        if (!istBreakdownResp.ok) {
          console.error(
            `Failed to save ist costs breakdown for project ${projectId}: ${istBreakdownResp.status}`
          );
        }
      } catch (istBreakdownErr) {
        console.error(
          `Error saving ist costs breakdown for project ${projectId}:`,
          istBreakdownErr
        );
      }

      // Compute the persisted Budgetverbrauch percentage now so we send a
      // consistent triple (Ist, Bezugsgrösse, Prozentsatz) to the server.
      // Reference is the project budget (Projektbudget), matching the
      // dashboard table.
      //
      // Wichtig: Sobald die Berechnung tatsächlich durchgeführt wurde,
      // wird IMMER ein numerischer Wert persistiert (mindestens 0), damit
      // der Snapshot existiert und beim erneuten Öffnen der Seite der
      // berechnete Wert (auch 0 %) angezeigt wird. "—" erscheint nur,
      // solange noch nie berechnet wurde (kein Snapshot in der DB).
      const projectBudget = project.project_budget || 0;
      const budgetUsageSnapshot =
        projectBudget > 0 ? (kostenIstTotal / projectBudget) * 100 : 0;

      // Persist the aggregated Ist-Kosten up to the Stichtag plus the
      // freshly calculated Budgetverbrauch in the dedicated snapshot
      // table. This happens RIGHT after the Ist-Kosten have been summed
      // up to the Stichtag and is consumed by the dashboard's
      // "Budgetverbrauch" column.
      try {
        const snapshotResp = await fetch(
          `/api/projects/${projectId}/actual-costs-snapshot`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              actualCostsToDeadline: kostenIstTotal,
              programDeadline: stichtagStr ?? null,
              budgetReference: projectBudget > 0 ? projectBudget : null,
              budgetUsage: budgetUsageSnapshot,
            }),
          }
        );
        if (!snapshotResp.ok) {
          console.error(
            `Failed to save actual costs snapshot for project ${projectId}: ${snapshotResp.status}`
          );
        }
      } catch (snapErr) {
        console.error(
          `Error saving actual costs snapshot for project ${projectId}:`,
          snapErr
        );
      }

      // Update local Budgetverbrauch so the column reflects the new value
      // immediately, without a full reload.
      setLocalBudgetUsageSnapshot((prev) => ({
        ...prev,
        [projectId]: budgetUsageSnapshot,
      }));

      // Persist the freshly calculated plan costs to the database
      const saveResponse = await fetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cached_plan_costs: totalForecast,
          plan_costs_updated_at: new Date().toISOString(),
        }),
      });

      if (!saveResponse.ok) {
        throw new Error(`Failed to save forecast: ${saveResponse.status}`);
      }

      return totalForecast;
    } catch (error) {
      console.error(`Error calculating forecast for project ${projectId}:`, error);
      throw error;
    }
  };

  // Refresh all forecasts sequentially
  const handleRefreshAllForecasts = async () => {
    if (isRefreshing || projects.length === 0) return;

    setIsRefreshing(true);
    const projectsWithProgram = projects.filter((p) => p.program !== null);
    
    if (projectsWithProgram.length === 0) {
      toast.error("Keine Projekte mit Programm gefunden");
      setIsRefreshing(false);
      return;
    }

    let successCount = 0;
    let errorCount = 0;

    try {
      // Process each project one by one
      for (const project of projectsWithProgram) {
        setRefreshingProjectIds(new Set([project.id]));
        
        try {
          const forecast = await recalculateForecast(project);
          
          if (forecast !== null) {
            // Update local forecast value
            setLocalForecasts((prev) => ({
              ...prev,
              [project.id]: forecast,
            }));
            successCount++;
          }
        } catch (error) {
          console.error(`Error refreshing forecast for project ${project.id}:`, error);
          errorCount++;
        }
      }

      if (errorCount === 0) {
        toast.success(`Alle ${successCount} Forecasts wurden aktualisiert`);
      } else {
        toast.warning(`${successCount} Forecasts aktualisiert, ${errorCount} Fehler`);
      }
      
      // Notify parent to reload data
      if (onForecastsUpdated) {
        onForecastsUpdated();
      }
    } catch (error) {
      console.error("Error refreshing forecasts:", error);
      toast.error("Fehler beim Aktualisieren der Forecasts");
    } finally {
      setIsRefreshing(false);
      setRefreshingProjectIds(new Set());
    }
  };

  const getProjectForecast = (project: DashboardProject): number => {
    // Use local forecast if available, otherwise use the one from the server
    return localForecasts[project.id] ?? project.forecast;
  };

  return (
    <TooltipProvider>
      <Card className="glass-effect">
        <CardHeader className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <CardTitle className="flex items-center gap-2 text-blue-600 shrink-0">
            <FolderOpen className="w-5 h-5" />
            Projekte
          </CardTitle>

          {/* Status- und Phasen-Filter zwischen Titel und Aktions-Buttons */}
          <div className="flex flex-1 flex-wrap items-center gap-3 lg:justify-center">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-gray-700">Status</span>
              <OptionMultiSelect
                options={PROJECT_STATUS_OPTIONS}
                selectedValues={statusFilter}
                onChange={onStatusFilterChange}
                noun="Status"
                allLabel="Alle Status"
                selectAllLabel="Alle Status auswählen"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-gray-700">Phase</span>
              <OptionMultiSelect
                options={PROJECT_PHASE_OPTIONS}
                selectedValues={phaseFilter}
                onChange={onPhaseFilterChange}
                noun="Phasen"
                allLabel="Alle Phasen"
                selectAllLabel="Alle Phasen auswählen"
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
                    onClick={handleRefreshAllForecasts}
                    disabled={isRefreshing || projects.length === 0}
                  >
                    {isRefreshing ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <RefreshCw className="w-4 h-4" />
                    )}
                    Daten aktualisieren
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="max-w-xs text-xs leading-snug">
                  <div className="space-y-1">
                    <div>
                      <span className="font-semibold">Berechnung:</span>
                      <br />
                      Ist-Kosten bis Stichtag
                      <br />
                      + Plan-Kosten nach Stichtag
                    </div>
                    <div className="text-gray-300 italic">
                      Aktualisiert alle Projekt-Forecasts nacheinander
                    </div>
                  </div>
                </TooltipContent>
              </Tooltip>
            )}
            <Link
              href={
                programId && programId !== "all"
                  ? `/konfiguration/projekte?program_id=${encodeURIComponent(programId)}`
                  : "/konfiguration/projekte"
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
                <TableHead>Projekt</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Phase</TableHead>
                <TableHead className="text-right">Budget</TableHead>
                <TableHead className="text-right">Freig. Budget</TableHead>
                <TableHead className="text-right">Forecast</TableHead>
                <TableHead>Budgetverbrauch</TableHead>
                <TableHead>Zeit</TableHead>
                <TableHead>Projektleiter</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedProjects.map((project) => {
                const forecast = getProjectForecast(project);
                // Budgetverbrauch wird ausschliesslich aus dem persistierten
                // Snapshot-Prozentsatz (project.budget_usage_snapshot) aus
                // der DB gelesen. Lokales Override gilt nur direkt nach
                // Klick auf "Daten aktualisieren". Ist kein Snapshot in
                // der DB vorhanden, wird "—" angezeigt.
                const localUsage = localBudgetUsageSnapshot[project.id];
                const budgetUsageSnapshot =
                  localUsage !== undefined
                    ? localUsage
                    : project.budget_usage_snapshot;
                const hasSnapshot =
                  typeof budgetUsageSnapshot === "number" &&
                  isFinite(budgetUsageSnapshot);
                const budgetUsage = hasSnapshot ? budgetUsageSnapshot : 0;
                const forecastExceeded = isForecastExceeded(
                  forecast,
                  project.approved_budget
                );
                const isProjectRefreshing = refreshingProjectIds.has(project.id);

                return (
                  <TableRow key={project.id}>
                    <TableCell>
                      <div>
                        <div className="font-medium">{project.name}</div>
                        <div className="text-sm text-gray-500">
                          {project.internal_id}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={`${STATUS_COLORS[project.status] ?? "bg-gray-100 text-gray-800 border-gray-200"} border`}
                      >
                        {STATUS_LABELS[project.status] ?? project.status}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {projectPhases[project.id]
                        ? PHASE_LABELS[projectPhases[project.id] as string] ??
                          projectPhases[project.id]
                        : "-"}
                    </TableCell>
                    <TableCell className="text-right">
                      {formatCurrency(project.project_budget)}
                    </TableCell>
                    <TableCell className="text-right">
                      {formatCurrency(project.approved_budget)}
                    </TableCell>
                    <TableCell
                      className={`text-right ${forecastExceeded ? "text-red-600 font-medium" : ""}`}
                    >
                      {isProjectRefreshing ? (
                        <div className="flex justify-end">
                          <Loader2 className="w-4 h-4 animate-spin text-gray-400" />
                        </div>
                      ) : (
                        formatCurrency(forecast)
                      )}
                    </TableCell>
                    {hasSnapshot ? (
                      <BudgetUsageCell
                        budgetUsage={budgetUsage}
                        colorClass={getBudgetColor(budgetUsage)}
                        actualCosts={project.actual_costs_to_deadline}
                      />
                    ) : (
                      <TableCell>
                        <span className="text-sm text-gray-400">—</span>
                      </TableCell>
                    )}
                    {typeof project.time_progress === "number" ? (
                      <TimeProgressCell
                        timeProgress={project.time_progress}
                        startIso={project.time_start}
                        endIso={project.time_end}
                        stichtagIso={project.time_stichtag}
                      />
                    ) : (
                      <TableCell>
                        <span className="text-sm text-gray-400">—</span>
                      </TableCell>
                    )}
                    <TableCell>{project.project_manager || "-"}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {sortedProjects.length === 0 && (
            <div className="text-center py-8 text-gray-500">
              Keine Projekte gefunden
            </div>
          )}
        </CardContent>
      </Card>
    </TooltipProvider>
  );
}
