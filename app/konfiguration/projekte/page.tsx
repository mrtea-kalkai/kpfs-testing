"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Plus,
  Search,
  FileText,
  Calendar,
  User as UserIcon,
  Edit,
  MoreVertical,
  Power,
  PowerOff,
  RefreshCw,
  Loader2,
} from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DataDumpRow,
  PaginatedDataDumpResponse,
} from "@/lib/data-dump-types";
import { Skeleton } from "@/components/ui/skeleton";
import { format } from "date-fns";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import ProjectForm from "@/components/projects/project-form";
import {
  ProjectDTO,
  ProgramDTO,
  UserDTO,
  MitarbeiterDTO,
  ProjectDTOSchema,
  ProjectDTOArraySchema,
  ProgramDTOArraySchema,
  UserDTOSchema,
  MitarbeiterDTOArraySchema,
} from "@/lib/types";
import { toast } from "sonner";
import { fetchAPI } from "@/lib/api";
import { getSharedFilters, setSharedFilters } from "@/lib/session-filters";
import { useOptionalUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { usePermissions } from "@/hooks/use-permissions";

// Labels for the dynamically computed project phase. Mirrors the logic
// used on the Steuerung-Dashboard (/steuerung/dashboard).
const PHASE_LABELS: Record<string, string> = {
  initialisierung: "Initialisierung",
  umsetzung: "Umsetzung",
  abschluss: "Abschluss",
};

// Statuses for which a phase should be displayed at all – same set as
// on the dashboard.
const STATUSES_WITH_PHASE = new Set<string>([
  "active",
  "on_hold",
  "cancelled",
]);

// True if at least one phase has BOTH start and end date defined.
function hasAnyPhaseDates(project: ProjectDTO): boolean {
  const isComplete = (s?: string | null, e?: string | null) =>
    Boolean(s && e);
  return (
    isComplete(project.initialization_start_date, project.initialization_end_date) ||
    isComplete(project.execution_start_date, project.execution_end_date) ||
    isComplete(project.closure_start_date, project.closure_end_date)
  );
}

// Determine the current phase based on today's date – mirrors the
// dashboard logic (priority: abschluss > umsetzung > initialisierung,
// with fallback by which start dates exist).
function getCurrentPhase(project: ProjectDTO): string {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const inRange = (
    start?: string | null,
    end?: string | null,
  ): boolean => {
    if (!start) return false;
    const startDate = new Date(start);
    startDate.setHours(0, 0, 0, 0);
    if (!end) return today >= startDate;
    const endDate = new Date(end);
    endDate.setHours(0, 0, 0, 0);
    return today >= startDate && today <= endDate;
  };

  if (inRange(project.closure_start_date, project.closure_end_date)) {
    return "abschluss";
  }
  if (inRange(project.execution_start_date, project.execution_end_date)) {
    return "umsetzung";
  }
  if (inRange(project.initialization_start_date, project.initialization_end_date)) {
    return "initialisierung";
  }

  if (project.closure_start_date) {
    const d = new Date(project.closure_start_date);
    d.setHours(0, 0, 0, 0);
    if (today >= d) return "abschluss";
  }
  if (project.execution_start_date) {
    const d = new Date(project.execution_start_date);
    d.setHours(0, 0, 0, 0);
    if (today >= d) return "umsetzung";
  }
  return "initialisierung";
}

/**
 * Compute "Zeit"-progress identically to the Dashboard:
 *   progress = (days from project start to Stichtag) / (total project days) * 100
 * Stichtag = program.deadline, fallback today. Returns null when start or
 * end date are missing or invalid.
 */
function computeTimeProgress(
  startIso?: string | null,
  endIso?: string | null,
  stichtagIso?: string | null,
): { progress: number; stichtag: string } | null {
  if (!startIso || !endIso) return null;
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  const totalMs = end.getTime() - start.getTime();
  if (totalMs <= 0) return null;

  let stichtagDate: Date;
  if (stichtagIso) {
    const parsed = new Date(stichtagIso);
    stichtagDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  } else {
    stichtagDate = new Date();
  }
  const elapsedMs = stichtagDate.getTime() - start.getTime();
  const progress = Math.max(0, Math.min(100, (elapsedMs / totalMs) * 100));
  return { progress, stichtag: stichtagDate.toISOString() };
}

export default function Projekte() {
  const { setHasUnsavedChanges } = useOptionalUnsavedChanges();
  const { isProgramLocked, assignedProgramId, isLoading: permissionsLoading, canWrite, appRole } =
    usePermissions();
  const canWriteProjekte = canWrite("konfiguration.programm.projekte");
  const isKpfsAdmin = appRole === "kpfs_admin";
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [programs, setPrograms] = useState<ProgramDTO[]>([]);
  const [mitarbeiter, setMitarbeiter] = useState<MitarbeiterDTO[]>([]);
  const [planCosts, setPlanCosts] = useState<Record<string, number>>({});
  // Persisted Ist-Kosten (actual costs up to Stichtag) per project, used to
  // render the Budget bar and its tooltip — mirrors the Steuerung dashboard.
  const [actualCosts, setActualCosts] = useState<Record<string, number>>({});
  const [loadingPlanProjectIds, setLoadingPlanProjectIds] = useState<Record<string, boolean>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectDTO | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  // The selected program filter.
  //
  // IMPORTANT precedence (must be evaluated in this order!):
  //   1. If the current user is a programmleiter with an assigned program,
  //      the filter is FORCED to that program. URL parameters, the user's
  //      default program, the shared session filter, and any manual dropdown
  //      change are ignored.
  //   2. Otherwise: ?program_id=... URL parameter wins for this visit.
  //   3. Otherwise: the globally shared program filter (set by other pages
  //      such as program detail / dashboard / planning views) so the user
  //      stays on the same program when navigating between pages.
  //   4. Otherwise: the user's default_program_id.
  //   5. Otherwise: "all".
  //
  // We start with the empty string as a sentinel meaning "not yet decided"
  // so that we don't render with a wrong program before permissions and the
  // current user have loaded. The single effect below resolves it.
  const [selectedProgram, setSelectedProgram] = useState<string>("");
  const [showInactive, setShowInactive] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserDTO | null>(null);
  const [formHasChanges, setFormHasChanges] = useState(false);
  const formRef = useRef<HTMLDivElement>(null);

  // Track unsaved changes only when form has actual changes
  useEffect(() => {
    setHasUnsavedChanges(showForm && formHasChanges);
  }, [showForm, formHasChanges, setHasUnsavedChanges]);

  // Reset formHasChanges when form is closed or opened
  useEffect(() => {
    if (!showForm) {
      setFormHasChanges(false);
    }
  }, [showForm]);

  const refreshData = useCallback(async () => {
    setIsLoading(true);
    try {
      // Projects + programs are the only data this page strictly needs.
      // Fetch them in parallel with Zod validation.
      const [projectsData, programsData] = await Promise.all([
        fetchAPI("/api/projects", ProjectDTOArraySchema),
        fetchAPI("/api/programs", ProgramDTOArraySchema),
      ]);

      setProjects(projectsData);
      setPrograms(programsData);

      // Mitarbeiter is only used to render the project-manager name. It is
      // an optional / nice-to-have for this page. Roles like programmleiter
      // are not allowed to read /api/mitarbeiter (403). We therefore fetch
      // it separately and SILENTLY ignore failures — otherwise a missing
      // permission on this side resource would surface as a misleading
      // "Forbidden" error on the projects page itself.
      try {
        const mitarbeiterData = await fetchAPI(
          "/api/mitarbeiter",
          MitarbeiterDTOArraySchema,
        );
        setMitarbeiter(mitarbeiterData);
      } catch {
        setMitarbeiter([]);
      }

      // Hydrate plan costs from persisted values
      const persistedPlanCosts: Record<string, number> = {};
      projectsData.forEach((p) => {
        if (p.id && typeof p.cached_plan_costs === "number") {
          persistedPlanCosts[p.id] = p.cached_plan_costs;
        }
      });
      setPlanCosts(persistedPlanCosts);

      // Hydrate Ist-Kosten (actual costs) from the persisted snapshots so the
      // Budget bar shows the most recently calculated values across reloads.
      try {
        const snapResp = await fetch("/api/projects/actual-costs-snapshots");
        if (snapResp.ok) {
          const snapData: {
            success?: boolean;
            snapshots?: Array<{
              projectId: string;
              actualCostsToDeadline: number;
            }>;
          } = await snapResp.json();
          if (snapData.success && Array.isArray(snapData.snapshots)) {
            const persistedActuals: Record<string, number> = {};
            snapData.snapshots.forEach((s) => {
              if (typeof s.actualCostsToDeadline === "number") {
                persistedActuals[s.projectId] = s.actualCostsToDeadline;
              }
            });
            setActualCosts(persistedActuals);
          }
        }
      } catch {
        // Non-critical: the Budget bar simply shows "noch nicht berechnet".
      }
    } catch (error) {
      console.error("Error fetching data:", error);
      toast.error(
        error instanceof Error
          ? error.message
          : "Fehler beim Laden der Daten"
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  const recalculatePlanCosts = useCallback(
    async (project: ProjectDTO) => {
      if (!project.id) return;
      const program = programs.find((p) => p.id === project.program_id);
      if (!program || !program.id) {
        toast.error("Programm zum Projekt nicht gefunden");
        return;
      }

      const projectId = project.id;
      setLoadingPlanProjectIds((prev) => ({ ...prev, [projectId]: true }));

      try {
        // Refresh budget (and other project fields) from the backend first
        const refreshedProject = await fetchAPI(
          `/api/projects/${projectId}`,
          ProjectDTOSchema
        );
        setProjects((prev) =>
          prev.map((p) => (p.id === projectId ? refreshedProject : p))
        );

        // Re-fetch the program to get the latest deadline (Stichtag)
        const refreshedPrograms = await fetchAPI("/api/programs", ProgramDTOArraySchema);
        setPrograms(refreshedPrograms);
        const currentProgram = refreshedPrograms.find((p) => p.id === program.id);
        
        // Fetch ALL report rows for this program + project (paginated)
        const pageSize = 100;
        let page = 1;
        let totalPages = 1;
        const allRows: DataDumpRow[] = [];

        do {
          const params = new URLSearchParams({
            programId: program.id!,
            projectId: projectId,
            planungsversion: "Forecast",
            page: page.toString(),
            pageSize: pageSize.toString(),
          });
          const response = await fetch(
            `/api/reports/data-dump?${params.toString()}`
          );
          if (!response.ok) {
            throw new Error(
              `Berichts-API lieferte Status ${response.status}`
            );
          }
          const data: PaginatedDataDumpResponse = await response.json();
          if (!data.success) {
            throw new Error(data.error || "Unbekannter Fehler beim Laden");
          }
          allRows.push(...data.data);
          totalPages = data.meta.totalPages;
          page += 1;
        } while (page <= totalPages);

        // Stichtag = program.deadline (inclusive for Ist, exclusive for Plan)
        // Use the refreshed program data to get the current deadline
        const stichtagStr = currentProgram?.deadline || program.deadline;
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

        const totalPlan = kostenIstTotal + kostenPlanTotal;

        // Persist the aggregated Ist-Kosten up to the Stichtag plus the
        // freshly calculated Budgetverbrauch percentage into the dedicated
        // snapshot table. This mirrors the Steuerung dashboard and lets the
        // Budget bar survive reloads. Best-effort: a failure here must not
        // abort the forecast persistence below.
        const projectBudget = refreshedProject.budget || 0;
        const budgetUsageSnapshot =
          projectBudget > 0 ? (kostenIstTotal / projectBudget) * 100 : 0;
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

        // Update local Ist-Kosten so the Budget bar reflects the new value
        // immediately, without a full reload.
        setActualCosts((prev) => ({ ...prev, [projectId]: kostenIstTotal }));

        // Persist the freshly calculated plan costs to the database
        const savedProject = await fetchAPI(
          `/api/projects/${projectId}`,
          ProjectDTOSchema,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              cached_plan_costs: totalPlan,
              plan_costs_updated_at: new Date().toISOString(),
            }),
          }
        );
        setProjects((prev) =>
          prev.map((p) => (p.id === projectId ? savedProject : p))
        );

        setPlanCosts((prev) => ({ ...prev, [projectId]: totalPlan }));
        toast.success(
          `Forecast für "${savedProject.name}" aktualisiert`
        );
      } catch (error) {
        console.error("Error recalculating plan costs:", error);
        toast.error(
          error instanceof Error
            ? error.message
            : "Fehler beim Aktualisieren des Forecasts"
        );
      } finally {
        setLoadingPlanProjectIds((prev) => {
          const next = { ...prev };
          delete next[projectId];
          return next;
        });
      }
    },
    [programs]
  );

  useEffect(() => {
    const fetchUser = async () => {
      try {
        const user = await fetchAPI("/api/user/me", UserDTOSchema);
        setCurrentUser(user);
      } catch (error) {
        console.error("Error fetching user:", error);
      }
    };

    fetchUser();
  }, []);

  // Resolve the selected program once permissions + current user have loaded.
  // Programmleiter check ALWAYS runs first and short-circuits everything else.
  const initialProgramAppliedRef = useRef(false);

  useEffect(() => {
    if (initialProgramAppliedRef.current) return;
    // Wait until permissions are known. Without this we could briefly apply
    // a URL-param / default-program before realising the user is locked.
    if (permissionsLoading) return;

    // 1) Programmleiter is locked to his assigned program. Period.
    if (isProgramLocked && assignedProgramId) {
      setSelectedProgram(assignedProgramId);
      initialProgramAppliedRef.current = true;
      return;
    }

    // 2) URL parameter `program_id` (only for non-locked users).
    if (typeof window !== "undefined") {
      const urlProgramId = new URLSearchParams(window.location.search).get(
        "program_id",
      );
      if (urlProgramId) {
        setSelectedProgram(urlProgramId);
        initialProgramAppliedRef.current = true;
        return;
      }
    }

    // 3) Globally shared program filter (synced across pages).
    const shared = getSharedFilters();
    if (shared.program) {
      setSelectedProgram(shared.program);
      initialProgramAppliedRef.current = true;
      return;
    }

    // 4) The user's personal default program (once /api/user/me has answered).
    if (currentUser) {
      setSelectedProgram(currentUser.default_program_id ?? "all");
      initialProgramAppliedRef.current = true;
    }
  }, [permissionsLoading, isProgramLocked, assignedProgramId, currentUser]);

  // Safety net: even AFTER the initial decision, a programmleiter must never
  // end up on a foreign program (e.g. someone tampers with the dropdown,
  // navigates back, or assignedProgramId arrives late).
  useEffect(() => {
    if (isProgramLocked && assignedProgramId && selectedProgram !== assignedProgramId) {
      setSelectedProgram(assignedProgramId);
    }
  }, [isProgramLocked, assignedProgramId, selectedProgram]);

  // Keep the globally shared program filter in sync with the dropdown.
  // "all" / "" mean "no program filter" on this page and should not overwrite
  // the selection on other pages that don't support an "all programs" view.
  useEffect(() => {
    if (!selectedProgram || selectedProgram === "all") return;
    const shared = getSharedFilters();
    if (shared.program === selectedProgram) return;
    setSharedFilters({ program: selectedProgram, project: "all" });
  }, [selectedProgram]);

  // React to program changes that happen elsewhere (e.g. opening a program
  // detail page in another tab) when the user returns to this page.
  useEffect(() => {
    const syncFromShared = () => {
      if (isProgramLocked) return;
      const shared = getSharedFilters();
      if (shared.program && shared.program !== selectedProgram) {
        setSelectedProgram(shared.program);
      }
    };
    window.addEventListener("focus", syncFromShared);
    return () => window.removeEventListener("focus", syncFromShared);
  }, [selectedProgram, isProgramLocked]);

  useEffect(() => {
    if (showForm && formRef.current) {
      const timer = setTimeout(() => {
        formRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 200);

      return () => clearTimeout(timer);
    }
  }, [showForm]);

  useEffect(() => {
    if (showForm && editingProject && formRef.current) {
      const timer = setTimeout(() => {
        formRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 200);

      return () => clearTimeout(timer);
    }
  }, [editingProject, showForm]);

  // Helper function to get project manager name
  const getProjectManagerName = (projectManagerId: string | null | undefined): string => {
    if (!projectManagerId) return "";
    const manager = mitarbeiter.find(m => m.id === projectManagerId);
    if (!manager) return projectManagerId; // Fallback to ID if not found
    return `${manager.first_name} ${manager.last_name}`;
  };

  const isGenericProjectManager = (projectManagerId: string | null | undefined): boolean => {
    if (!projectManagerId) return true;
    const manager = mitarbeiter.find(m => m.id === projectManagerId);
    if (!manager) return false;
    // Convention: generic roles use a personal number starting with '#'
    return !!manager.personal_number && manager.personal_number.trim().startsWith("#");
  };

  const handleSubmit = async (projectData: ProjectDTO) => {
    try {
      if (editingProject) {
        await fetchAPI(
          `/api/projects/${editingProject.id}`,
          ProjectDTOSchema,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(projectData),
          }
        );
        toast.success("Projekt aktualisiert");
      } else {
        await fetchAPI("/api/projects", ProjectDTOSchema, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(projectData),
        });
        toast.success("Projekt erstellt");
      }

      setShowForm(false);
      setEditingProject(null);
      refreshData();
    } catch (error) {
      console.error("Error saving project:", error);
      throw error; // Re-throw to let form handle it
    }
  };

  const handleEdit = (project: ProjectDTO) => {
    setEditingProject(project);
    setShowForm(true);
  };

  const handleToggleActive = async (project: ProjectDTO) => {
    try {
      await fetchAPI(`/api/projects/${project.id}`, ProjectDTOSchema, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: !project.is_active }),
      });

      toast.success(
        project.is_active ? "Projekt deaktiviert" : "Projekt aktiviert"
      );
      refreshData();
    } catch (error) {
      console.error("Error toggling project:", error);
      toast.error("Fehler beim Aktualisieren des Projektstatus");
    }
  };

  const handleCancel = () => {
    setShowForm(false);
    setEditingProject(null);
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "active":
        return "bg-green-100 text-green-800 border-green-200";
      case "planning":
        return "bg-blue-100 text-blue-800 border-blue-200";
      case "on_hold":
        return "bg-yellow-100 text-yellow-800 border-yellow-200";
      case "completed":
        return "bg-gray-100 text-gray-800 border-gray-200";
      case "cancelled":
        return "bg-red-100 text-red-800 border-red-200";
      default:
        return "bg-gray-100 text-gray-800 border-gray-200";
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case "active":
        return "Aktiv";
      case "planning":
        return "Planung";
      case "on_hold":
        return "Pausiert";
      case "completed":
        return "Abgeschlossen";
      case "cancelled":
        return "Abgebrochen";
      default:
        return status;
    }
  };

  const getProgramName = (programId: string) => {
    const program = programs.find((p) => p.id === programId);
    return program ? program.name : "Unbekanntes Programm";
  };

  // Programmleiter ALWAYS sees only his assigned program — independent of
  // whatever `selectedProgram` currently holds. This is the last line of
  // defence in case state updates are still in flight.
  const effectiveProgramFilter =
    isProgramLocked && assignedProgramId ? assignedProgramId : selectedProgram;

  // While we haven't decided which program to show yet (permissions / user
  // still loading and no fallback applied), don't render any projects to
  // avoid briefly flashing the full list to a programmleiter.
  const programFilterReady = effectiveProgramFilter !== "";

  const filteredProjects = !programFilterReady
    ? []
    : projects
        .filter((project) => (showInactive ? true : project.is_active))
        .filter((project) =>
          effectiveProgramFilter && effectiveProgramFilter !== "all"
            ? project.program_id === effectiveProgramFilter
            : true,
        )
        .filter(
          (project) =>
            project.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            project.internal_id?.toLowerCase().includes(searchTerm.toLowerCase()) ||
            project.description?.toLowerCase().includes(searchTerm.toLowerCase()),
        );

  return (
    
      <div className="min-h-screen gradient-bg p-6">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
            <div>
              <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-2">
                Projekte
              </h1>
            </div>
          </div>

          {showForm && (
            <Card className="glass-effect mb-8 hover-lift" ref={formRef}>
              <CardHeader>
                <h2 className="text-xl font-bold">
                  {editingProject
                    ? "Projekt bearbeiten"
                    : "Neues Projekt erstellen"}
                </h2>
              </CardHeader>
              <CardContent>
                <ProjectForm
                  project={editingProject}
                  programId={!editingProject ? currentUser?.default_program_id ?? undefined : undefined}
                  programs={programs}
                  onSubmit={handleSubmit}
                  onCancel={handleCancel}
                  onFormChange={setFormHasChanges}
                />
              </CardContent>
            </Card>
          )}

          <Card className="glass-effect mb-6">
            <CardContent className="p-6 flex flex-col md:flex-row gap-4 items-center">
              <div className="relative flex-grow w-full">
                <Search className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                <Input
                  placeholder="Projekte durchsuchen (Name, ID...)"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
              <Select
                value={
                  isProgramLocked && assignedProgramId
                    ? assignedProgramId
                    : selectedProgram || "all"
                }
                onValueChange={(value) => {
                  // Programmleiter is locked — ignore any attempt to change.
                  if (isProgramLocked) return;
                  setSelectedProgram(value || "all");
                }}
                disabled={isProgramLocked}
              >
                <SelectTrigger className="w-48">
                  <SelectValue placeholder="Programm Filter" />
                </SelectTrigger>
                <SelectContent>
                  {!isProgramLocked && <SelectItem value="all">Alle Programme</SelectItem>}
                  {programs
                    .filter((program) =>
                      isProgramLocked && assignedProgramId
                        ? program.id === assignedProgramId
                        : true,
                    )
                    .map((program) => (
                      <SelectItem key={program.id!} value={program.id!}>
                        {program.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <div className="flex items-center space-x-2">
                <Switch
                  id="show-inactive"
                  checked={showInactive}
                  onCheckedChange={setShowInactive}
                />
                <Label htmlFor="show-inactive">Inaktive anzeigen</Label>
              </div>
            </CardContent>
          </Card>

          {isLoading ? (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <Card key={i} className="glass-effect">
                  <CardHeader>
                    <div className="flex justify-between items-start">
                      <Skeleton className="h-6 w-48" />
                      <Skeleton className="h-6 w-16 rounded-full" />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <Skeleton className="h-4 w-full mb-4" />
                    <div className="space-y-2">
                      <Skeleton className="h-4 w-32" />
                      <Skeleton className="h-4 w-40" />
                      <Skeleton className="h-4 w-28" />
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : filteredProjects.length > 0 ? (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {filteredProjects.map((project) => {
                const budget = project.budget || 0;
                const hasPlan = project.id ? project.id in planCosts : false;
                const plan = project.id ? planCosts[project.id] || 0 : 0;
                const delta = budget - plan;
                const isLoadingPlan = project.id
                  ? !!loadingPlanProjectIds[project.id]
                  : false;

                let deltaColor = "text-gray-600";
                if (hasPlan) {
                  if (delta < 0) {
                    deltaColor = "text-red-600"; // Over budget
                  } else if (delta > 0) {
                    deltaColor = "text-green-600"; // Under budget
                  }
                }

                return (
                  <Card
                    key={project.id}
                    className={`glass-effect hover-lift transition-all ${
                      !project.is_active ? "opacity-60 bg-gray-50" : ""
                    }`}
                  >
                    <CardHeader className="pb-3">
                      <div className="flex justify-between items-start">
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          <div className="w-10 h-10 bg-gradient-to-r from-green-500 to-green-600 rounded-lg flex items-center justify-center flex-shrink-0">
                            <FileText className="w-5 h-5 text-white" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <h3 className="font-bold text-gray-900 truncate">
                              {project.name}
                            </h3>
                            <p className="text-sm text-gray-500">
                              {project.internal_id}
                            </p>
                            <p className="text-xs text-gray-400">
                              {getProgramName(project.program_id)}
                            </p>
                          </div>
                        </div>
                        {isKpfsAdmin && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="flex-shrink-0 -mr-2 -mt-2"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => handleEdit(project)}>
                                <Edit className="mr-2 h-4 w-4" />
                                <span>Bearbeiten</span>
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => handleToggleActive(project)}
                              >
                                {project.is_active ? (
                                  <>
                                    <PowerOff className="mr-2 h-4 w-4 text-red-500" />
                                    <span>Deaktivieren</span>
                                  </>
                                ) : (
                                  <>
                                    <Power className="mr-2 h-4 w-4 text-green-500" />
                                    <span>Aktivieren</span>
                                  </>
                                )}
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </div>
                    </CardHeader>
                      <CardContent>
                      {(() => {
                        const phaseKey =
                          STATUSES_WITH_PHASE.has(project.status) &&
                          hasAnyPhaseDates(project)
                            ? getCurrentPhase(project)
                            : null;
                        const phaseLabel = phaseKey
                          ? PHASE_LABELS[phaseKey] ?? phaseKey
                          : null;
                        return (
                          <div className="flex items-center gap-2 mb-3 flex-wrap">
                            <Badge
                              className={`${getStatusColor(project.status)} border`}
                            >
                              {getStatusText(project.status)}
                            </Badge>
                            {!project.is_active && (
                              <Badge variant="destructive" className="border">
                                Inaktiv
                              </Badge>
                            )}
                            {phaseLabel && (
                              <Badge
                                variant="outline"
                                className="border bg-blue-50 text-blue-800 border-blue-200"
                              >
                                {phaseLabel}
                              </Badge>
                            )}
                            <Badge variant="outline" className="border">
                              {project.project_type === "internal"
                                ? "Internes Vorhaben"
                                : "Kundenvorhaben"}
                            </Badge>
                          </div>
                        );
                      })()}
                      {(() => {
                        const program = programs.find(
                          (p) => p.id === project.program_id,
                        );
                        const stichtagIso = program?.deadline ?? null;
                        const timeInfo = computeTimeProgress(
                          project.start_date,
                          project.end_date,
                          stichtagIso,
                        );
                        if (!timeInfo) return null;
                        const formatDate = (iso: string | null): string => {
                          if (!iso) return "–";
                          const d = new Date(iso);
                          if (Number.isNaN(d.getTime())) return "–";
                          return format(d, "dd.MM.yy");
                        };
                        return (
                          <div className="mb-3">
                            <div className="flex justify-between items-center mb-1">
                              <span className="text-sm text-gray-600">
                                Zeit
                              </span>
                              <span className="text-sm font-medium">
                                {Math.round(timeInfo.progress)}%
                              </span>
                            </div>
                            <TooltipProvider delayDuration={200}>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <div className="relative h-2 w-full overflow-hidden rounded-full bg-gray-200 cursor-default">
                                    <div
                                      className="h-full bg-blue-500 transition-all"
                                      style={{
                                        width: `${Math.min(timeInfo.progress, 100)}%`,
                                      }}
                                    />
                                  </div>
                                </TooltipTrigger>
                                <TooltipContent
                                  side="top"
                                  align="center"
                                  className="text-xs leading-snug"
                                >
                                  <div className="grid grid-cols-[auto_auto] gap-x-2 gap-y-0.5">
                                    <span className="font-semibold">
                                      Stichtag:
                                    </span>
                                    <span>{formatDate(stichtagIso)}</span>
                                  </div>
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          </div>
                        );
                      })()}
                      {(() => {
                        // Budget bar — analogous to the Steuerung dashboard's
                        // "Budgetverbrauch": percentage = Ist-Kosten / Budget.
                        const hasActual = project.id
                          ? project.id in actualCosts
                          : false;
                        const ist = project.id
                          ? actualCosts[project.id] || 0
                          : 0;
                        const budgetUsage =
                          budget > 0 ? (ist / budget) * 100 : 0;
                        // Color thresholds match the dashboard:
                        // <80% green, <=100% yellow, >100% red.
                        const budgetColor =
                          budgetUsage < 80
                            ? "bg-green-500"
                            : budgetUsage <= 100
                            ? "bg-yellow-500"
                            : "bg-red-500";
                        return (
                          <div className="mb-3">
                            <div className="flex justify-between items-center mb-1">
                              <span className="text-sm text-gray-600">
                                Budget
                              </span>
                              <span className="text-sm font-medium">
                                {hasActual
                                  ? `${Math.round(budgetUsage)}%`
                                  : "–"}
                              </span>
                            </div>
                            <TooltipProvider delayDuration={200}>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <div className="relative h-2 w-full overflow-hidden rounded-full bg-gray-200 cursor-default">
                                    <div
                                      className={`h-full transition-all ${budgetColor}`}
                                      style={{
                                        width: `${Math.min(budgetUsage, 100)}%`,
                                      }}
                                    />
                                  </div>
                                </TooltipTrigger>
                                <TooltipContent
                                  side="top"
                                  align="center"
                                  className="text-xs leading-snug"
                                >
                                  <div className="grid grid-cols-[auto_auto] gap-x-2 gap-y-0.5">
                                    <span className="font-semibold">
                                      Ist-Kosten:
                                    </span>
                                    <span>
                                      {hasActual
                                        ? `CHF ${Math.round(ist).toLocaleString("de-CH", { maximumFractionDigits: 0 })}`
                                        : "noch nicht berechnet"}
                                    </span>
                                    <span className="font-semibold">
                                      Budget:
                                    </span>
                                    <span>
                                      CHF{" "}
                                      {budget.toLocaleString("de-CH", {
                                        maximumFractionDigits: 0,
                                      })}
                                    </span>
                                  </div>
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          </div>
                        );
                      })()}

                      <div className="space-y-2 text-sm">
                        {project.start_date && (() => {
                          const dateRow = (
                            <div className="flex items-center gap-2 text-gray-500 flex-wrap">
                              <Calendar className="w-4 h-4" />
                              <span>
                                {format(new Date(project.start_date), "dd.MM.yy")}
                              </span>
                              {project.end_date && (
                                <>
                                  <span>-</span>
                                  <span>
                                    {format(new Date(project.end_date), "dd.MM.yy")}
                                  </span>
                                </>
                              )}
                            </div>
                          );
                          return dateRow;
                        })()}
                        {(() => {
                          const isGeneric = isGenericProjectManager(project.project_manager);
                          return (
                            <div className="flex items-center gap-2 text-gray-500">
                              <UserIcon className="w-4 h-4" />
                              {isGeneric ? (
                                <span className="text-gray-400">–</span>
                              ) : (
                                <span className="truncate">
                                  {getProjectManagerName(project.project_manager)}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </div>

                      <div className="mt-4 pt-3 border-t border-gray-200/60 space-y-1">
                        <div className="flex justify-between items-center text-sm">
                          <span className="text-gray-500">Budget</span>
                          <span className="font-medium text-gray-900">
                            CHF {budget.toLocaleString("de-CH")}
                          </span>
                        </div>
                        <div className="flex justify-between items-center text-sm">
                          <span className="text-gray-500 flex items-center gap-1">
                            Forecast
                            {isKpfsAdmin && (
                              <TooltipProvider delayDuration={200}>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-6 w-6 text-gray-500 hover:text-gray-900"
                                      disabled={isLoadingPlan}
                                      onClick={() =>
                                        recalculatePlanCosts(project)
                                      }
                                      aria-label="Plankosten aktualisieren"
                                    >
                                      {isLoadingPlan ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                      ) : (
                                        <RefreshCw className="h-3.5 w-3.5" />
                                      )}
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent side="top" className="max-w-xs text-xs leading-snug">
                                    <div className="space-y-1">
                                      <div>
                                        <span className="font-semibold">Letzte Aktualisierung:</span>
                                        <br />
                                        {project.plan_costs_updated_at
                                          ? format(
                                              new Date(project.plan_costs_updated_at),
                                              "dd.MM.yyyy HH:mm"
                                            )
                                          : "noch nie"}
                                      </div>
                                      <div>
                                        <span className="font-semibold">Berechnung:</span>
                                        <br />
                                        Ist-Kosten bis Stichtag
                                        <br />
                                        + Plan-Kosten nach Stichtag
                                      </div>
                                      <div className="text-gray-300 italic">
                                        Klicken zum Neuberechnen
                                      </div>
                                    </div>
                                  </TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                            )}
                          </span>
                          <span className="font-medium text-gray-900">
                            {hasPlan
                              ? `CHF ${Math.round(plan).toLocaleString("de-CH", { maximumFractionDigits: 0 })}`
                              : "–"}
                          </span>
                        </div>
                        <div className="flex justify-between items-center text-sm font-bold">
                          <span className="text-gray-500">Delta</span>
                          <span className={deltaColor}>
                            {hasPlan
                              ? `CHF ${Math.round(delta).toLocaleString("de-CH", { maximumFractionDigits: 0 })}`
                              : "–"}
                          </span>
                        </div>
                      </div>

                      {project.description && (
                        <div className="mt-4 pt-3 border-t border-gray-200">
                          <p className="text-gray-600 text-sm line-clamp-2">
                            {project.description}
                          </p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          ) : (
            <Card className="glass-effect">
              <CardContent className="text-center py-12">
                <FileText className="w-16 h-16 text-gray-300 mx-auto mb-4" />
                <h3 className="text-xl font-semibold text-gray-900 mb-2">
                  {searchTerm || selectedProgram
                    ? "Keine Projekte gefunden"
                    : "Noch keine Projekte"}
                </h3>
                <p className="text-gray-500 mb-6">
                  {searchTerm || selectedProgram
                    ? "Versuchen Sie es mit anderen Suchbegriffen oder Filtern."
                    : "Erstellen Sie Ihr erstes Projekt, um zu beginnen."}
                </p>
                {!searchTerm && !selectedProgram && (
                  <Button
                    onClick={() => {
                      setEditingProject(null);
                      setShowForm(true);
                    }}
                    className="bg-gradient-to-r from-green-600 to-green-700"
                  >
                    <Plus className="w-4 h-4 mr-2" />
                    Erstes Projekt erstellen
                  </Button>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    
  );
}
