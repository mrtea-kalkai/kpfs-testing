"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchAPI } from "@/lib/api";
import { getSharedFilters, setSharedFilters } from "@/lib/session-filters";
import {
  SteuerungDashboardData,
  SteuerungDashboardDataSchema,
} from "@/lib/steuerung-dashboard-types";
import { ProjekteCharts } from "@/components/steuerung-dashboard/projekte-charts";
import { KostentraegerCharts } from "@/components/steuerung-dashboard/kostentraeger-charts";
import { EpicsCharts } from "@/components/steuerung-dashboard/epics-charts";
import { ProjekteTable } from "@/components/steuerung-dashboard/projekte-table";
import { KostentraegerTable } from "@/components/steuerung-dashboard/kostentraeger-table";
import { EpicsTable } from "@/components/steuerung-dashboard/epics-table";
import { usePermissions } from "@/hooks/use-permissions";
import { filterProjects } from "@/lib/project-phase";
import { ProjectMultiSelect } from "@/components/steuerung-dashboard/project-multi-select";
import {
  PROJECT_STATUS_OPTIONS,
  PROJECT_PHASE_OPTIONS,
  COST_CENTER_STATUS_OPTIONS,
  COST_CENTER_TYPE_OPTIONS,
  EPIC_STATUS_OPTIONS,
  EPIC_TYPE_OPTIONS,
  allValues,
} from "@/lib/dashboard-filter-options";

