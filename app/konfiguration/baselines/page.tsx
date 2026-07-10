"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  MoreVertical,
  Power,
  PowerOff,
  Trash2,
  Loader2,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  AlertTriangle,
} from "lucide-react";
import { fetchAPI } from "@/lib/api";
import {
  ProgramDTO,
  ProjectDTO,
  ProgramIncrementDTO,
  BaselineDTO,
  UserDTO,
  ProgramDTOArraySchema,
  ProjectDTOArraySchema,
  ProgramIncrementDTOArraySchema,
  BaselineDTOArraySchema,
  BaselineDTOSchema,
  UserDTOSchema,
} from "@/lib/types";
import {
  fetchProjectForecastRows,
  summarizeForecast,
  validateAgainstProjectRuntime,
  categoriesLabel,
  dateToTime,
  type BaselineDumpRow,
} from "@/lib/baseline-forecast";
import { getSharedFilters, setSharedFilters } from "@/lib/session-filters";
import { formatCHF } from "@/lib/formatters";
import { usePermissions } from "@/hooks/use-permissions";
import {
  StickyTableContainer,
  stickyHeaderClass,
} from "@/components/absences/StickyTableContainer";
import { toast } from "sonner";

const ALL = "__all__";

// Disable the tooltip open/close animation on this page. Radix' enter/exit
// animations are driven by the `animate-in` / `animate-out` utilities on
// TooltipContent; forcing `animate-none` (for both open and closed states)
// removes the animation entirely while keeping the tooltip fully functional.
const noAnimTooltip =
  "!animate-none !duration-0 " +
  "data-[state=open]:!animate-none data-[state=closed]:!animate-none";

type SortKey =
  | "projectName"
  | "number"
  | "baselineType"
  | "piName"
  | "name"
  | "startDate"
  | "stichtag"
  | "endDate"
  | "personalCosts"
  | "sachmittelCosts"
  | "totalCosts"
  | "createdDate"
  | "savedBy";

