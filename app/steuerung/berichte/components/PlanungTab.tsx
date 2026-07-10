"use client";

import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Database,
  FileSpreadsheet,
  RefreshCw,
  Info,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Check,
  ChevronsUpDown,
  Loader2,
} from "lucide-react";
import { fetchAPI } from "@/lib/api";
import {
  ProgramDTO,
  ProjectDTO,
  ProgramDTOArraySchema,
  ProjectDTOArraySchema,
  MitarbeiterDTO,
  MitarbeiterDTOArraySchema,
  BaselineDTO,
  BaselineDTOArraySchema,
} from "@/lib/types";
import { format } from "date-fns";
import { de } from "date-fns/locale";
import {
  DataDumpRow,
  PaginatedDataDumpResponse,
  DUMP_COLUMN_ORDER,
  DUMP_COLUMN_HEADERS,
  FIELD_DESCRIPTIONS,
  DATA_SOURCES,
} from "@/lib/data-dump-types";
import { cn } from "@/lib/utils";
import { usePermissions } from "@/hooks/use-permissions";

// Mitarbeiter interface for the filter
interface MitarbeiterOption {
  id: string;
  personalNumber: string;
  firstName: string;
  lastName: string;
  displayName: string;
}

// Option types for multi-select dropdowns
interface KostentypOption {
  value: "Personal" | "Sachmittel";
  label: string;
}

const KOSTENTYP_OPTIONS: KostentypOption[] = [
  { value: "Personal", label: "Personal" },
  { value: "Sachmittel", label: "Sachmittel" },
];