export default function SteuerungDashboardPage() {
  const { isProgramLocked, assignedProgramId } = usePermissions();
  const [data, setData] = useState<SteuerungDashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedProgramId, setSelectedProgramId] = useState<string>(() => {
    if (typeof window === "undefined") return "all";
    const shared = getSharedFilters();
    return shared.program ?? "all";
  });
  const [activeTab, setActiveTab] = useState("projekte");
  // Status- und Phasen-Filter für den Projekte-Tab. Werden sowohl für die
  // Tabelle als auch für die Grafiken oben verwendet, damit die Grafiken
  // genau die angezeigten Projekte abbilden. Mehrfachauswahl: Standardmässig
  // sind alle Werte ausgewählt.
  const [projectStatusFilter, setProjectStatusFilter] = useState<string[]>(() =>
    allValues(PROJECT_STATUS_OPTIONS)
  );
  const [projectPhaseFilter, setProjectPhaseFilter] = useState<string[]>(() =>
    allValues(PROJECT_PHASE_OPTIONS)
  );
  // Status- und Typ-Filter für den Kostenträger-Tab.
  const [ccStatusFilter, setCcStatusFilter] = useState<string[]>(() =>
    allValues(COST_CENTER_STATUS_OPTIONS)
  );
  const [ccTypeFilter, setCcTypeFilter] = useState<string[]>(() =>
    allValues(COST_CENTER_TYPE_OPTIONS)
  );
  // Status- und Typ-Filter für den Epics-Tab.
  const [epicStatusFilter, setEpicStatusFilter] = useState<string[]>(() =>
    allValues(EPIC_STATUS_OPTIONS)
  );
  const [epicTypeFilter, setEpicTypeFilter] = useState<string[]>(() =>
    allValues(EPIC_TYPE_OPTIONS)
  );
  // Globaler Projektfilter (Mehrfachauswahl) neben dem Programmfilter.
  // Standardmässig sind alle Projekte des gewählten Programms ausgewählt;
  // bei einem Programmwechsel (Neuladen der Daten) wird die Auswahl wieder
  // auf "alle" zurückgesetzt.
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
  // Tracks the exact set of project IDs the multi-select was last initialized
  // against. Used to tell a program change (different project set -> reset the
  // selection to "all") apart from a plain refresh via "Daten aktualisieren"
  // (same project set -> keep the user's selection, even if they cleared it).
  const initializedProjectSetRef = useRef<string | null>(null);

  // Lock the program filter to the assigned program for programmleiter.
  useEffect(() => {
    if (isProgramLocked && assignedProgramId && selectedProgramId !== assignedProgramId) {
      setSelectedProgramId(assignedProgramId);
    }
  }, [isProgramLocked, assignedProgramId, selectedProgramId]);

  // Keep the global shared program filter in sync with the dashboard selection.
  // We only push concrete program IDs to the shared filter — "all" means
  // "no filter" on the dashboard and should not overwrite the selection on
  // other pages that don't support an "all programs" view.
  useEffect(() => {
    if (selectedProgramId === "all") return;
    const shared = getSharedFilters();
    if (shared.program === selectedProgramId) return;
    setSharedFilters({ program: selectedProgramId, project: "all" });
  }, [selectedProgramId]);

  // React to program changes coming from other pages (e.g. opening a program
  // detail page) by picking them up when the dashboard mounts / regains focus.
  useEffect(() => {
    const syncFromShared = () => {
      const shared = getSharedFilters();
      if (shared.program && shared.program !== selectedProgramId) {
        setSelectedProgramId(shared.program);
      }
    };
    window.addEventListener("focus", syncFromShared);
    return () => window.removeEventListener("focus", syncFromShared);
  }, [selectedProgramId]);

  useEffect(() => {
    loadDashboardData();
  }, [selectedProgramId]);

  // Whenever a fresh dashboard payload arrives, keep the global project
  // multi-select stable. We only (re)default the selection to ALL projects
  // when the underlying set of projects actually changes (initial load or a
  // program change). On a plain refresh via "Daten aktualisieren" the project
  // set is identical, so we leave the user's current selection untouched —
  // including an intentionally emptied ("Keine Auswahl") selection.
  useEffect(() => {
    if (!data) return;
    const payloadIds = data.projects.map((p) => p.id);
    // Order-independent signature of the available project set.
    const signature = [...payloadIds].sort().join("|");

    if (initializedProjectSetRef.current === signature) {
      // Same project set (refresh) -> preserve the current selection.
      return;
    }

    initializedProjectSetRef.current = signature;
    setSelectedProjectIds(payloadIds);
  }, [data]);

  const loadDashboardData = async () => {
    setIsLoading(true);
    try {
      const url =
        selectedProgramId === "all"
          ? "/api/steuerung/dashboard"
          : `/api/steuerung/dashboard?program_id=${selectedProgramId}`;

      const dashboardData = await fetchAPI<SteuerungDashboardData>(
        url,
        SteuerungDashboardDataSchema
      );
      setData(dashboardData);
    } catch (error) {
      console.error("Fehler beim Laden der Dashboard-Daten:", error);
    }
    setIsLoading(false);
  };

  const handleProgramChange = (value: string) => {
    if (isProgramLocked) return;
    setSelectedProgramId(value);
  };

  // Projects shown in the Projekte-Tab table after applying the status/phase
  // filters. The same array feeds the charts so they reflect exactly the
  // displayed rows.
  const selectedProjectIdSet = useMemo(
    () => new Set(selectedProjectIds),
    [selectedProjectIds]
  );

  // Project options for the global multi-select (all projects of the payload).
  const projectOptions = useMemo(
    () => (data?.projects ?? []).map((p) => ({ id: p.id, name: p.name })),
    [data?.projects]
  );

  // Projects shown in the Projekte-Tab. The Projekte-Tab is NOT affected by
  // the global project filter (that filter only applies to Kostenträger and
  // Epics), so we filter the full project list by status/phase only.
  const filteredProjects = useMemo(
    () =>
      filterProjects(
        data?.projects ?? [],
        projectStatusFilter,
        projectPhaseFilter
      ),
    [data?.projects, projectStatusFilter, projectPhaseFilter]
  );

  // Cost centers after the global project filter. Cost centers without a
  // project (project_id null) are kept only when "all" is effectively
  // selected, i.e. nothing is deselected — to avoid them silently vanishing.
  // The per-tab status/type filtering happens inside the table; the charts
  // receive this same project-filtered list so they stay in sync.
  const allSelected =
    projectOptions.length > 0 &&
    projectOptions.every((p) => selectedProjectIdSet.has(p.id));
  const filteredCostCenters = useMemo(
    () =>
      (data?.costCenters ?? []).filter((cc) => {
        if (cc.project_id) return selectedProjectIdSet.has(cc.project_id);
        // Kostenträger ohne Projektzuordnung: nur anzeigen, wenn alle
        // Projekte ausgewählt sind (kein aktiver Projektfilter).
        return allSelected;
      }),
    [data?.costCenters, selectedProjectIdSet, allSelected]
  );

  // The charts must reflect exactly the rows the table displays — i.e. after
  // BOTH the project filter and the status/type filters. We mirror the
  // table's status/type filtering here for the charts.
  const ccStatusSet = useMemo(() => new Set(ccStatusFilter), [ccStatusFilter]);
  const ccTypeSet = useMemo(() => new Set(ccTypeFilter), [ccTypeFilter]);
  const displayedCostCenters = useMemo(
    () =>
      filteredCostCenters.filter((cc) => {
        if (!ccStatusSet.has(cc.approval_status)) {
          return false;
        }
        if (!ccTypeSet.has(cc.type)) {
          return false;
        }
        return true;
      }),
    [filteredCostCenters, ccStatusSet, ccTypeSet]
  );

  // Epics after the global project filter. Epics without a project
  // (project_id null) are kept only when "all" is effectively selected
  // (nothing deselected) — to avoid them silently vanishing. The per-tab
  // status/type filtering happens inside the table; the charts receive the
  // fully filtered list (displayedEpics) so they stay in sync.
  const filteredEpics = useMemo(
    () =>
      (data?.epics ?? []).filter((epic) => {
        if (epic.project_id) return selectedProjectIdSet.has(epic.project_id);
        // Epics ohne Projektzuordnung: nur anzeigen, wenn alle Projekte
        // ausgewählt sind (kein aktiver Projektfilter).
        return allSelected;
      }),
    [data?.epics, selectedProjectIdSet, allSelected]
  );

  // The epic charts must reflect exactly the rows the table displays — i.e.
  // after BOTH the project filter and the status/type filters.
  const epicStatusSet = useMemo(
    () => new Set(epicStatusFilter),
    [epicStatusFilter]
  );
  const epicTypeSet = useMemo(() => new Set(epicTypeFilter), [epicTypeFilter]);
  const displayedEpics = useMemo(
    () =>
      filteredEpics.filter((epic) => {
        if (!epicStatusSet.has(epic.release_status)) {
          return false;
        }
        if (!epicTypeSet.has(epic.type)) {
          return false;
        }
        return true;
      }),
    [filteredEpics, epicStatusSet, epicTypeSet]
  );

  if (isLoading && !data) {
    return <DashboardSkeleton />;
  }

  if (!data) {
    return (
      <div className="min-h-screen gradient-bg p-6">
        <div className="max-w-7xl mx-auto">
          <div className="text-center py-12">
            <p className="text-gray-500">
              Fehler beim Laden der Dashboard-Daten. Bitte versuchen Sie es erneut.
            </p>
            <Button onClick={loadDashboardData} className="mt-4">
              Erneut laden
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen gradient-bg p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
          <div>
            <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-2">
              Dashboard
            </h1>
          </div>
        </div>

        {/* Dashboard Content Card */}
        <Card className="glass-effect">
          <CardContent className="pt-6">
            {/* Program + Project Filter */}
            <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Programm
                </label>
                <Select value={selectedProgramId} onValueChange={handleProgramChange} disabled={isProgramLocked}>
                  <SelectTrigger className="w-full md:w-80">
                    <SelectValue placeholder="Alle Programme" />
                  </SelectTrigger>
                  <SelectContent>
                    {!isProgramLocked && <SelectItem value="all">Alle Programme</SelectItem>}
                    {data.programs.map((program) => (
                      <SelectItem key={program.id} value={program.id}>
                        {program.name} ({program.shortcut})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {/* Projektfilter nur in den Tabs Kostenträger und Epics anzeigen.
                  Im Projekte-Tab ist er ausgeblendet und ohne Wirkung. */}
              {(activeTab === "kostentraeger" || activeTab === "epics") && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Projekt{" "}
                    <span className="text-xs text-gray-500">
                      ({selectedProjectIds.filter((id) => projectOptions.some((p) => p.id === id)).length}/{projectOptions.length})
                    </span>
                  </label>
                  <ProjectMultiSelect
                    projects={projectOptions}
                    selectedIds={selectedProjectIds}
                    onChange={setSelectedProjectIds}
                    className="w-full md:w-80"
                  />
                </div>
              )}
            </div>

            {/* Tabs */}
            <Tabs value={activeTab} onValueChange={setActiveTab}>
              <TabsList className="grid w-full grid-cols-3 mb-6">
                <TabsTrigger value="projekte" className="text-base">
                  Projekte
                </TabsTrigger>
                <TabsTrigger value="kostentraeger" className="text-base">
                  Kostenträger
                </TabsTrigger>
                <TabsTrigger value="epics" className="text-base">
                  Epics
                </TabsTrigger>
              </TabsList>

              {/* Projekte Tab */}
              <TabsContent value="projekte" className="space-y-6">
                <ProjekteCharts
                  projects={filteredProjects}
                  programTotalBudget={data.budgetOverview.totalBudget}
                  programReleasedBudget={data.budgetOverview.releasedBudget}
                />
                <ProjekteTable
                  projects={data.projects}
                  onForecastsUpdated={loadDashboardData}
                  programId={selectedProgramId}
                  statusFilter={projectStatusFilter}
                  phaseFilter={projectPhaseFilter}
                  onStatusFilterChange={setProjectStatusFilter}
                  onPhaseFilterChange={setProjectPhaseFilter}
                />
              </TabsContent>

              {/* Kostenträger Tab */}
              <TabsContent value="kostentraeger" className="space-y-6">
                <KostentraegerCharts costCenters={displayedCostCenters} />
                <KostentraegerTable
                  costCenters={filteredCostCenters}
                  programId={selectedProgramId}
                  onForecastsUpdated={loadDashboardData}
                  statusFilter={ccStatusFilter}
                  typeFilter={ccTypeFilter}
                  onStatusFilterChange={setCcStatusFilter}
                  onTypeFilterChange={setCcTypeFilter}
                />
              </TabsContent>

              {/* Epics Tab */}
              <TabsContent value="epics" className="space-y-6">
                <EpicsCharts epics={displayedEpics} />
                <EpicsTable
                  epics={filteredEpics}
                  programId={selectedProgramId}
                  onForecastsUpdated={loadDashboardData}
                  statusFilter={epicStatusFilter}
                  typeFilter={epicTypeFilter}
                  onStatusFilterChange={setEpicStatusFilter}
                  onTypeFilterChange={setEpicTypeFilter}
                />
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="min-h-screen gradient-bg p-6">
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
          <div>
            <Skeleton className="h-10 w-48 mb-2" />
            <Skeleton className="h-6 w-72" />
          </div>
          <div className="flex gap-3">
            <Skeleton className="h-10 w-40" />
            <Skeleton className="h-10 w-36" />
          </div>
        </div>
        <Card className="glass-effect">
          <CardContent className="pt-6">
            <Skeleton className="h-10 w-80 mb-6" />
            <Skeleton className="h-12 w-full mb-6" />
            <div className="grid grid-cols-4 gap-6 mb-6">
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-48" />
              ))}
            </div>
            <Skeleton className="h-64" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