function formatDateDE(value: string | null | undefined): string {
  if (!value) return "-";
  const d = new Date(value);
  if (isNaN(d.getTime())) return "-";
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = d.getUTCFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

function truncate(text: string, max = 30): string {
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
}

export default function BaselinesPage() {
  const { appRole } = usePermissions();
  const canWrite = appRole === "kpfs_admin";

  // Reference data
  const [programs, setPrograms] = useState<ProgramDTO[]>([]);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [pis, setPis] = useState<ProgramIncrementDTO[]>([]);
  const [baselines, setBaselines] = useState<BaselineDTO[]>([]);
  const [currentUser, setCurrentUser] = useState<UserDTO | null>(null);

  // Filters
  const [selectedProgram, setSelectedProgram] = useState<string>("");
  const [selectedProject, setSelectedProject] = useState<string>(ALL);
  const [typeFilter, setTypeFilter] = useState<string>(ALL);
  const [showInactive, setShowInactive] = useState(false);
  const [search, setSearch] = useState("");

  const [isLoading, setIsLoading] = useState(true);
  const [sortKey, setSortKey] = useState<SortKey>("number");
  const [sortAsc, setSortAsc] = useState(true);

  // Action state
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // ---- Create form state ----
  const [formOpen, setFormOpen] = useState(false);
  const [formNumber, setFormNumber] = useState<number | null>(null);
  const [formType, setFormType] = useState<"projekt" | "pi">("projekt");
  const [formPiId, setFormPiId] = useState<string>("");
  const [formName, setFormName] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [forecastRows, setForecastRows] = useState<BaselineDumpRow[]>([]);
  const [forecastLoading, setForecastLoading] = useState(false);

  // ---- Activation confirm dialog ----
  const [activateDialog, setActivateDialog] = useState<{
    baseline: BaselineDTO;
    conflict: BaselineDTO;
  } | null>(null);

  // ---- Delete dialog ----
  const [deleteTarget, setDeleteTarget] = useState<BaselineDTO | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");

  // -------------------------------------------------------------------------
  // Load reference data
  // -------------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [progs, user] = await Promise.all([
          fetchAPI("/api/programs?is_active=true", ProgramDTOArraySchema),
          fetchAPI("/api/user/me", UserDTOSchema).catch(() => null),
        ]);
        if (cancelled) return;
        setPrograms(progs);
        setCurrentUser(user);

        const shared = getSharedFilters();
        let programId = "";
        if (shared.program && progs.some((p) => p.id === shared.program)) {
          programId = shared.program;
        } else if (
          user?.default_program_id &&
          progs.some((p) => p.id === user.default_program_id)
        ) {
          programId = user.default_program_id;
        } else if (progs.length > 0) {
          programId = progs[0].id!;
        }
        setSelectedProgram(programId);
        // Initial load: keep the shared project filter across programs so
        // users return to their last context. Subsequent program changes
        // reset the project filter to "alle" via the effect below.
        if (shared.project) setSelectedProject(shared.project);
      } catch (error) {
        console.error("Fehler beim Laden der Programme:", error);
        toast.error("Fehler beim Laden der Programme");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Reset the project filter to "alle" whenever the user switches programs.
  // The initial mount (where the first program is loaded) is skipped via the
  // `initialized` ref so we don't clear a project restored from session.
  const initializedRef = React.useRef(false);
  useEffect(() => {
    if (!initializedRef.current) {
      initializedRef.current = true;
      return;
    }
    setSelectedProject(ALL);
  }, [selectedProgram]);

  // -------------------------------------------------------------------------
  // Load per-program data
  // -------------------------------------------------------------------------
  const loadProgramData = useCallback(async () => {
    if (!selectedProgram) return;
    setIsLoading(true);

    // Load the three data sources independently so that a failure in one of
    // them (e.g. the basisplanungen API) does not prevent the others from
    // loading and produces a precise error message.
    //
    // The /konfiguration/baselines page reads from the new "basisplanungen"
    // table (which carries Start, Stichtag, Ende and the cost totals). The
    // legacy /api/baselines route is intentionally NOT used here anymore —
    // that endpoint is reserved for the snapshot/copy workflow on
    // /baseline-erzeugung.
    const [projectsRes, pisRes, basisplanungenRes] = await Promise.allSettled([
      fetchAPI(
        `/api/projects?program_id=${selectedProgram}&is_active=true`,
        ProjectDTOArraySchema
      ),
      fetchAPI(
        `/api/program-increments?program_id=${selectedProgram}`,
        ProgramIncrementDTOArraySchema
      ),
      fetchAPI(
        `/api/basisplanungen?program_id=${selectedProgram}&include_inactive=true`,
        BaselineDTOArraySchema
      ),
    ]);

    if (projectsRes.status === "fulfilled") {
      setProjects(projectsRes.value);
    } else {
      console.error("Fehler beim Laden der Projekte:", projectsRes.reason);
      setProjects([]);
      toast.error("Projekte konnten nicht geladen werden");
    }

    if (pisRes.status === "fulfilled") {
      setPis(pisRes.value);
    } else {
      console.error("Fehler beim Laden der Program Increments:", pisRes.reason);
      setPis([]);
    }

    if (basisplanungenRes.status === "fulfilled") {
      setBaselines(basisplanungenRes.value);
    } else {
      console.error(
        "Fehler beim Laden der Basisplanungen:",
        basisplanungenRes.reason
      );
      setBaselines([]);
      toast.error("Basisplanungen konnten nicht geladen werden");
    }

    setIsLoading(false);
  }, [selectedProgram]);

  useEffect(() => {
    loadProgramData();
  }, [loadProgramData]);

  // Persist filters to session
  useEffect(() => {
    if (!selectedProgram) return;
    setSharedFilters({ program: selectedProgram, project: selectedProject });
  }, [selectedProgram, selectedProject]);

  const selectedProgramObj = useMemo(
    () => programs.find((p) => p.id === selectedProgram) || null,
    [programs, selectedProgram]
  );

  const selectedProjectObj = useMemo(
    () => projects.find((p) => p.id === selectedProject) || null,
    [projects, selectedProject]
  );

  // Map project id -> project name for the table's "Projekt" column.
  const projectNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of projects) {
      if (p.id) m.set(p.id, p.name);
    }
    return m;
  }, [projects]);

  // Stichtag comes from the program configuration (deadline).
  const programStichtag = selectedProgramObj?.deadline ?? null;

  // -------------------------------------------------------------------------
  // Filtering & sorting of the table
  // -------------------------------------------------------------------------
  const visibleBaselines = useMemo(() => {
    let rows = baselines.slice();

    if (selectedProject !== ALL) {
      rows = rows.filter((b) => b.project_id === selectedProject);
    }
    if (typeFilter === "projekt" || typeFilter === "pi") {
      rows = rows.filter((b) => b.baseline_type === typeFilter);
    }
    if (!showInactive) {
      rows = rows.filter((b) => b.is_active);
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      rows = rows.filter(
        (b) =>
          (b.name || "").toLowerCase().includes(q) ||
          (b.pi_name || "").toLowerCase().includes(q) ||
          String(b.number ?? "").includes(q) ||
          (b.saved_by || "").toLowerCase().includes(q)
      );
    }

    const dir = sortAsc ? 1 : -1;
    rows.sort((a, b) => {
      const get = (x: BaselineDTO): string | number => {
        switch (sortKey) {
          case "projectName":
            return (
              projectNameById.get(x.project_id ?? "") ?? ""
            ).toLowerCase();
          case "number":
            return x.number ?? 0;
          case "baselineType":
            return x.baseline_type ?? "";
          case "piName":
            return x.pi_name ?? "";
          case "name":
            return (x.name ?? "").toLowerCase();
          case "startDate":
            return x.start_date ?? "";
          case "stichtag":
            return x.stichtag ?? "";
          case "endDate":
            return x.end_date ?? "";
          case "personalCosts":
            return x.personal_costs ?? 0;
          case "sachmittelCosts":
            return x.sachmittel_costs ?? 0;
          case "totalCosts":
            return x.total_costs ?? 0;
          case "createdDate":
            return x.created_date ?? "";
          case "savedBy":
            return (x.saved_by ?? "").toLowerCase();
          default:
            return 0;
        }
      };
      const av = get(a);
      const bv = get(b);
      if (av < bv) return -1 * dir;
      if (av > bv) return 1 * dir;
      return 0;
    });

    return rows;
  }, [baselines, selectedProject, typeFilter, showInactive, search, sortKey, sortAsc, projectNameById]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((v) => !v);
    } else {
      setSortKey(key);
      setSortAsc(true);
    }
  };

  // -------------------------------------------------------------------------
  // "Basisplanung erstellen" availability
  // -------------------------------------------------------------------------
  const concreteProjectSelected = selectedProject !== ALL && !!selectedProjectObj;
  const createDisabledReason = !concreteProjectSelected
    ? selectedProject === ALL
      ? "Bitte zuerst ein konkretes Projekt auswählen (nicht „alle“)."
      : "Bitte zuerst ein konkretes Projekt auswählen."
    : null;

  // Next free numbers for this project (first 6 free numbers).
  const freeNumbers = useMemo(() => {
    const used = new Set(
      baselines
        .filter((b) => b.project_id === selectedProject)
        .map((b) => b.number)
        .filter((n): n is number => n != null)
    );
    const result: number[] = [];
    let n = 1;
    while (result.length < 6) {
      if (!used.has(n)) result.push(n);
      n += 1;
    }
    return result;
  }, [baselines, selectedProject]);

  // -------------------------------------------------------------------------
  // Open create form: load read-only forecast data for the selected project
  // -------------------------------------------------------------------------
  const openCreateForm = useCallback(async () => {
    if (!concreteProjectSelected || !selectedProgram || !selectedProject) return;
    setFormType("projekt");
    setFormPiId("");
    setFormName("");
    setFormNumber(freeNumbers[0] ?? null);
    setFormOpen(true);

    setForecastLoading(true);
    try {
      const rows = await fetchProjectForecastRows({
        programId: selectedProgram,
        projectId: selectedProject,
      });
      setForecastRows(rows);
    } catch (error) {
      console.error("Fehler beim Laden der Forecast-Daten:", error);
      toast.error("Forecast-Daten konnten nicht geladen werden");
      setForecastRows([]);
    }
    setForecastLoading(false);
  }, [concreteProjectSelected, selectedProgram, selectedProject, freeNumbers]);

  const selectedPi = useMemo(
    () => pis.find((p) => p.id === formPiId) || null,
    [pis, formPiId]
  );

  // -------------------------------------------------------------------------
  // Derive dates & costs for the form (read-only, from forecast data)
  // -------------------------------------------------------------------------
  const formDerived = useMemo(() => {
    const projectStart = selectedProjectObj?.start_date ?? null;
    const projectEnd = selectedProjectObj?.end_date ?? null;

    if (formType === "pi") {
      // PI-Baseline: dates come from the PI; costs limited to the PI window.
      const startTime = dateToTime(selectedPi?.start_date);
      const endTime = dateToTime(selectedPi?.end_date);
      const window =
        startTime !== null && endTime !== null
          ? { startTime, endTime }
          : undefined;
      const summary = summarizeForecast(forecastRows, window);
      return {
        startDate: selectedPi?.start_date ?? null,
        endDate: selectedPi?.end_date ?? null,
        summary,
        validation: validateAgainstProjectRuntime(forecastRows, projectStart, projectEnd),
      };
    }

    // Projekt-Baseline: start = first day with values, end = last day with values.
    const summary = summarizeForecast(forecastRows);
    return {
      startDate: summary.firstDataDate ?? projectStart,
      endDate: summary.lastDataDate ?? projectEnd,
      summary,
      validation: validateAgainstProjectRuntime(forecastRows, projectStart, projectEnd),
    };
  }, [formType, selectedPi, forecastRows, selectedProjectObj]);

  // -------------------------------------------------------------------------
  // Save new baseline
  // -------------------------------------------------------------------------
  const handleSave = async () => {
    if (!selectedProgram || !concreteProjectSelected) return;
    if (!formNumber) {
      toast.error("Bitte eine Nummer auswählen.");
      return;
    }
    if (!formName.trim()) {
      toast.error("Bitte eine Bezeichnung eingeben.");
      return;
    }
    if (formType === "pi" && !formPiId) {
      toast.error("Bitte einen PI auswählen.");
      return;
    }

    setIsSaving(true);
    try {
      const created = await fetchAPI("/api/basisplanungen", BaselineDTOSchema, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formName.trim(),
          program_id: selectedProgram,
          project_id: selectedProject,
          baseline_type: formType,
          number: formNumber,
          pi_id: formType === "pi" ? formPiId : null,
          start_date: formDerived.startDate,
          end_date: formDerived.endDate,
          stichtag: programStichtag,
          personal_costs: formDerived.summary.personalCosts,
          sachmittel_costs: formDerived.summary.sachmittelCosts,
          total_costs: formDerived.summary.totalCosts,
          saved_by: currentUser?.full_name ?? currentUser?.email ?? null,
          baseline_date: new Date().toISOString().split("T")[0],
        }),
      });
      // The POST endpoint freezes a snapshot of the Planung-tab data-dump
      // rows that this Basisplanung represents. Surface the outcome in
      // the toast so the user knows whether the snapshot succeeded.
      if (created.snapshot_error) {
        toast.error(
          `Basisplanung gespeichert, aber Snapshot-Erfassung fehlgeschlagen: ${created.snapshot_error}`,
        );
      } else if (created.snapshot_row_count === 0) {
        toast.success("Basisplanung gespeichert (keine Planungszeilen im Filter)");
      } else {
        toast.success(
          `Basisplanung gespeichert (${created.snapshot_row_count ?? 0} Planungszeilen übernommen)`,
        );
      }
      setFormOpen(false);
      await loadProgramData();
    } catch (error) {
      console.error("Fehler beim Speichern:", error);
      toast.error(error instanceof Error ? error.message : "Fehler beim Speichern");
    }
    setIsSaving(false);
  };

  // -------------------------------------------------------------------------
  // Activate / deactivate
  // -------------------------------------------------------------------------
  const patchActive = async (baseline: BaselineDTO, isActive: boolean) => {
    if (!baseline.id) return;
    setTogglingId(baseline.id);
    try {
      await fetchAPI("/api/basisplanungen", BaselineDTOSchema, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: baseline.id, is_active: isActive }),
      });
      toast.success(isActive ? "Basisplanung aktiviert" : "Basisplanung deaktiviert");
      await loadProgramData();
    } catch (error) {
      console.error("Fehler beim Aktualisieren:", error);
      toast.error(error instanceof Error ? error.message : "Fehler beim Aktualisieren");
    }
    setTogglingId(null);
  };

  const handleToggleActive = (baseline: BaselineDTO) => {
    if (baseline.is_active) {
      void patchActive(baseline, false);
      return;
    }
    // Activating: check for a conflicting active baseline of the same type+project.
    const conflict = baselines.find(
      (b) =>
        b.id !== baseline.id &&
        b.project_id === baseline.project_id &&
        b.baseline_type === baseline.baseline_type &&
        b.is_active
    );
    if (conflict) {
      setActivateDialog({ baseline, conflict });
    } else {
      void patchActive(baseline, true);
    }
  };

  // -------------------------------------------------------------------------
  // Delete
  // -------------------------------------------------------------------------
  const handleConfirmDelete = async () => {
    if (!deleteTarget?.id) return;
    setDeletingId(deleteTarget.id);
    try {
      const res = await fetch(`/api/basisplanungen?id=${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `HTTP ${res.status}`);
      }
      toast.success("Basisplanung gelöscht");
      setDeleteTarget(null);
      setDeleteConfirmText("");
      await loadProgramData();
    } catch (error) {
      console.error("Fehler beim Löschen:", error);
      toast.error(error instanceof Error ? error.message : "Fehler beim Löschen");
    }
    setDeletingId(null);
  };

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------
  const SortHead = ({ label, k }: { label: string; k: SortKey }) => {
    const isActive = sortKey === k;
    const icon = !isActive ? (
      <ArrowUpDown className="w-3.5 h-3.5 inline ml-1 text-gray-400" />
    ) : sortAsc ? (
      <ArrowUp className="w-3.5 h-3.5 inline ml-1" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 inline ml-1" />
    );
    return (
      <TableHead
        className="cursor-pointer select-none"
        onClick={() => toggleSort(k)}
      >
        {label}
        {icon}
      </TableHead>
    );
  };

  if (isLoading && baselines.length === 0) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-blue-50 to-white p-6">
        <div className="max-w-[1600px] mx-auto space-y-6">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-96 w-full" />
        </div>
      </div>
    );
  }

  return (
    <TooltipProvider delayDuration={0}>
      <div className="min-h-screen bg-gradient-to-b from-blue-50 to-white p-6">
        <div className="max-w-[1600px] mx-auto space-y-6">
          <h1 className="text-4xl font-bold text-gray-900">Basisplanung</h1>

          {/* Filter card */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-2xl">
              <div>
                <Label className="text-sm font-semibold text-gray-900">Programm</Label>
                <Select value={selectedProgram} onValueChange={setSelectedProgram}>
                  <SelectTrigger className="mt-1.5">
                    <SelectValue placeholder="Programm wählen" />
                  </SelectTrigger>
                  <SelectContent>
                    {programs.map((p) => (
                      <SelectItem key={p.id} value={p.id!}>
                        {p.name} ({p.program_shortcut})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-sm font-semibold text-gray-900">Projekt</Label>
                <Select value={selectedProject} onValueChange={setSelectedProject}>
                  <SelectTrigger className="mt-1.5">
                    <SelectValue placeholder="Projekt wählen" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>alle</SelectItem>
                    {projects.map((p) => (
                      <SelectItem key={p.id} value={p.id!}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* Verwaltung der Basispläne */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
              <h2 className="text-2xl font-bold text-gray-900">Verwaltung der Basispläne</h2>
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-gray-700">Typ:</span>
                  <Select value={typeFilter} onValueChange={setTypeFilter}>
                    <SelectTrigger className="w-44">
                      <SelectValue placeholder="Alle" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ALL}>Alle</SelectItem>
                      <SelectItem value="projekt">Projekt</SelectItem>
                      <SelectItem value="pi">PI</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-2">
                  <Switch
                    id="show-inactive"
                    checked={showInactive}
                    onCheckedChange={setShowInactive}
                  />
                  <Label htmlFor="show-inactive" className="text-sm font-medium text-gray-700">
                    Inaktive einblenden
                  </Label>
                </div>
                {createDisabledReason ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span>
                        <Button disabled className="bg-blue-500 hover:bg-blue-600 text-white">
                          Basisplanung erstellen
                        </Button>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent className={noAnimTooltip}>{createDisabledReason}</TooltipContent>
                  </Tooltip>
                ) : (
                  <Button
                    onClick={openCreateForm}
                    disabled={!canWrite}
                    className="bg-blue-500 hover:bg-blue-600 text-white"
                  >
                    Basisplanung erstellen
                  </Button>
                )}
              </div>
            </div>

            {/* Search */}
            <div className="mb-4">
              <Input
                placeholder="Suche"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="max-w-full"
              />
            </div>

            {/* Table */}
            <StickyTableContainer>
              <Table>
                <TableHeader className={stickyHeaderClass}>
                  <TableRow>
                    <TableHead>Aktionen</TableHead>
                    <SortHead label="Projekt" k="projectName" />
                    <SortHead label="Nr" k="number" />
                    <SortHead label="Typ" k="baselineType" />
                    <SortHead label="PI" k="piName" />
                    <SortHead label="Bezeichnung" k="name" />
                    <SortHead label="Start" k="startDate" />
                    <SortHead label="Stichtag" k="stichtag" />
                    <SortHead label="Ende" k="endDate" />
                    <SortHead label="Personal" k="personalCosts" />
                    <SortHead label="Sachmittel" k="sachmittelCosts" />
                    <SortHead label="Total" k="totalCosts" />
                    <SortHead label="Gespeichert" k="createdDate" />
                    <SortHead label="Gespeichert durch" k="savedBy" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleBaselines.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={14} className="text-center text-gray-500 py-8">
                        Keine Basisplanungen vorhanden.
                      </TableCell>
                    </TableRow>
                  ) : (
                    visibleBaselines.map((b) => {
                      const inactive = !b.is_active;
                      return (
                        <TableRow key={b.id} className={inactive ? "opacity-50" : ""}>
                          <TableCell>
                            <div className="flex items-center gap-1">
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button variant="ghost" size="icon" className="h-8 w-8">
                                    <MoreVertical className="w-4 h-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="start">
                                  <DropdownMenuItem
                                    disabled={!canWrite || togglingId === b.id}
                                    onClick={() => handleToggleActive(b)}
                                  >
                                    {b.is_active ? (
                                      <>
                                        <PowerOff className="w-4 h-4 mr-2" /> Deaktivieren
                                      </>
                                    ) : (
                                      <>
                                        <Power className="w-4 h-4 mr-2" /> Aktivieren
                                      </>
                                    )}
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    disabled={!canWrite || b.is_active}
                                    className="text-red-600 focus:text-red-600"
                                    onClick={() => {
                                      setDeleteTarget(b);
                                      setDeleteConfirmText("");
                                    }}
                                  >
                                    <Trash2 className="w-4 h-4 mr-2" /> Löschen
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8"
                                    disabled={!canWrite || togglingId === b.id}
                                    onClick={() => handleToggleActive(b)}
                                  >
                                    {togglingId === b.id ? (
                                      <Loader2 className="w-4 h-4 animate-spin" />
                                    ) : b.is_active ? (
                                      <Power className="w-4 h-4 text-green-600" />
                                    ) : (
                                      <PowerOff className="w-4 h-4 text-gray-400" />
                                    )}
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent className={noAnimTooltip}>
                                  {b.is_active
                                    ? "Aktiv – klicken zum Deaktivieren"
                                    : "Inaktiv – klicken zum Aktivieren"}
                                </TooltipContent>
                              </Tooltip>
                            </div>
                          </TableCell>
                          <TableCell>
                            {projectNameById.get(b.project_id ?? "") ?? "-"}
                          </TableCell>
                          <TableCell>{b.number ?? "-"}</TableCell>
                          <TableCell>{b.baseline_type === "pi" ? "PI" : "Projekt"}</TableCell>
                          <TableCell>
                            {b.baseline_type === "pi" ? b.pi_name ?? "-" : "-"}
                          </TableCell>
                          <TableCell>
                            {b.name && b.name.length > 30 ? (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span className="cursor-default">{truncate(b.name)}</span>
                                </TooltipTrigger>
                                <TooltipContent className={noAnimTooltip}>{b.name}</TooltipContent>
                              </Tooltip>
                            ) : (
                              b.name
                            )}
                          </TableCell>
                          <TableCell>{formatDateDE(b.start_date)}</TableCell>
                          <TableCell>{formatDateDE(b.stichtag)}</TableCell>
                          <TableCell>{formatDateDE(b.end_date)}</TableCell>
                          <TableCell>CHF {formatCHF(b.personal_costs ?? 0)}</TableCell>
                          <TableCell>CHF {formatCHF(b.sachmittel_costs ?? 0)}</TableCell>
                          <TableCell className="font-semibold">
                            CHF {formatCHF(b.total_costs ?? 0)}
                          </TableCell>
                          <TableCell>{formatDateDE(b.created_date)}</TableCell>
                          <TableCell>{b.saved_by ?? "-"}</TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </StickyTableContainer>
          </div>
        </div>
      </div>

      {/* Create form dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-5xl">
          <DialogHeader>
            <DialogTitle>Neue Basisplanung speichern</DialogTitle>
            <DialogDescription>
              Projekt: {selectedProjectObj?.name ?? "-"}. Termine und Kosten werden aus dem
              aktuellen Forecast (Plan/Ist) gelesen.
            </DialogDescription>
          </DialogHeader>

          {forecastLoading ? (
            <div className="py-10 flex items-center justify-center text-gray-500">
              <Loader2 className="w-5 h-5 animate-spin mr-2" /> Daten werden geladen
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div>
                  <Label className="text-sm font-semibold">Nr.</Label>
                  <Select
                    value={formNumber != null ? String(formNumber) : ""}
                    onValueChange={(v) => setFormNumber(Number(v))}
                  >
                    <SelectTrigger className="mt-1.5">
                      <SelectValue placeholder="Nr." />
                    </SelectTrigger>
                    <SelectContent>
                      {freeNumbers.map((n) => (
                        <SelectItem key={n} value={String(n)}>
                          {n}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-sm font-semibold">Typ</Label>
                  <Select
                    value={formType}
                    onValueChange={(v) => {
                      setFormType(v as "projekt" | "pi");
                      if (v === "projekt") setFormPiId("");
                    }}
                  >
                    <SelectTrigger className="mt-1.5">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="projekt">Projekt</SelectItem>
                      <SelectItem value="pi">PI</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-sm font-semibold">PI</Label>
                  <Select
                    value={formPiId}
                    onValueChange={setFormPiId}
                    disabled={formType !== "pi"}
                  >
                    <SelectTrigger className="mt-1.5">
                      <SelectValue placeholder={formType === "pi" ? "PI wählen" : "-"} />
                    </SelectTrigger>
                    <SelectContent>
                      {pis.map((pi) => (
                        <SelectItem key={pi.id} value={pi.id!}>
                          {pi.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-sm font-semibold">Bezeichnung</Label>
                  <Input
                    className="mt-1.5"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="z.B. Durchführungsauftrag"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                <div>
                  <Label className="text-sm font-semibold">Start</Label>
                  <div className="mt-1.5">
                    {formDerived.validation.hasValuesBeforeStart ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="inline-flex items-center gap-1 text-red-600 font-medium">
                            <AlertTriangle className="w-4 h-4" />
                            {formatDateDE(formDerived.startDate)}
                          </span>
                        </TooltipTrigger>
                        <TooltipContent className={noAnimTooltip}>
                          Es existieren Plan oder Istwerte vor dem Projektstartdatum
                          {categoriesLabel(
                            formDerived.validation.beforeStartCategories
                          )}
                        </TooltipContent>
                      </Tooltip>
                    ) : (
                      <span>{formatDateDE(formDerived.startDate)}</span>
                    )}
                  </div>
                </div>
                <div>
                  <Label className="text-sm font-semibold">Stichtag</Label>
                  <div className="mt-1.5">{formatDateDE(programStichtag)}</div>
                </div>
                <div>
                  <Label className="text-sm font-semibold">Ende</Label>
                  <div className="mt-1.5">
                    {formDerived.validation.hasValuesAfterEnd ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="inline-flex items-center gap-1 text-red-600 font-medium">
                            <AlertTriangle className="w-4 h-4" />
                            {formatDateDE(formDerived.endDate)}
                          </span>
                        </TooltipTrigger>
                        <TooltipContent className={noAnimTooltip}>
                          Es existieren Plan oder Istwerte nach dem Projektendedatum
                          {categoriesLabel(
                            formDerived.validation.afterEndCategories
                          )}
                        </TooltipContent>
                      </Tooltip>
                    ) : (
                      <span>{formatDateDE(formDerived.endDate)}</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4 border-t pt-4">
                <div>
                  <Label className="text-sm font-semibold">Personal</Label>
                  <div className="mt-1.5">CHF {formatCHF(formDerived.summary.personalCosts)}</div>
                </div>
                <div>
                  <Label className="text-sm font-semibold">Sachmittel</Label>
                  <div className="mt-1.5">
                    CHF {formatCHF(formDerived.summary.sachmittelCosts)}
                  </div>
                </div>
                <div>
                  <Label className="text-sm font-semibold">Total</Label>
                  <div className="mt-1.5 font-bold">
                    CHF {formatCHF(formDerived.summary.totalCosts)}
                  </div>
                </div>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)} disabled={isSaving}>
              abbrechen
            </Button>
            <Button
              className="bg-blue-500 hover:bg-blue-600 text-white"
              onClick={handleSave}
              disabled={isSaving || forecastLoading}
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Speichern…
                </>
              ) : (
                "speichern"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Activation conflict dialog */}
      <AlertDialog
        open={!!activateDialog}
        onOpenChange={(open) => !open && setActivateDialog(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Basisplanung aktivieren</AlertDialogTitle>
            <AlertDialogDescription>
              Pro Basis-Typ kann nur eine Basisplanung aktiviert sein. Dadurch wird die
              bestehende Basisplanung deaktiviert. Möchtest Du fortfahren?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction
              className="bg-blue-600 hover:bg-blue-700"
              onClick={() => {
                if (activateDialog) {
                  void patchActive(activateDialog.baseline, true);
                }
                setActivateDialog(null);
              }}
            >
              Fortfahren
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete dialog with typed confirmation */}
      <Dialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
            setDeleteConfirmText("");
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <AlertTriangle className="w-5 h-5" /> Basisplanung löschen
            </DialogTitle>
            <DialogDescription>
              Möchten Sie die Basisplanung
              {deleteTarget ? ` „${deleteTarget.name}“` : ""} wirklich löschen?
              Diese Aktion kann nicht rückgängig gemacht werden. Geben Sie zur
              Bestätigung <span className="font-semibold">Löschen</span> ein.
            </DialogDescription>
          </DialogHeader>
          <Input
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            placeholder="Löschen"
          />
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setDeleteTarget(null);
                setDeleteConfirmText("");
              }}
            >
              Abbrechen
            </Button>
            <Button
              className="bg-red-600 hover:bg-red-700 text-white"
              disabled={deleteConfirmText !== "Löschen" || deletingId === deleteTarget?.id}
              onClick={handleConfirmDelete}
            >
              {deletingId === deleteTarget?.id ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Löschen…
                </>
              ) : (
                "Löschen"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  );
}