export default function PlanungTab() {
  const { isProgramLocked, assignedProgramId } = usePermissions();
  const [programs, setPrograms] = useState<ProgramDTO[]>([]);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [baselines, setBaselines] = useState<BaselineDTO[]>([]);

  // Data Dump State
  const [dumpData, setDumpData] = useState<DataDumpRow[]>([]);
  const [dumpLoading, setDumpLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [dumpError, setDumpError] = useState<string | null>(null);
  const [dumpMeta, setDumpMeta] = useState<PaginatedDataDumpResponse["meta"] | null>(null);

  // Multi-Program Selection State
  const [selectedProgramIds, setSelectedProgramIds] = useState<string[]>([]);
  const [programPopoverOpen, setProgramPopoverOpen] = useState(false);

  // Multi-Project Selection State
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
  const [projectPopoverOpen, setProjectPopoverOpen] = useState(false);

  // Multi-Kostentyp Selection State
  const [selectedKostentypen, setSelectedKostentypen] = useState<("Personal" | "Sachmittel")[]>(["Personal", "Sachmittel"]);
  const [kostentypPopoverOpen, setKostentypPopoverOpen] = useState(false);

  // Multi-Basisplanung Selection State (optional filter; default = none).
  // Empty array means "keine" → the data-dump behaves as before.
  const [selectedBaselineIds, setSelectedBaselineIds] = useState<string[]>([]);
  const [baselinePopoverOpen, setBaselinePopoverOpen] = useState(false);

  // Mitarbeiter Filter State - loaded from Ist-Daten based on selected programs/projects
  const [filteredMitarbeiterList, setFilteredMitarbeiterList] = useState<MitarbeiterOption[]>([]);
  const [selectedMitarbeiter, setSelectedMitarbeiter] = useState<string>("");

  // Date Filter State (ISO format strings for input type="date")
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");

  // Server-side Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize] = useState(50);
  const [totalRows, setTotalRows] = useState(0);
  const [totalPages, setTotalPages] = useState(0);

  // Abort controller for cancelling in-flight requests
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [programsData, projectsData, mitarbeiterData] = await Promise.all([
        fetchAPI<ProgramDTO[]>("/api/programs", ProgramDTOArraySchema),
        fetchAPI<ProjectDTO[]>("/api/projects", ProjectDTOArraySchema),
        fetchAPI<MitarbeiterDTO[]>("/api/mitarbeiter", MitarbeiterDTOArraySchema),
      ]);

      // All programs are selectable in the report filter, regardless of status.
      // Programmleiter only ever sees the program he is assigned to.
      const allPrograms = programsData
        .filter((p) => p.is_active !== false)
        .filter((p) =>
          isProgramLocked && assignedProgramId
            ? p.id === assignedProgramId
            : true,
        );
      const activeProjects = projectsData
        .filter((p) => p.is_active !== false)
        .filter((p) =>
          isProgramLocked && assignedProgramId
            ? p.program_id === assignedProgramId
            : true,
        );

      setPrograms(allPrograms);
      setProjects(activeProjects);

      // Load ALL employees in the system (active ones), independent of
      // program/project selection. Sorted by "Nachname Vorname (PersonalNr)".
      const allMitarbeiterOptions: MitarbeiterOption[] = mitarbeiterData
        .filter((m) => m.is_active !== false)
        .map((m) => ({
          id: m.id ?? m.personal_number,
          personalNumber: m.personal_number,
          firstName: m.first_name,
          lastName: m.last_name,
          displayName: `${m.last_name} ${m.first_name} (${m.personal_number})`,
        }))
        .sort((a, b) => a.displayName.localeCompare(b.displayName));
      setFilteredMitarbeiterList(allMitarbeiterOptions);

      // Select all (remaining) programs by default — for programmleiter
      // this is exactly the assigned program.
      if (allPrograms.length > 0) {
        setSelectedProgramIds(
          allPrograms
            .map((p) => p.id)
            .filter((id): id is string => id !== undefined)
        );
      }

      // Select all projects by default
      if (activeProjects.length > 0) {
        setSelectedProjectIds(
          activeProjects
            .map((p) => p.id)
            .filter((id): id is string => id !== undefined)
        );
      }
    } catch (error) {
      console.error("Fehler beim Laden der Daten:", error);
    }
  };

  // Sync project selection when program selection changes
  useEffect(() => {
    // When programs change, update project selection to include all filtered projects
    const filteredProjectIds = projects
      .filter((p) =>
        selectedProgramIds.length > 0
          ? selectedProgramIds.includes(p.program_id)
          : true
      )
      .map((p) => p.id)
      .filter((id): id is string => id !== undefined);
    
    // Set all filtered projects as selected
    setSelectedProjectIds(filteredProjectIds);
  }, [selectedProgramIds, projects]);

  // Filter projects based on selected programs (memoized for performance)
  const filteredProjects = useMemo(() => 
    projects.filter((p) =>
      selectedProgramIds.length > 0
        ? selectedProgramIds.includes(p.program_id)
        : true
    ), [projects, selectedProgramIds]
  );

  // ───────────────────────────────────────────────────────────────────────
  // Load active Basisplanungen whenever the program/project selection
  // changes. The dropdown only shows Basisplanungen whose (program,
  // project) match the current selection and which are still active.
  // We re-fetch via /api/basisplanungen (active-only by default) — the
  // server-side filter still scopes by program_id, so any Basisplanung
  // belonging to a deselected program is dropped automatically.
  //
  // We also prune the current `selectedBaselineIds` against the newly
  // fetched list so that the dropdown stays consistent when the user
  // narrows the program/project selection.
  // ───────────────────────────────────────────────────────────────────────
  const fetchBaselines = useCallback(async () => {
    if (selectedProgramIds.length === 0) {
      setBaselines([]);
      setSelectedBaselineIds((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    try {
      // If more than one program is selected, /api/basisplanungen only
      // accepts a single program_id. Fetch per-program in parallel and
      // merge the results.
      const lists = await Promise.all(
        selectedProgramIds.map((pid) =>
          fetchAPI<BaselineDTO[]>(
            `/api/basisplanungen?program_id=${pid}`,
            BaselineDTOArraySchema,
          ).catch(() => [] as BaselineDTO[]),
        ),
      );
      const merged = lists.flat();
      // Only keep Basisplanungen whose project is part of the currently
      // selected projects (or, when no specific project is selected, all
      // active projects in the selected programs).
      const activeProjectIds = new Set(
        filteredProjects
          .map((p) => p.id)
          .filter((id): id is string => id !== undefined),
      );
      const scoped = merged.filter(
        (b) =>
          b.is_active &&
          (!b.project_id || activeProjectIds.size === 0 || activeProjectIds.has(b.project_id)),
      );
      // Deduplicate by id (defensive — should not be needed, but cheap).
      const seen = new Set<string>();
      const deduped = scoped.filter((b) => {
        if (!b.id || seen.has(b.id)) return false;
        seen.add(b.id);
        return true;
      });
      setBaselines(deduped);
      setSelectedBaselineIds((prev) =>
        prev.filter((id) => deduped.some((b) => b.id === id)),
      );
    } catch (error) {
      console.error("Fehler beim Laden der Basisplanungen:", error);
      setBaselines([]);
      setSelectedBaselineIds((prev) => (prev.length === 0 ? prev : []));
    }
  }, [selectedProgramIds, filteredProjects]);

  useEffect(() => {
    void fetchBaselines();
  }, [fetchBaselines]);

  // ───────────────────────────────────────────────────────────────────────
  // Baseline options for the dropdown — only those matching the current
  // program/project selection, only active. Sorted by (programShortcut,
  // projectName, number) so identical numbers across projects stay
  // ordered predictably.
  // ───────────────────────────────────────────────────────────────────────
  const sortedBaselines = useMemo(() => {
    const projectById = new Map(
      projects
        .filter((p) => p.id)
        .map((p) => [p.id as string, p]),
    );
    const programById = new Map(
      programs
        .filter((p) => p.id)
        .map((p) => [p.id as string, p]),
    );
    return [...baselines].sort((a, b) => {
      const pa = programById.get(a.program_id ?? "");
      const pb = programById.get(b.program_id ?? "");
      const sa = pa?.program_shortcut ?? "";
      const sb = pb?.program_shortcut ?? "";
      if (sa !== sb) return sa.localeCompare(sb);
      const pja = projectById.get(a.project_id ?? "");
      const pjb = projectById.get(b.project_id ?? "");
      const na = pja?.name ?? "";
      const nb = pjb?.name ?? "";
      if (na !== nb) return na.localeCompare(nb);
      return (a.number ?? 0) - (b.number ?? 0);
    });
  }, [baselines, projects, programs]);

  // Format the dropdown label for a single Basisplanung, e.g.
  //   "KB - KP - Nr 3"  (Programmkürzel · Projekt · Nummer)
  // Plus the Baseline name in parens for human readability.
  const formatBaselineLabel = useCallback(
    (b: BaselineDTO): string => {
      const program = programs.find((p) => p.id === b.program_id);
      const project = projects.find((p) => p.id === b.project_id);
      const shortcut = program?.program_shortcut ?? "";
      const projectName = project?.name ?? "";
      const numberPart =
        b.number != null ? `Nr ${b.number}` : "";
      const base = [shortcut, projectName, numberPart]
        .filter((s) => s.length > 0)
        .join(" - ");
      return b.name ? `${base} (${b.name})` : base;
    },
    [programs, projects],
  );

  // Load filtered mitarbeiter list when program or project selection changes
  // Only load if "Personal" kostentyp is selected (mitarbeiter filter is not needed for Sachmittel only)
  // NOTE: The Mitarbeiter dropdown shows ALL employees in the system, regardless
  // of program/project selection (loaded once in loadData()). We only need to
  // make sure the currently selected employee is cleared when Personal is
  // deselected — that is handled by the separate effect below.

  // Toggle a single program in the selection
  const toggleProgram = (programId: string) => {
    setSelectedProgramIds((prev) => {
      if (prev.includes(programId)) {
        return prev.filter((id) => id !== programId);
      }
      return [...prev, programId];
    });
  };

  // Select/deselect all programs
  const toggleAllPrograms = () => {
    if (selectedProgramIds.length === programs.length) {
      setSelectedProgramIds([]);
    } else {
      setSelectedProgramIds(
        programs
          .map((p) => p.id)
          .filter((id): id is string => id !== undefined)
      );
    }
  };

  const isAllProgramsSelected =
    programs.length > 0 && selectedProgramIds.length === programs.length;

  // Display label for selected programs
  const programSelectionLabel = (): string => {
    if (selectedProgramIds.length === 0) return "Keine Auswahl";
    if (selectedProgramIds.length === programs.length) return "Alle Programme";
    if (selectedProgramIds.length === 1) {
      const prog = programs.find((p) => p.id === selectedProgramIds[0]);
      return prog?.name ?? "1 Programm";
    }
    return `${selectedProgramIds.length} Programme`;
  };

  // Toggle a single project in the selection
  const toggleProject = (projectId: string) => {
    setSelectedProjectIds((prev) => {
      if (prev.includes(projectId)) {
        return prev.filter((id) => id !== projectId);
      }
      return [...prev, projectId];
    });
  };

  // Select/deselect all filtered projects
  const toggleAllProjects = () => {
    const filteredIds = filteredProjects
      .map((p) => p.id)
      .filter((id): id is string => id !== undefined);
    
    const allSelected = filteredIds.every((id) => selectedProjectIds.includes(id));
    
    if (allSelected) {
      // Deselect all filtered projects
      setSelectedProjectIds((prev) => prev.filter((id) => !filteredIds.includes(id)));
    } else {
      // Select all filtered projects
      setSelectedProjectIds((prev) => {
        const newIds = new Set([...prev, ...filteredIds]);
        return Array.from(newIds);
      });
    }
  };

  const isAllProjectsSelected = 
    filteredProjects.length > 0 && 
    filteredProjects.every((p) => p.id && selectedProjectIds.includes(p.id));

  // Display label for selected projects
  const projectSelectionLabel = (): string => {
    const filteredSelectedIds = selectedProjectIds.filter((id) =>
      filteredProjects.some((p) => p.id === id)
    );
    if (filteredSelectedIds.length === 0) return "Keine Auswahl";
    if (filteredSelectedIds.length === filteredProjects.length) return "Alle Projekte";
    if (filteredSelectedIds.length === 1) {
      const proj = projects.find((p) => p.id === filteredSelectedIds[0]);
      return proj?.name ?? "1 Projekt";
    }
    return `${filteredSelectedIds.length} Projekte`;
  };

  // ───────────────────────────────────────────────────────────────────────
  // Baseline (Basisplanung) selection helpers — multi-select over the
  // currently visible (program × project scoped, active-only) Baseline-
  // optionen. Empty selection = "keine" = the legacy single-snapshot view.
  // ───────────────────────────────────────────────────────────────────────
  const toggleBaseline = (baselineId: string) => {
    setSelectedBaselineIds((prev) =>
      prev.includes(baselineId)
        ? prev.filter((id) => id !== baselineId)
        : [...prev, baselineId],
    );
  };

  const toggleAllBaselines = () => {
    const visibleIds = sortedBaselines
      .map((b) => b.id)
      .filter((id): id is string => id !== undefined);
    const allSelected =
      visibleIds.length > 0 &&
      visibleIds.every((id) => selectedBaselineIds.includes(id));
    if (allSelected) {
      setSelectedBaselineIds((prev) =>
        prev.filter((id) => !visibleIds.includes(id)),
      );
    } else {
      setSelectedBaselineIds((prev) => {
        const next = new Set([...prev, ...visibleIds]);
        return Array.from(next);
      });
    }
  };

  const isAllBaselinesSelected =
    sortedBaselines.length > 0 &&
    sortedBaselines.every(
      (b) => b.id && selectedBaselineIds.includes(b.id),
    );

  const baselineSelectionLabel = (): string => {
    if (selectedBaselineIds.length === 0) return "keine";
    if (sortedBaselines.length > 0 && isAllBaselinesSelected) {
      return `Alle (${selectedBaselineIds.length})`;
    }
    if (selectedBaselineIds.length === 1) {
      const b = baselines.find((x) => x.id === selectedBaselineIds[0]);
      return b ? formatBaselineLabel(b) : "1 Basisplanung";
    }
    return `${selectedBaselineIds.length} Basisplanungen`;
  };

  // Toggle a single Kostentyp
  const toggleKostentyp = (value: "Personal" | "Sachmittel") => {
    setSelectedKostentypen((prev) => {
      if (prev.includes(value)) {
        // Don't allow deselecting the last one
        if (prev.length === 1) return prev;
        return prev.filter((v) => v !== value);
      }
      return [...prev, value];
    });
  };

  // Select/deselect all Kostentypen
  const toggleAllKostentypen = () => {
    if (selectedKostentypen.length === KOSTENTYP_OPTIONS.length) {
      // Keep at least one selected
      setSelectedKostentypen(["Personal"]);
    } else {
      setSelectedKostentypen(KOSTENTYP_OPTIONS.map((o) => o.value));
    }
  };

  // Clear mitarbeiter selection when Personal is deselected
  useEffect(() => {
    if (!selectedKostentypen.includes("Personal") && selectedMitarbeiter) {
      setSelectedMitarbeiter("");
    }
  }, [selectedKostentypen, selectedMitarbeiter]);

  const isAllKostentypenSelected =
    selectedKostentypen.length === KOSTENTYP_OPTIONS.length;

  // Display label for selected Kostentypen
  const kostentypSelectionLabel = (): string => {
    if (selectedKostentypen.length === 0) return "Keine Auswahl";
    if (selectedKostentypen.length === KOSTENTYP_OPTIONS.length) return "Alle";
    return selectedKostentypen.join(", ");
  };

  // Mitarbeiter options for SearchableSelect - use filtered list based on program/project
  const mitarbeiterOptions = useMemo(() => {
    return filteredMitarbeiterList.map(m => m.displayName);
  }, [filteredMitarbeiterList]);

  // Build programId parameter for the API
  const buildProgramIdParam = useCallback((): string => {
    if (selectedProgramIds.length === programs.length && programs.length > 0) {
      return "__all__";
    }
    return selectedProgramIds.join(",");
  }, [selectedProgramIds, programs.length]);

  // Build projectId parameter for the API
  const buildProjectIdParam = useCallback((): string | null => {
    // Get only the project IDs that belong to selected programs
    const relevantProjectIds = selectedProjectIds.filter((id) =>
      filteredProjects.some((p) => p.id === id)
    );
    
    if (relevantProjectIds.length === 0) return null;
    if (relevantProjectIds.length === filteredProjects.length) return "__all__";
    return relevantProjectIds.join(",");
  }, [selectedProjectIds, filteredProjects]);

  // Build planungsversion parameter for the API - always Forecast
  const buildPlanungsversionParam = useCallback((): string => {
    return "Forecast";
  }, []);

  // Build kostentyp parameter for the API
  const buildKostentypParam = useCallback((): string => {
    if (selectedKostentypen.length === KOSTENTYP_OPTIONS.length) {
      return "all";
    }
    return selectedKostentypen.join(",");
  }, [selectedKostentypen]);

  // Build baselineIds parameter for the API. Empty selection = "keine"
  // means the API behaves as before (no baseline snapshot rows merged).
  const buildBaselineIdParam = useCallback((): string => {
    return selectedBaselineIds.join(",");
  }, [selectedBaselineIds]);

  const loadDataDump = useCallback(
    async (requestedPage = 1) => {
      if (selectedProgramIds.length === 0) return;

      // Cancel any in-flight request
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setDumpLoading(true);
      setDumpError(null);

      try {
        const params = new URLSearchParams({
          programId: buildProgramIdParam(),
          page: requestedPage.toString(),
          pageSize: pageSize.toString(),
        });

        const projectIdParam = buildProjectIdParam();
        if (projectIdParam && projectIdParam !== "__all__") {
          params.append("projectId", projectIdParam);
        }
        
        const planungsversionParam = buildPlanungsversionParam();
        if (planungsversionParam !== "all") {
          params.append("planungsversion", planungsversionParam);
        }
        
        const kostentypParam = buildKostentypParam();
        if (kostentypParam !== "all") {
          params.append("kostentyp", kostentypParam);
        }

        // Optional: Basisplanung-Snapshot-Filter. Empty selection = "keine"
        // → parameter omitted → API behaves like before (no extra rows).
        const baselineIdParam = buildBaselineIdParam();
        if (baselineIdParam) {
          params.append("baselineIds", baselineIdParam);
        }

        // Mitarbeiter filter - find the personal number from selected display name
        if (selectedMitarbeiter) {
          const mitarbeiter = filteredMitarbeiterList.find(m => m.displayName === selectedMitarbeiter);
          if (mitarbeiter) {
            params.append("mitarbeiter", mitarbeiter.personalNumber);
          }
        }
        
        // Date filters - already in ISO format
        if (dateFrom) {
          params.append("dateFrom", dateFrom);
        }
        if (dateTo) {
          params.append("dateTo", dateTo);
        }

        const response = await fetch(
          `/api/reports/data-dump?${params.toString()}`,
          { signal: controller.signal }
        );
        const data: PaginatedDataDumpResponse = await response.json();

        if (data.success) {
          // Filter out Sachmittel rows where kostenTotal is null, undefined, or 0
          // These are rows with no meaningful cost value (displayed as "-" or "0")
          const filteredData = data.data.filter((row: DataDumpRow) => {
            // Keep all Personal rows
            if (row.kostentyp === "Personal") return true;
            // For Sachmittel, only keep rows with a valid non-zero kostenTotal value
            return row.kostenTotal !== null && row.kostenTotal !== undefined && row.kostenTotal !== 0;
          });
          
          setDumpData(filteredData);
          setDumpMeta(data.meta);
          setCurrentPage(data.meta.page);
          // Use totalRows from server meta data to keep Export-Button and green card in sync
          setTotalRows(data.meta.totalRows);
          setTotalPages(data.meta.totalPages);
        } else {
          setDumpError(data.error || "Unbekannter Fehler");
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setDumpError(
          error instanceof Error ? error.message : "Fehler beim Laden"
        );
      }

      setDumpLoading(false);
    },
    [
      selectedProgramIds,
      buildProgramIdParam,
      buildProjectIdParam,
      buildPlanungsversionParam,
      buildKostentypParam,
      buildBaselineIdParam,
      selectedMitarbeiter,
      filteredMitarbeiterList,
      dateFrom,
      dateTo,
      pageSize,
    ]
  );

  // Navigate to a specific page (server-side)
  const goToPage = useCallback(
    (page: number) => {
      const clampedPage = Math.max(1, Math.min(page, totalPages));
      loadDataDump(clampedPage);
    },
    [loadDataDump, totalPages]
  );

  const downloadDataDump = async (formatType: "xlsx") => {
    if (selectedProgramIds.length === 0) return;

    setExportLoading(true);
    setDumpError(null);

    try {
      const params = new URLSearchParams({
        programId: buildProgramIdParam(),
        format: formatType,
      });

      const projectIdParam = buildProjectIdParam();
      if (projectIdParam && projectIdParam !== "__all__") {
        params.append("projectId", projectIdParam);
      }
      
      const planungsversionParam = buildPlanungsversionParam();
      if (planungsversionParam !== "all") {
        params.append("planungsversion", planungsversionParam);
      }
      
      const kostentypParam = buildKostentypParam();
      if (kostentypParam !== "all") {
        params.append("kostentyp", kostentypParam);
      }

      // Optional: Basisplanung-Snapshot-Filter. Empty selection = "keine"
      // → parameter omitted → XLSX export contains only the live rows.
      const baselineIdParam = buildBaselineIdParam();
      if (baselineIdParam) {
        params.append("baselineIds", baselineIdParam);
      }

      // Mitarbeiter filter
      if (selectedMitarbeiter) {
        const mitarbeiter = filteredMitarbeiterList.find(m => m.displayName === selectedMitarbeiter);
        if (mitarbeiter) {
          params.append("mitarbeiter", mitarbeiter.personalNumber);
        }
      }
      
      // Date filters - already in ISO format
      if (dateFrom) params.append("dateFrom", dateFrom);
      if (dateTo) params.append("dateTo", dateTo);

      // Use fetch with blob for large file downloads instead of window.open
      // This provides better error handling and avoids timeout issues
      const response = await fetch(`/api/reports/data-dump?${params.toString()}`);
      
      if (!response.ok) {
        // Try to parse error message from JSON response
        const contentType = response.headers.get("content-type");
        if (contentType && contentType.includes("application/json")) {
          const errorData = await response.json();
          throw new Error(errorData.error || `HTTP ${response.status}: ${response.statusText}`);
        }
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      
      // Get the blob from the response
      const blob = await response.blob();
      
      // Extract filename from Content-Disposition header if available
      const contentDisposition = response.headers.get("content-disposition");
      let filename = `KPFS_Data-Dump_${new Date().toISOString().slice(0, 10).replace(/-/g, "")}.xlsx`;
      if (contentDisposition) {
        const filenameMatch = contentDisposition.match(/filename="?([^";\n]+)"?/);
        if (filenameMatch && filenameMatch[1]) {
          filename = filenameMatch[1];
        }
      }
      
      // Create a download link and trigger it
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      
      // Cleanup
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Export error:", error);
      setDumpError(
        error instanceof Error 
          ? `Export fehlgeschlagen: ${error.message}`
          : "Export fehlgeschlagen: Unbekannter Fehler"
      );
    } finally {
      setExportLoading(false);
    }
  };

  const formatCellValue = (
    value: string | number | null | undefined
  ): string => {
    if (value === null || value === undefined) return "-";
    if (typeof value === "number") {
      if (Number.isInteger(value)) return value.toString();
      return value.toLocaleString("de-CH", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    }
    return value;
  };

  const formatNumber = (n: number): string => {
    return n.toLocaleString("de-CH");
  };

  return (
    <div className="space-y-6">
        {/* Export Settings */}
        <Card className="glass-effect">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5" />
              Export-Einstellungen
            </CardTitle>
            <CardDescription>
              Die Struktur entspricht dem Standard-KPFS-Datenformat mit 33
              Spalten. Wählen Sie einzelne oder alle Programme aus.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* First row: Program, Project, Kostentyp */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Multi-Program Selector */}
              <div className="space-y-2">
                <Label>
                  Programme *{" "}
                  <span className="text-xs text-gray-500">
                    ({selectedProgramIds.length}/{programs.length})
                  </span>
                </Label>
                <Popover
                  open={isProgramLocked ? false : programPopoverOpen}
                  onOpenChange={isProgramLocked ? () => {} : setProgramPopoverOpen}
                >
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      aria-expanded={programPopoverOpen}
                      className="w-full justify-between text-left font-normal h-9"
                      disabled={isProgramLocked}
                    >
                      <span className="truncate">
                        {programSelectionLabel()}
                      </span>
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[300px] p-0" align="start">
                    <div className="p-2 border-b">
                      <button
                        type="button"
                        className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-gray-100 transition-colors"
                        onClick={toggleAllPrograms}
                      >
                        <Checkbox
                          checked={isAllProgramsSelected}
                          className="pointer-events-none"
                        />
                        <span className="font-medium">
                          Alle Programme auswählen
                        </span>
                        {isAllProgramsSelected && (
                          <Check className="ml-auto h-4 w-4 text-primary" />
                        )}
                      </button>
                    </div>
                    <div className="max-h-[300px] overflow-y-auto p-1">
                      {programs.map((program) => {
                        const isSelected = selectedProgramIds.includes(
                          program.id!
                        );
                        return (
                          <button
                            type="button"
                            key={program.id}
                            className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-gray-100 transition-colors"
                            onClick={() => toggleProgram(program.id!)}
                          >
                            <Checkbox
                              checked={isSelected}
                              className="pointer-events-none"
                            />
                            <span className="truncate">{program.name}</span>
                            <Badge
                              variant="outline"
                              className="ml-auto text-xs shrink-0"
                            >
                              {program.program_shortcut}
                            </Badge>
                          </button>
                        );
                      })}
                    </div>
                    {selectedProgramIds.length > 0 && (
                      <div className="p-2 border-t text-xs text-gray-500 text-center">
                        {selectedProgramIds.length} von {programs.length}{" "}
                        ausgewählt
                      </div>
                    )}
                  </PopoverContent>
                </Popover>
              </div>

              {/* Multi-Project Selector */}
              <div className="space-y-2">
                <Label>
                  Projekt{" "}
                  <span className="text-xs text-gray-500">
                    ({selectedProjectIds.filter(id => filteredProjects.some(p => p.id === id)).length}/{filteredProjects.length})
                  </span>
                </Label>
                <Popover
                  open={projectPopoverOpen}
                  onOpenChange={setProjectPopoverOpen}
                >
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      aria-expanded={projectPopoverOpen}
                      className="w-full justify-between text-left font-normal h-9"
                    >
                      <span className="truncate">
                        {projectSelectionLabel()}
                      </span>
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[300px] p-0" align="start">
                    <div className="p-2 border-b">
                      <button
                        type="button"
                        className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-gray-100 transition-colors"
                        onClick={toggleAllProjects}
                      >
                        <Checkbox
                          checked={isAllProjectsSelected}
                          className="pointer-events-none"
                        />
                        <span className="font-medium">
                          Alle Projekte auswählen
                        </span>
                        {isAllProjectsSelected && (
                          <Check className="ml-auto h-4 w-4 text-primary" />
                        )}
                      </button>
                    </div>
                    <div className="max-h-[300px] overflow-y-auto p-1">
                      {filteredProjects.map((project) => {
                        const isSelected = selectedProjectIds.includes(
                          project.id!
                        );
                        return (
                          <button
                            type="button"
                            key={project.id}
                            className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-gray-100 transition-colors"
                            onClick={() => toggleProject(project.id!)}
                          >
                            <Checkbox
                              checked={isSelected}
                              className="pointer-events-none"
                            />
                            <span className="truncate">{project.name}</span>
                          </button>
                        );
                      })}
                      {filteredProjects.length === 0 && (
                        <div className="px-2 py-4 text-sm text-gray-500 text-center">
                          Keine Projekte verfügbar
                        </div>
                      )}
                    </div>
                    {selectedProjectIds.filter(id => filteredProjects.some(p => p.id === id)).length > 0 && (
                      <div className="p-2 border-t text-xs text-gray-500 text-center">
                        {selectedProjectIds.filter(id => filteredProjects.some(p => p.id === id)).length} von {filteredProjects.length}{" "}
                        ausgewählt
                      </div>
                    )}
                  </PopoverContent>
                </Popover>
              </div>

              {/* Multi-Kostentyp Selector */}
              <div className="space-y-2">
                <Label>
                  Kostentyp{" "}
                  <span className="text-xs text-gray-500">
                    ({selectedKostentypen.length}/{KOSTENTYP_OPTIONS.length})
                  </span>
                </Label>
                <Popover
                  open={kostentypPopoverOpen}
                  onOpenChange={setKostentypPopoverOpen}
                >
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      aria-expanded={kostentypPopoverOpen}
                      className="w-full justify-between text-left font-normal h-9"
                    >
                      <span className="truncate">
                        {kostentypSelectionLabel()}
                      </span>
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[200px] p-0" align="start">
                    <div className="p-2 border-b">
                      <button
                        type="button"
                        className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-gray-100 transition-colors"
                        onClick={toggleAllKostentypen}
                      >
                        <Checkbox
                          checked={isAllKostentypenSelected}
                          className="pointer-events-none"
                        />
                        <span className="font-medium">
                          Alle auswählen
                        </span>
                        {isAllKostentypenSelected && (
                          <Check className="ml-auto h-4 w-4 text-primary" />
                        )}
                      </button>
                    </div>
                    <div className="p-1">
                      {KOSTENTYP_OPTIONS.map((option) => {
                        const isSelected = selectedKostentypen.includes(option.value);
                        return (
                          <button
                            type="button"
                            key={option.value}
                            className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-gray-100 transition-colors"
                            onClick={() => toggleKostentyp(option.value)}
                          >
                            <Checkbox
                              checked={isSelected}
                              className="pointer-events-none"
                            />
                            <span>{option.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            </div>

            {/* Second row: Mitarbeiter (auto-width), Date filters (fixed width),
                Basisplanung (optional, to the right of Datum bis and under Kostentyp) */}
            <div className="flex flex-wrap gap-4">
              {/* Mitarbeiter Filter - only show when Personal is selected */}
              {selectedKostentypen.includes("Personal") && (
                <div className="flex flex-col gap-2">
                  <Label>Mitarbeiter</Label>
                  <SearchableSelect
                    options={mitarbeiterOptions}
                    value={selectedMitarbeiter}
                    onChange={setSelectedMitarbeiter}
                    placeholder="Alle"
                    searchPlaceholder="Mitarbeiter suchen..."
                    emptyText="Kein Mitarbeiter gefunden."
                    autoWidth
                  />
                </div>
              )}

              {/* Date Filters - fixed width */}
              <div className="flex flex-col gap-2">
                <Label>Datum von</Label>
                <Input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="h-9 w-[160px]"
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label>Datum bis</Label>
                <Input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="h-9 w-[160px]"
                />
              </div>

              {/* Basisplanung Multi-Select (optional).
                  Default = "keine" (empty selection). When at least one
                  Basisplanung is selected, the data-dump is extended with
                  that Basisplanung's frozen snapshot rows so users can
                  compare the current planning against historical baselines.
                  Only active Basisplanungen matching the current program
                  and project selection are shown. */}
              <div className="flex flex-col gap-2">
                <Label>
                  Basisplanung{" "}
                  <span className="text-xs text-gray-500">
                    ({selectedBaselineIds.length}/{sortedBaselines.length})
                  </span>
                </Label>
                <Popover
                  open={baselinePopoverOpen}
                  onOpenChange={setBaselinePopoverOpen}
                >
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      aria-expanded={baselinePopoverOpen}
                      className="w-full justify-between text-left font-normal h-9 sm:w-[360px]"
                      disabled={sortedBaselines.length === 0}
                      title={
                        sortedBaselines.length === 0
                          ? "Keine aktiven Basisplanungen für die aktuelle Auswahl"
                          : undefined
                      }
                    >
                      <span className="truncate">{baselineSelectionLabel()}</span>
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[420px] p-0" align="start">
                    <div className="p-2 border-b">
                      <button
                        type="button"
                        className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-gray-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        onClick={toggleAllBaselines}
                        disabled={sortedBaselines.length === 0}
                      >
                        <Checkbox
                          checked={isAllBaselinesSelected}
                          className="pointer-events-none"
                        />
                        <span className="font-medium">
                          Alle auswählen
                        </span>
                        {isAllBaselinesSelected && (
                          <Check className="ml-auto h-4 w-4 text-primary" />
                        )}
                      </button>
                    </div>
                    <div className="max-h-[300px] overflow-y-auto p-1">
                      {sortedBaselines.length === 0 ? (
                        <div className="px-2 py-4 text-sm text-gray-500 text-center">
                          Keine aktiven Basisplanungen verfügbar
                        </div>
                      ) : (
                        sortedBaselines.map((b) => {
                          const isSelected = b.id
                            ? selectedBaselineIds.includes(b.id)
                            : false;
                          return (
                            <button
                              type="button"
                              key={b.id}
                              className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-gray-100 transition-colors"
                              onClick={() => {
                                if (b.id) toggleBaseline(b.id);
                              }}
                            >
                              <Checkbox
                                checked={isSelected}
                                className="pointer-events-none"
                              />
                              <span className="truncate">
                                {formatBaselineLabel(b)}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                    {selectedBaselineIds.length > 0 && (
                      <div className="p-2 border-t text-xs text-gray-500 text-center">
                        {selectedBaselineIds.length} von{" "}
                        {sortedBaselines.length} ausgewählt
                      </div>
                    )}
                  </PopoverContent>
                </Popover>
              </div>
            </div>

            <div className="flex gap-4 pt-2">
              <Button
                onClick={() => loadDataDump(1)}
                disabled={selectedProgramIds.length === 0 || dumpLoading}
              >
                {dumpLoading ? (
                  <RefreshCw className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Database className="w-4 h-4 mr-2" />
                )}
                Daten laden
              </Button>
              <Button
                variant="outline"
                onClick={() => downloadDataDump("xlsx")}
                disabled={
                  selectedProgramIds.length === 0 ||
                  totalRows === 0 ||
                  exportLoading
                }
              >
                {exportLoading ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-4 h-4 mr-2" />
                )}
                Als XLSX exportieren
                {totalRows > 0 && (
                  <span className="ml-1 text-xs text-gray-500">
                    ({formatNumber(totalRows)} Zeilen)
                  </span>
                )}
              </Button>
            </div>

            {dumpError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
                {dumpError}
              </div>
            )}

            {dumpMeta && (
              <div className="p-3 bg-green-50 border border-green-200 rounded-lg">
                <div className="flex items-center justify-between">
                  <div className="text-sm text-green-700">
                    <strong>{formatNumber(dumpMeta.totalRows)}</strong>{" "}
                    Datensätze geladen
                    {dumpMeta.programName && (
                      <span> • Programm: {dumpMeta.programName}</span>
                    )}
                    {dumpMeta.projectName && (
                      <span> • Projekt: {dumpMeta.projectName}</span>
                    )}
                  </div>
                  <div className="text-xs text-green-600">
                    Generiert:{" "}
                    {format(
                      new Date(dumpMeta.generatedAt),
                      "dd.MM.yyyy HH:mm",
                      { locale: de }
                    )}
                  </div>
                </div>
                {dumpMeta.totalRows > 1000 && (
                  <div className="mt-1 text-xs text-green-600">
                    Vorschau zeigt Seite {dumpMeta.page} von{" "}
                    {formatNumber(dumpMeta.totalPages)} (je {dumpMeta.pageSize}{" "}
                    Zeilen). Der XLSX-Export enthält alle{" "}
                    {formatNumber(dumpMeta.totalRows)} Zeilen.
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Data Table with Server-side Pagination */}
        {dumpData.length > 0 && (
          <Card className="glass-effect">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-lg">
                  Datenvorschau
                  <span className="ml-2 text-sm font-normal text-gray-500">
                    (Zeilen{" "}
                    {formatNumber((currentPage - 1) * pageSize + 1)}–
                    {formatNumber(
                      Math.min(currentPage * pageSize, totalRows)
                    )}{" "}
                    von {formatNumber(totalRows)})
                  </span>
                </CardTitle>
                <div className="flex items-center gap-1">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => goToPage(1)}
                    disabled={currentPage === 1 || dumpLoading}
                    title="Erste Seite"
                  >
                    <ChevronsLeft className="w-4 h-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => goToPage(currentPage - 1)}
                    disabled={currentPage === 1 || dumpLoading}
                    title="Vorherige Seite"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </Button>
                  <span className="text-sm px-2 min-w-[100px] text-center">
                    {dumpLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin inline" />
                    ) : (
                      <>
                        Seite {currentPage} von {formatNumber(totalPages)}
                      </>
                    )}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => goToPage(currentPage + 1)}
                    disabled={currentPage === totalPages || dumpLoading}
                    title="Nächste Seite"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => goToPage(totalPages)}
                    disabled={currentPage === totalPages || dumpLoading}
                    title="Letzte Seite"
                  >
                    <ChevronsRight className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div 
                className="overflow-auto border border-gray-200 rounded-md"
                style={{ maxHeight: "550px" }}
              >
                <table className="w-full caption-bottom text-sm">
                  <thead className="[&_tr]:border-b sticky top-0 z-10 bg-muted shadow-[0_2px_6px_-1px_rgba(0,0,0,0.12)]">
                    <tr>
                      {DUMP_COLUMN_ORDER.map((col) => (
                        <th 
                          key={col} 
                          className="h-10 px-4 text-left align-middle font-medium text-muted-foreground whitespace-nowrap text-xs min-w-[100px] bg-muted"
                        >
                          {DUMP_COLUMN_HEADERS[col]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="[&_tr:last-child]:border-0">
                    {dumpData.map((row, index) => (
                      <tr key={index} className={cn("border-b transition-colors hover:bg-muted/50", index % 2 === 0 ? "bg-white" : "bg-slate-50/50")}>
                        {DUMP_COLUMN_ORDER.map((col) => (
                          <td key={col} className="p-4 align-middle whitespace-nowrap text-xs min-w-[100px]">
                            {col === "kostentyp" ? (
                              <Badge
                                variant={row[col] === "Personal" ? "default" : "secondary"}
                                className="text-xs"
                              >
                                {row[col]}
                              </Badge>
                            ) : col === "personaltyp" ? (
                              row[col] === "-" ? (
                                <span>-</span>
                              ) : (
                                <Badge
                                  variant={row[col] === "Generisch" ? "outline" : "secondary"}
                                  className="text-xs"
                                >
                                  {row[col]}
                                </Badge>
                              )
                            ) : col === "planungsversion" ? (
                              // The "Aktuelle Planung" rows (formerly labelled
                              // "Forecast") get an outline badge so they stand
                              // out from the basisplanung snapshots, which
                              // use the default badge style.
                              <Badge
                                variant={
                                  row[col] === "Aktuelle Planung"
                                    ? "outline"
                                    : "secondary"
                                }
                                className="text-xs"
                              >
                                {row[col]}
                              </Badge>
                            ) : (
                              formatCellValue(row[col])
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Documentation Section */}
        <Card className="glass-effect">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Info className="w-5 h-5" />
              Dokumentation
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div>
              <h4 className="font-medium mb-3">Spaltenstruktur (34 Spalten)</h4>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Spalte</TableHead>
                      <TableHead>Datentyp</TableHead>
                      <TableHead>Beschreibung</TableHead>
                      <TableHead>Datenquelle</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {FIELD_DESCRIPTIONS.map((field) => (
                      <TableRow key={field.field}>
                        <TableCell className="text-sm">
                          {field.columnName}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-xs">
                            {field.dataType === "Auswahl" ? "Enum" : field.dataType}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm">
                          {field.description}
                        </TableCell>
                        <TableCell className="text-xs text-gray-500">
                          {field.source}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              <div className="p-4 bg-green-50 rounded-lg border border-green-200">
                <h5 className="font-medium text-green-900 mb-2">
                  Personal-Kosten (grüne Felder)
                </h5>
                <p className="text-sm text-green-700 mb-3">
                  {DATA_SOURCES.personal.description}
                </p>
                <ul className="text-xs text-green-600 space-y-1">
                  {DATA_SOURCES.personal.tables.map((table, i) => (
                    <li key={i}>• {table}</li>
                  ))}
                </ul>
                <div className="mt-3 pt-3 border-t border-green-200">
                  <p className="text-xs text-green-700">
                    <strong>Felder:</strong> Name, Personalnummer, Anstellung,
                    EL/FL, Rolle, Einsatzprofil, Kostenstelle, Stunden,
                    Kostensatz
                  </p>
                </div>
              </div>
              <div className="p-4 bg-blue-50 rounded-lg border border-blue-200">
                <h5 className="font-medium text-blue-900 mb-2">
                  Sachmittel-Kosten (blaue Felder)
                </h5>
                <p className="text-sm text-blue-700 mb-3">
                  {DATA_SOURCES.sachmittel.description}
                </p>
                <ul className="text-xs text-blue-600 space-y-1">
                  {DATA_SOURCES.sachmittel.tables.map((table, i) => (
                    <li key={i}>• {table}</li>
                  ))}
                </ul>
                <div className="mt-3 pt-3 border-t border-blue-200">
                  <p className="text-xs text-blue-700">
                    <strong>Felder:</strong> Name/Thema, Kostentyp, Kostenart,
                    Lieferant, Kostenträger, Epic, PSP, Sachmittelstatus
                  </p>
                </div>
              </div>
            </div>

            <div className="p-4 bg-gray-50 rounded-lg border border-gray-200">
              <h5 className="font-medium mb-3">Berechnungslogik</h5>
              <div className="grid md:grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="font-medium text-gray-700">Personal-Kosten (Ist):</p>
                  <ul className="text-gray-600 space-y-1">
                    <li>• Stunden (Ist) = Summe der gebuchten ActualHours</li>
                    <li>• Kostensatz = Tarif aus KostenstellenTarif für das Jahr</li>
                    <li>• Kosten (Ist) = Stunden (Ist) × Kostensatz</li>
                    <li>• EL/FL = Eigenleistung (intern) / Fremdleistung (extern)</li>
                  </ul>
                  <p className="font-medium text-gray-700 mt-3">Personal-Kosten (Plan):</p>
                  <ul className="text-gray-600 space-y-1">
                    <li>• Stunden (Plan) = Arbeitsstunden pro Tag × Anwesenheitsfaktor</li>
                    <li>• Werte kommen aus den Programmeinstellungen</li>
                    <li>• Pro Arbeitstag innerhalb eines Sprints ein Eintrag</li>
                    <li>• <strong>Wichtig:</strong> Tage mit Ist-Daten haben keine Plan-Werte</li>
                  </ul>
                </div>
                <div>
                  <p className="font-medium text-gray-700">Sachmittel-Kosten:</p>
                  <ul className="text-gray-600 space-y-1">
                    <li>• Kosten (Plan) = CostPlan.amount bei Status &quot;planned&quot;</li>
                    <li>• Kosten (Ist) = CostPlan.amount bei Status &quot;accrued&quot; oder &quot;invoiced&quot;</li>
                    <li>• Status: Plan → Abgrenzung → Rechnung</li>
                    <li>• Keine Stunden bei Sachmitteln</li>
                  </ul>
                  <p className="font-medium text-gray-700 mt-3">Kosten (Total):</p>
                  <ul className="text-gray-600 space-y-1">
                    <li>• Priorität: Kosten (Ist) wenn vorhanden</li>
                    <li>• Sonst: Kosten (Plan)</li>
                  </ul>
                </div>
              </div>
              <div className="mt-4 pt-4 border-t border-gray-200">
                <p className="font-medium text-gray-700 mb-2">Datenquelle:</p>
                <div className="text-sm text-gray-600">
                  <strong>Aktuelle Planung:</strong> Aktueller Stand mit Ist-Werten aus den Ist-Daten (ActualHours) und Plan-Werten aus der Personalplanung (ResourcePlan) für jeden Arbeitstag im Sprint-Zeitfenster. Zusätzlich können aktive Basisplanungen ausgewählt werden, deren Snapshot-Zeilen in den Dump integriert werden, sodass Aktuelle Planung und Basisplanung direkt verglichen werden können. Die Sortierung erfolgt nach Datum (Jahr, Monat, Tag).
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
    </div>
  );
}
