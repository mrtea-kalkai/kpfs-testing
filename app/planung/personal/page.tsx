"use client";

import React, { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from "react";
import { z } from "zod";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { MitarbeiterCombobox } from "@/components/ui/mitarbeiter-combobox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Save, Plus, Trash2, Power, PowerOff, Calendar, Check, X, BarChart3, Percent, Clock, Edit, MoreVertical, Users, Info, Copy, Loader2, AlertTriangle, RefreshCw } from "lucide-react";
import { differenceInDays, addDays, isWeekend, format } from "date-fns";
import { toast } from "sonner";
import { fetchAPI } from "@/lib/api";
import { getSharedFilters, setSharedFilters, getRessourcenplanungFilters, setRessourcenplanungFilters } from "@/lib/session-filters";
import { useOptionalUnsavedChanges } from "@/hooks/use-unsaved-changes";
import {
  ProgramDTO,
  ProgramDTOArraySchema,
  ProjectDTO,
  ProjectDTOArraySchema,
  TeamDTO,
  TeamDTOArraySchema,
  CostRateDTO,
  CostRateDTOArraySchema,
  StandardCostProfileDTO,
  StandardCostProfileDTOArraySchema,
  ProgramIncrementDTO,
  ProgramIncrementDTOArraySchema,
  SprintDTO,
  SprintDTOArraySchema,
  ResourcePlanDTOArraySchema,
  MitarbeiterDTO,
  MitarbeiterDTOArraySchema,
  TeamCostRateAssignmentDTO,
  TeamCostRateAssignmentDTOArraySchema,
  UserDTO,
  UserDTOSchema,
  ActualHourDTO,
  ActualHourDTOArraySchema,
  StandardCalendarEntryDTO,
  StandardCalendarEntryDTOArraySchema,
  ResolvedAbsenceDTO,
  ResolvedAbsenceDTOArraySchema,
  EpicDTO,
  EpicDTOArraySchema,
} from "@/lib/types";
import { usePermissions } from "@/hooks/use-permissions";
import { computeCapacityDeduction, filterAbsencesForEmployee } from "@/lib/absence-capacity";

const DAILY_HOURS_CONSTANT = 8.3;

interface PeriodData {
  id?: string; // Resource plan ID
  utilization: number;
  costs: number;
  is_aggregated?: boolean;
}

interface RowData {
  project_id: string;
  team_id: string;
  mitarbeiter_id: string | null;
  cost_center: string;
  cost_rate_id: string;
  standard_cost_profile_id: string | null;
  fte_type: string | null;
  pis: Record<string, PeriodData>;
  sprints: Record<string, PeriodData>;
  is_active: boolean;
  isConfirmed?: boolean;
  row_group_id: string | null;
}

interface DraftRow extends RowData {
  id: string;
}

export default function Ressourcenplanung() {

  // Hook for tracking unsaved changes
  const { setHasUnsavedChanges } = useOptionalUnsavedChanges();

  // Program-scope lock for programmleiter
  const {
    isProgramLocked,
    assignedProgramId,
    isLoading: permissionsLoading,
    canWrite,
  } = usePermissions();
  const canWritePersonal = canWrite("planung.personal");

  // Einheitlicher z-index für alle sticky Spalten
  const STICKY_Z_INDEX = 35;

  // CSS classes for editable/non-editable form fields
  const EDITABLE_FIELD_CLASS = "bg-white border-gray-300";
  const DISABLED_FIELD_CLASS = "bg-yellow-50 border-yellow-300";

  // Default-Breiten für sticky Spalten (Fallback bevor gemessen wurde)
  const STICKY_DEFAULT_WIDTHS = useMemo(() => ({
    aktion: 72,
    projekt: 120,
    team: 100,
    rolle: 140,
    mitarbeiter: 140,
  }), []);

  type StickyColumnKey = "aktion" | "projekt" | "team" | "rolle" | "mitarbeiter";

  // Refs auf die aktuellen sticky Header-Zellen (werden über callback refs gesetzt)
  const stickyHeaderCellsRef = useRef<Record<StickyColumnKey, HTMLTableCellElement | null>>({
    aktion: null,
    projekt: null,
    team: null,
    rolle: null,
    mitarbeiter: null,
  });

  // Container der Tabelle - wird beobachtet, damit jede DOM-Änderung (Zeilen
  // hinzufügen/entfernen, Inhalte ändern) eine Neuberechnung anstösst.
  const tableScrollContainerRef = useRef<HTMLDivElement | null>(null);

  // ResizeObserver - wird wiederverwendet und bei Ref-Wechsel neu verbunden
  const stickyResizeObserverRef = useRef<ResizeObserver | null>(null);

  // State für berechnete Spaltenbreiten
  const [stickyColumnWidths, setStickyColumnWidths] = useState(STICKY_DEFAULT_WIDTHS);

  // Berechne Spaltenpositionen basierend auf tatsächlichen Breiten
  // Reihenfolge: Aktion -> Projekt -> Team -> Rolle -> Mitarbeiter
  const stickyColumnPositions = useMemo(() => ({
    aktion: 0,
    projekt: stickyColumnWidths.aktion,
    team: stickyColumnWidths.aktion + stickyColumnWidths.projekt,
    rolle: stickyColumnWidths.aktion + stickyColumnWidths.projekt + stickyColumnWidths.team,
    mitarbeiter: stickyColumnWidths.aktion + stickyColumnWidths.projekt + stickyColumnWidths.team + stickyColumnWidths.rolle,
  }), [stickyColumnWidths]);

  const stickyHead = (isLast = false) =>
    `sticky top-0 bg-slate-50 ${isLast ? "shadow-[2px_0_0_rgba(15,23,42,0.10)]" : ""
    }`;

  const stickyCell = (rowBgClass: string, isLast = false) =>
    `sticky ${rowBgClass} ${isLast ? "shadow-[2px_0_0_rgba(15,23,42,0.10)]" : ""
    }`;

  const RES_SESSION_KEY = 'ressourcenplanung_filters';

  const getResSessionFilters = (): { program?: string; project?: string; hideEmpty?: boolean; showInactive?: boolean } => {
    if (typeof window === 'undefined') return {};
    try {
      const stored = sessionStorage.getItem(RES_SESSION_KEY);
      return stored ? JSON.parse(stored) : {};
    } catch {
      return {};
    }
  };

  const [programs, setPrograms] = useState<ProgramDTO[]>([]);
  const [programFilter, setProgramFilter] = useState<string | null>(null);
  const [selectedProgram, setSelectedProgram] = useState<ProgramDTO | null>(null);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [allRoles, setAllRoles] = useState<StandardCostProfileDTO[]>([]);
  const [teams, setTeams] = useState<TeamDTO[]>([]);
  const [sprints, setSprints] = useState<SprintDTO[]>([]);
  const [pis, setPis] = useState<ProgramIncrementDTO[]>([]);
  const [costRates, setCostRates] = useState<CostRateDTO[]>([]);
  const [teamCostRateAssignments, setTeamCostRateAssignments] = useState<TeamCostRateAssignmentDTO[]>([]);
  const [kostenstellenTarife, setKostenstellenTarife] = useState<any[]>([]);
  const [serviceTypeMappings, setServiceTypeMappings] = useState<any[]>([]);
  const [allMitarbeiter, setAllMitarbeiter] = useState<MitarbeiterDTO[]>([]);
  const [actualHours, setActualHours] = useState<ActualHourDTO[]>([]);
  // Epics are needed to resolve the project a given Ist-Datensatz (actual hour)
  // belongs to. The link is indirect: actualHour.psp_element ("Allg. Empfänger")
  // matches an Epic's psp_elements[], which in turn carries the project_id.
  const [epics, setEpics] = useState<EpicDTO[]>([]);
  // Standard calendar entries (Feiertage + Abwesenheiten) and approved
  // employee absences are loaded once and fed into the capacity / cost
  // calculation of the personnel planning.
  const [standardCalendarEntries, setStandardCalendarEntries] = useState<StandardCalendarEntryDTO[]>([]);
  const [approvedAbsences, setApprovedAbsences] = useState<ResolvedAbsenceDTO[]>([]);
  const [planningData, setPlanningData] = useState<Record<string, RowData>>({});
  const [draftRows, setDraftRows] = useState<DraftRow[]>([]);
  const [editingRows, setEditingRows] = useState<Set<string>>(new Set());
  // Keys of existing (already saved) rows that the user has modified since the
  // last save. Used to report an accurate count of "new + edited" rows in the
  // success toast, instead of the total number of generated DB records.
  const [modifiedRowKeys, setModifiedRowKeys] = useState<Set<string>>(new Set());
  const [originalDataForEdit, setOriginalDataForEdit] = useState<Record<string, RowData>>({});
  const [rowDeletability, setRowDeletability] = useState<Record<string, boolean>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isDataReady, setIsDataReady] = useState(false);
  const [filterProject, setFilterProject] = useState(() => {
    const shared = getSharedFilters();
    return shared.project ?? "all";
  });
  const [hideEmptyRows, setHideEmptyRows] = useState(() => {
    const local = getRessourcenplanungFilters();
    return local.hideEmpty ?? false;
  });
  const [showInactiveRows, setShowInactiveRows] = useState(() => {
    const local = getRessourcenplanungFilters();
    return local.showInactive ?? false;
  });
  const [allowPastEditing, setAllowPastEditing] = useState(() => {
    const local = getRessourcenplanungFilters();
    return local.allowPastEditing ?? false;
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"pi" | "sprint">("pi");
  const [inputMode, setInputMode] = useState<"percent" | "hours">("percent");
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [selectedDetailPiId, setSelectedDetailPiId] = useState<string | null>(null);
  const [showPiSelectDialog, setShowPiSelectDialog] = useState(false);
  
  // Delete confirmation dialog state
  const [deleteConfirmDialog, setDeleteConfirmDialog] = useState<{
    open: boolean;
    rowId: string | null;
    rowDescription: string;
  }>({ open: false, rowId: null, rowDescription: "" });

  // Track unsaved changes - only track actual user modifications, not data loading
  // We use a simple flag approach: mark as dirty when user makes changes, clear on save/load
  const [hasUserModifications, setHasUserModifications] = useState(false);
  
  // State for program change confirmation dialog
  const [showProgramChangeWarning, setShowProgramChangeWarning] = useState(false);
  const [pendingProgramChange, setPendingProgramChange] = useState<string | null>(null);

  // State for incomplete draft rows warning dialog (when "Planung speichern" is clicked
  // and one or more draft rows are not confirmed / cannot be saved yet)
  const [showIncompleteRowsWarning, setShowIncompleteRowsWarning] = useState(false);
  const [incompleteRowsCount, setIncompleteRowsCount] = useState(0);

  // Check if there are actual unsaved changes (for program change warning)
  const hasActualChanges = useCallback((): boolean => {
    // Check for draft rows
    if (draftRows.length > 0) return true;
    
    // Check for rows being edited
    if (editingRows.size > 0) return true;
    
    // Check for user modifications flag
    return hasUserModifications;
  }, [draftRows, editingRows, hasUserModifications]);

  // Update global unsaved changes state
  useEffect(() => {
    const hasChanges = draftRows.length > 0 || editingRows.size > 0 || hasUserModifications;
    setHasUnsavedChanges(hasChanges);
  }, [draftRows, editingRows, hasUserModifications, setHasUnsavedChanges]);

  // Internal handler to actually perform the program change
  const performProgramChange = useCallback((programId: string) => {
    // Reset all modification tracking
    setHasUserModifications(false);
    setHasUnsavedChanges(false);
    // Clear draft rows and editing state when changing programs
    setDraftRows([]);
    setEditingRows(new Set());
    setModifiedRowKeys(new Set());
    setFilterProject("all");
    setProgramFilter(programId);
  }, [setHasUnsavedChanges]);

  // Confirm program change (discard changes)
  const confirmProgramChange = useCallback(() => {
    if (pendingProgramChange) {
      performProgramChange(pendingProgramChange);
      setPendingProgramChange(null);
      setShowProgramChangeWarning(false);
    }
  }, [pendingProgramChange, performProgramChange]);

  // Cancel program change
  const cancelProgramChange = useCallback(() => {
    setPendingProgramChange(null);
    setShowProgramChangeWarning(false);
  }, []);

  // Persist filter selections to sessionStorage
  useEffect(() => {
    if (!programFilter) return;
    setSharedFilters({
      program: programFilter,
      project: filterProject,
    });
    setRessourcenplanungFilters({
      hideEmpty: hideEmptyRows,
      showInactive: showInactiveRows,
      allowPastEditing: allowPastEditing,
    });
  }, [programFilter, filterProject, hideEmptyRows, showInactiveRows, allowPastEditing]);

  // Misst die tatsächlichen Header-Breiten und aktualisiert den State nur, wenn
  // sich Werte geändert haben.
  const measureAndUpdateColumnWidths = useCallback(() => {
    const cells = stickyHeaderCellsRef.current;
    const next = {
      aktion: cells.aktion?.getBoundingClientRect().width
        ?? cells.aktion?.offsetWidth
        ?? STICKY_DEFAULT_WIDTHS.aktion,
      projekt: cells.projekt?.getBoundingClientRect().width
        ?? cells.projekt?.offsetWidth
        ?? STICKY_DEFAULT_WIDTHS.projekt,
      team: cells.team?.getBoundingClientRect().width
        ?? cells.team?.offsetWidth
        ?? STICKY_DEFAULT_WIDTHS.team,
      rolle: cells.rolle?.getBoundingClientRect().width
        ?? cells.rolle?.offsetWidth
        ?? STICKY_DEFAULT_WIDTHS.rolle,
      mitarbeiter: cells.mitarbeiter?.getBoundingClientRect().width
        ?? cells.mitarbeiter?.offsetWidth
        ?? STICKY_DEFAULT_WIDTHS.mitarbeiter,
    };

    setStickyColumnWidths(prev => {
      // Vergleiche mit kleiner Toleranz, damit Sub-Pixel-Differenzen kein
      // permanentes Re-Render-Loop erzeugen.
      const eq = (a: number, b: number) => Math.abs(a - b) < 0.5;
      if (
        eq(prev.aktion, next.aktion) &&
        eq(prev.projekt, next.projekt) &&
        eq(prev.team, next.team) &&
        eq(prev.rolle, next.rolle) &&
        eq(prev.mitarbeiter, next.mitarbeiter)
      ) {
        return prev;
      }
      return next;
    });
  }, [STICKY_DEFAULT_WIDTHS]);

  // ResizeObserver einmal anlegen
  useEffect(() => {
    if (typeof window === "undefined" || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      // rAF, damit wir nach Layout-Änderungen messen
      requestAnimationFrame(() => measureAndUpdateColumnWidths());
    });
    stickyResizeObserverRef.current = observer;

    // Initial bereits gesetzte Refs beobachten
    Object.values(stickyHeaderCellsRef.current).forEach(el => {
      if (el) observer.observe(el);
    });

    return () => {
      observer.disconnect();
      stickyResizeObserverRef.current = null;
    };
  }, [measureAndUpdateColumnWidths]);

  // Callback-Ref-Factory: registriert/entfernt die Header-Zelle beim Observer,
  // sobald sie gemountet/unmountet wird. So bleibt die Messung auch dann
  // korrekt, wenn React die Zellen austauscht (z. B. beim Wechsel zwischen
  // Grob- und Detailplanung oder beim Hinzufügen/Entfernen von Zeilen).
  // Wichtig: Wir cachen pro Spalte EINE stabile Callback-Funktion, damit React
  // sie nicht bei jedem Render neu mit (null) → (element) aufruft.
  const stickyRefCallbacksRef = useRef<Record<StickyColumnKey, ((el: HTMLTableCellElement | null) => void) | null>>({
    aktion: null,
    projekt: null,
    team: null,
    rolle: null,
    mitarbeiter: null,
  });

  const setStickyHeaderRef = useCallback(
    (key: StickyColumnKey) => {
      const cached = stickyRefCallbacksRef.current[key];
      if (cached) return cached;
      const cb = (el: HTMLTableCellElement | null) => {
        const previous = stickyHeaderCellsRef.current[key];
        if (previous === el) return;

        const observer = stickyResizeObserverRef.current;
        if (previous && observer) observer.unobserve(previous);

        stickyHeaderCellsRef.current[key] = el;

        if (el && observer) observer.observe(el);

        // Nach jedem Ref-Update synchron neu messen
        if (typeof window !== "undefined") {
          requestAnimationFrame(() => measureAndUpdateColumnWidths());
        }
      };
      stickyRefCallbacksRef.current[key] = cb;
      return cb;
    },
    [measureAndUpdateColumnWidths]
  );

  // MutationObserver auf den Tabellen-Container: jede DOM-Änderung
  // (Zeilen hinzufügen/entfernen, Inhalte umschalten, etc.) löst eine
  // Neuberechnung aus. Damit ist sichergestellt, dass es niemals zu Lücken
  // zwischen den fixierten Spalten kommt.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const container = tableScrollContainerRef.current;
    if (!container) return;

    const trigger = () => {
      requestAnimationFrame(() => measureAndUpdateColumnWidths());
    };

    const mutationObserver = new MutationObserver(trigger);
    mutationObserver.observe(container, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["class", "style"],
    });

    return () => mutationObserver.disconnect();
  }, [measureAndUpdateColumnWidths]);

  // Synchron (vor dem Paint) neu messen, sobald sich relevante States ändern,
  // die das Layout der sticky Spalten beeinflussen können.
  useLayoutEffect(() => {
    measureAndUpdateColumnWidths();
    // Zusätzlich verzögerte Messungen, falls Schriften/Selects erst später
    // ihre finale Breite bekommen (z. B. nach dem Laden von Daten).
    const t1 = window.setTimeout(measureAndUpdateColumnWidths, 0);
    const t2 = window.setTimeout(measureAndUpdateColumnWidths, 50);
    const t3 = window.setTimeout(measureAndUpdateColumnWidths, 200);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    measureAndUpdateColumnWidths,
    planningData,
    draftRows,
    editingRows,
    filterProject,
    hideEmptyRows,
    showInactiveRows,
    searchQuery,
    viewMode,
    selectedDetailPiId,
    selectedProgram,
    isLoading,
    isDataReady,
  ]);

  // Bei Fenstergrössen-Änderungen ebenfalls neu messen
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handler = () => requestAnimationFrame(() => measureAndUpdateColumnWidths());
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  }, [measureAndUpdateColumnWidths]);

  const activeProjects = useMemo(() => projects.filter(p => p.is_active), [projects]);

  // Create lookup maps for O(1) access instead of O(n) find operations
  const projectsMap = useMemo(() => {
    const map = new Map<string, ProjectDTO>();
    projects.forEach(p => p.id && map.set(p.id, p));
    return map;
  }, [projects]);

  const teamsMap = useMemo(() => {
    const map = new Map<string, TeamDTO>();
    teams.forEach(t => t.id && map.set(t.id, t));
    return map;
  }, [teams]);

  const costRatesMap = useMemo(() => {
    const map = new Map<string, CostRateDTO>();
    costRates.forEach(cr => cr.id && map.set(cr.id, cr));
    return map;
  }, [costRates]);

  const rolesMap = useMemo(() => {
    const map = new Map<string, StandardCostProfileDTO>();
    allRoles.forEach(r => r.id && map.set(r.id, r));
    return map;
  }, [allRoles]);

  const mitarbeiterMap = useMemo(() => {
    const map = new Map<string, MitarbeiterDTO>();
    allMitarbeiter.forEach(m => m.id && map.set(m.id, m));
    return map;
  }, [allMitarbeiter]);

  // Map: PSP element ("Allg. Empfänger") -> project_id, derived from epics.
  // An actual hour's project is resolved by looking up its psp_element in this
  // map. Several epics can share a project; a PSP element maps to exactly one
  // epic (and thus one project) in practice.
  const pspElementToProjectId = useMemo(() => {
    const map = new Map<string, string>();
    epics.forEach(epic => {
      if (epic.is_active === false) return;
      if (!epic.project_id) return;
      (epic.psp_elements || []).forEach(psp => {
        if (psp) map.set(psp, epic.project_id!);
      });
    });
    return map;
  }, [epics]);

  /**
   * Resolve the project_id an actual hour belongs to. The link is indirect:
   * actualHour.psp_element -> epic.psp_elements[] -> epic.project_id.
   * Falls back to a directly-stored project_id if one ever exists.
   */
  const resolveActualHourProjectId = useCallback(
    (ah: ActualHourDTO): string | null => {
      if (ah.project_id) return ah.project_id;
      if (ah.psp_element) {
        return pspElementToProjectId.get(ah.psp_element) ?? null;
      }
      return null;
    },
    [pspElementToProjectId]
  );

  // Set of project_ids that have at least one (active) Ist-Wert linked to them,
  // resolved via the PSP-element -> epic -> project mapping.
  const projectsWithActualData = useMemo(() => {
    const set = new Set<string>();
    actualHours.forEach(ah => {
      if (ah.is_active === false) return;
      const projectId = resolveActualHourProjectId(ah);
      if (projectId) set.add(projectId);
    });
    return set;
  }, [actualHours, resolveActualHourProjectId]);

  /** True, wenn dem Projekt mindestens ein Ist-Wert zugeordnet ist. */
  const projectHasActualData = useCallback(
    (projectId: string | null | undefined): boolean => {
      if (!projectId) return false;
      return projectsWithActualData.has(projectId);
    },
    [projectsWithActualData]
  );

  /**
   * True, wenn für den angegebenen Mitarbeiter (über die Personalnummer)
   * mindestens ein aktiver Ist-Datensatz existiert, der via PSP-Element/Epic
   * mit dem angegebenen Projekt verknüpft ist.
   */
  const employeeHasActualDataForProject = useCallback(
    (personalNumber: string | null | undefined, projectId: string | null | undefined): boolean => {
      if (!personalNumber || !projectId) return false;
      return actualHours.some(ah => {
        if (ah.is_active === false) return false;
        if (ah.personnel_number !== personalNumber) return false;
        return resolveActualHourProjectId(ah) === projectId;
      });
    },
    [actualHours, resolveActualHourProjectId]
  );

  // ---------------------------------------------------------------------------
  // Ist-Daten Warn-Dialoge bei Team-/Projektwechsel
  // ---------------------------------------------------------------------------

  // Pending team change awaiting user confirmation (Fall 2.1 / 2.2)
  const [teamChangeConfirm, setTeamChangeConfirm] = useState<{
    rowId: string;
    isDraft: boolean;
    newTeamId: string;
    teamName: string;
    multipleTeams: boolean;
  } | null>(null);

  // Pending project change awaiting user confirmation (Fall 3.2)
  const [projectChangeConfirm, setProjectChangeConfirm] = useState<{
    rowId: string;
    isDraft: boolean;
    newProjectId: string;
    previousProjectName: string;
  } | null>(null);

  /**
   * Zählt, wie vielen unterschiedlichen Teams der angegebene Mitarbeiter
   * innerhalb desselben Projekts (über alle gespeicherten und Entwurfs-Zeilen)
   * zugeordnet ist. Die gerade bearbeitete Zeile wird dabei ignoriert, damit
   * deren (noch alter) Team-Wert das Ergebnis nicht verfälscht.
   */
  const countEmployeeTeamsInProject = useCallback(
    (
      mitarbeiterId: string | null,
      projectId: string,
      excludeRowKey: string,
      excludeIsDraft: boolean
    ): number => {
      if (!mitarbeiterId || !projectId) return 0;
      const teamIds = new Set<string>();

      Object.entries(planningData).forEach(([key, row]) => {
        if (!excludeIsDraft && key === excludeRowKey) return;
        if (
          row.mitarbeiter_id === mitarbeiterId &&
          row.project_id === projectId &&
          row.team_id
        ) {
          teamIds.add(row.team_id);
        }
      });

      draftRows.forEach(row => {
        if (excludeIsDraft && row.id === excludeRowKey) return;
        if (
          row.mitarbeiter_id === mitarbeiterId &&
          row.project_id === projectId &&
          row.team_id
        ) {
          teamIds.add(row.team_id);
        }
      });

      return teamIds.size;
    },
    [planningData, draftRows]
  );


  // Hinweis: Die früher hier vorhandene zusätzliche Messung über Timeouts ist
  // nicht mehr nötig, weil der useLayoutEffect oben bereits auf `isDataReady`
  // reagiert und mehrere verzögerte Messungen ausführt.

  // Create a map of sprints grouped by PI for faster access
  const sprintsByPIMap = useMemo(() => {
    const map = new Map<string, SprintDTO[]>();
    sprints.forEach(sprint => {
      if (sprint.program_increment_id) {
        const existing = map.get(sprint.program_increment_id) || [];
        existing.push(sprint);
        map.set(sprint.program_increment_id, existing);
      }
    });
    return map;
  }, [sprints]);

  /** Sprints gefiltert auf das ausgewählte PI (für Detailplanung) */
  const filteredSprintsForDetail = useMemo(() => {
    if (!selectedDetailPiId) return [];
    return sprints.filter(s => s.program_increment_id === selectedDetailPiId);
  }, [sprints, selectedDetailPiId]);

  const getWorkingDays = useCallback((start: string | Date, end: string | Date) => {
    if (!start || !end) return 0;
    let count = 0;
    const days = differenceInDays(new Date(end), new Date(start));
    for (let i = 0; i <= days; i++) {
      if (!isWeekend(addDays(new Date(start), i))) count++;
    }
    return count;
  }, []);

  /**
   * Compute the holiday / absence deduction for a planning period.
   *
   * - Feiertage from the standard calendar always reduce capacity (for rows
   *   with AND without an assigned employee).
   * - For rows WITH an assigned employee, the genehmigte Abwesenheiten of that
   *   employee plus the standard-calendar Abwesenheiten (without holidays)
   *   additionally reduce capacity (partial days supported).
   * - For rows WITHOUT an assigned employee, no employee-specific absence is
   *   deducted here (the program-wide Abwesenheitsabzug / attendance factor
   *   stays in effect, handled separately).
   */
  const getCapacityDeduction = useCallback(
    (
      period: { start_date: string; end_date: string },
      mitarbeiterId: string | null | undefined,
    ) => {
      if (!period.start_date || !period.end_date) {
        return { holidayDays: 0, absenceDays: 0 };
      }
      if (mitarbeiterId) {
        const employeeAbsences = filterAbsencesForEmployee(approvedAbsences, mitarbeiterId);
        return computeCapacityDeduction(
          period.start_date,
          period.end_date,
          standardCalendarEntries,
          employeeAbsences,
        );
      }
      // No employee assigned: only holidays are considered (absences require a
      // specific person), so pass an empty absence list. We still drop the
      // standard-calendar Abwesenheiten from the blue-circle value below, so
      // filter the calendar down to holidays only for the deduction.
      const holidaysOnly = standardCalendarEntries.filter((e) => e.entry_type === "Feiertag");
      return computeCapacityDeduction(
        period.start_date,
        period.end_date,
        holidaysOnly,
        [],
      );
    },
    [approvedAbsences, standardCalendarEntries],
  );

  /**
   * Available working days for a period after subtracting holidays and (for
   * rows with an employee) absences. Never returns a negative value.
   */
  const getAvailableWorkingDays = useCallback(
    (
      period: { start_date: string; end_date: string },
      mitarbeiterId: string | null | undefined,
    ) => {
      const grossWorkingDays = getWorkingDays(period.start_date, period.end_date);
      const { holidayDays, absenceDays } = getCapacityDeduction(period, mitarbeiterId);
      return Math.max(0, grossWorkingDays - holidayDays - absenceDays);
    },
    [getWorkingDays, getCapacityDeduction],
  );

  // Get cost rate based on employment type (intern/extern) and the year of the time window
  const getValidCostRate = useCallback((
    date: string | Date, 
    costRateId: string, 
    projectId?: string | null,
    standardCostProfileId?: string | null,
    costCenterId?: string | null
  ) => {
    // Extract the year from the time window date (start date of PI/Sprint)
    const timeWindowYear = new Date(date).getFullYear().toString();
    
    // Find the project to determine its type
    const project = projectsMap.get(projectId || '');
    const projectType = project?.project_type;

    // Helper function to get rate for specific year from yearly_rates
    // Falls back to closest available year if exact year not found
    const getRateForYear = (yearlyRates: Record<string, number>, targetYear: string): number => {
      // First, try exact year match
      if (yearlyRates[targetYear] !== undefined) {
        return yearlyRates[targetYear];
      }
      
      // If exact year not found, find the closest available year
      // Prefer the most recent year that is <= targetYear, otherwise use earliest available
      const availableYears = Object.keys(yearlyRates).map(y => parseInt(y)).sort((a, b) => b - a);
      const targetYearNum = parseInt(targetYear);
      
      // Find the closest year <= target year
      const closestLowerYear = availableYears.find(y => y <= targetYearNum);
      if (closestLowerYear !== undefined) {
        return yearlyRates[closestLowerYear.toString()];
      }
      
      // If no lower year exists, use the earliest available (smallest year)
      if (availableYears.length > 0) {
        const earliestYear = availableYears[availableYears.length - 1];
        return yearlyRates[earliestYear.toString()];
      }
      
      return 0;
    };

    // For "Kundenvorhaben" (customer projects), use standard_cost_profile yearly_rates
    // The rate must match the year of the time window (PI/Sprint)
    if (projectType === 'customer' && standardCostProfileId) {
      const profile = allRoles.find(r => r.id === standardCostProfileId);
      if (profile && profile.yearly_rates) {
        const rates = profile.yearly_rates as Record<string, number>;
        return getRateForYear(rates, timeWindowYear);
      }
      return 0;
    }
    
    // For "Internes Vorhaben" (internal projects): use KostenstellenTarif
    // The rate must match the year of the time window (PI/Sprint)
    if (costCenterId) {
      const tarif = kostenstellenTarife.find((kt: any) => kt.cost_center_id === costCenterId);
      if (tarif?.yearly_rates) {
        const rates = tarif.yearly_rates as Record<string, number>;
        return getRateForYear(rates, timeWindowYear);
      }
    }
    
    // Fallback: use cost_rate billing_rate
    const rate = costRates.find(cr =>
      cr.id === costRateId &&
      cr.is_active &&
      new Date(date) >= new Date(cr.valid_from) &&
      (!cr.valid_to || new Date(date) <= new Date(cr.valid_to))
    );
    return rate ? parseFloat(rate.billing_rate.toString()) : 0;
  }, [costRates, allRoles, projectsMap, kostenstellenTarife]);

  const calculateCosts = useCallback((
    utilization: number,
    period: { start_date: string; end_date: string },
    costRateId: string,
    projectId?: string | null,
    standardCostProfileId?: string | null,
    costCenterId?: string | null,
    mitarbeiterId?: string | null
  ) => {
    if (!selectedProgram || !period.start_date || !period.end_date || !costRateId) return 0;

    // Available working days = gross working days minus holidays (always) and
    // minus the employee's approved absences + standard-calendar absences
    // (only when an employee is assigned). This makes the absence planning feed
    // directly into the cost calculation.
    const workingDays = getAvailableWorkingDays(period, mitarbeiterId ?? null);
    // For rows WITH an assigned employee the full programmatic daily hours are
    // used (the absence reduction already happens via the available working
    // days above). For rows WITHOUT an employee the program-wide
    // Abwesenheitsabzug (attendance factor) stays in effect.
    const attendanceFactor = mitarbeiterId
      ? 1
      : (selectedProgram.attendance_factor ? parseFloat(selectedProgram.attendance_factor.toString()) : 1);
    const dailyRate = getValidCostRate(period.start_date, costRateId, projectId, standardCostProfileId, costCenterId);
    const programDailyHours = selectedProgram.daily_hours ? parseFloat(selectedProgram.daily_hours.toString()) : DAILY_HOURS_CONSTANT;
    const dailyHours = programDailyHours * (utilization / 100) * attendanceFactor;

    return dailyHours * workingDays * dailyRate;
  }, [selectedProgram, getAvailableWorkingDays, getValidCostRate]);

  const convertPercentToHours = (percent: number, dailyHours: number) => {
    return (percent / 100) * dailyHours;
  };

  const convertHoursToPercent = (hours: number, dailyHours: number) => {
    return (hours / dailyHours) * 100;
  };

  const fetchProgramData = useCallback(async (programId: string) => {
    if (!programId) {
      setSelectedProgram(null);
      setProjects([]);
      setTeams([]);
      setPis([]);
      setSprints([]);
      setCostRates([]);
      setPlanningData({});
      setDraftRows([]);
      setEditingRows(new Set());
      setModifiedRowKeys(new Set());
      setActualHours([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);

    try {
      const allPrograms = await fetchAPI("/api/programs", ProgramDTOArraySchema);
      const program = allPrograms.find(p => p.id === programId);
      setSelectedProgram(program || null);

      const pisData = await fetchAPI(`/api/program-increments?program_id=${programId}`, ProgramIncrementDTOArraySchema);
      setPis(pisData);

      const programPiIds = pisData.map(pi => pi.id);
      let sprintsData: SprintDTO[] = [];
      if (programPiIds.length > 0) {
        sprintsData = await fetchAPI(`/api/sprints?program_increment_ids=${programPiIds.join(',')}`, SprintDTOArraySchema);
        setSprints(sprintsData);
      } else {
        setSprints([]);
      }

      const projectsData = await fetchAPI(`/api/projects?program_id=${programId}`, ProjectDTOArraySchema);
      setProjects(projectsData);

      // Validate that the current project filter still belongs to this program
      setFilterProject(prev => {
        if (prev === 'all') return prev;
        const stillValid = projectsData.some(p => p.id === prev);
        return stillValid ? prev : 'all';
      });

      const teamsData = await fetchAPI(`/api/teams?program_id=${programId}`, TeamDTOArraySchema);
      setTeams(teamsData);

      const costRatesData = await fetchAPI(`/api/cost-rates?program_id=${programId}`, CostRateDTOArraySchema);
      setCostRates(costRatesData);

      const teamCostRateAssignmentsData = await fetchAPI(`/api/team-cost-rate-assignments?program_id=${programId}`, TeamCostRateAssignmentDTOArraySchema);
      setTeamCostRateAssignments(teamCostRateAssignmentsData);

      // Load Ist-Daten (actual hours) for this program. These are used to warn
      // the user when changing the team/project of rows that already have
      // booked actual costs linked to the project.
      //
      // IMPORTANT: Actual hours are NOT stored with a program_id/project_id on
      // the record itself (both are null in the DB). Their program/project link
      // is established indirectly via the PSP element ("Allg. Empfänger") which
      // matches an Epic's psp_elements[]; the Epic then carries program_id and
      // project_id. We therefore load ALL active actual hours here and resolve
      // their project later via the epic map. Filtering by program_id at the API
      // level would return nothing.
      try {
        const actualHoursData = await fetchAPI(`/api/actual-hours?is_active=true`, ActualHourDTOArraySchema);
        setActualHours(actualHoursData);
      } catch (error) {
        console.warn("Actual hours endpoint not available:", error);
        setActualHours([]);
      }

      // Load epics for this program so we can map PSP elements -> project_id.
      try {
        const epicsData = await fetchAPI(`/api/epics?program_id=${programId}`, EpicDTOArraySchema);
        setEpics(epicsData);
      } catch (error) {
        console.warn("Epics endpoint not available:", error);
        setEpics([]);
      }

      try {
        const kostenstellenTarifeData = await fetchAPI(`/api/kostenstellen-tarife?program_id=${programId}`, z.array(z.any()));
        setKostenstellenTarife(kostenstellenTarifeData as any[]);
      } catch (error) {
        console.warn("Kostenstellen Tarife endpoint not available yet:", error);
        setKostenstellenTarife([]);
      }

      // Load ServiceTypeMappings for Kundenvorgehen (role → profile)
      try {
        const serviceTypeMappingsData = await fetchAPI(`/api/service-type-mappings?program_id=${programId}`, z.array(z.any()));
        setServiceTypeMappings(serviceTypeMappingsData as any[]);
      } catch (error) {
        console.warn("ServiceTypeMappings endpoint not available yet:", error);
        setServiceTypeMappings([]);
      }

      let resourcePlansData;
      try {
        // Using V2 API endpoint with fresh Prisma client
        resourcePlansData = await fetchAPI(`/api/resource-plans-v2?program_id=${programId}`, ResourcePlanDTOArraySchema);
        console.log(`✅ Loaded ${resourcePlansData.length} resource plans successfully from V2 API`);
      } catch (error) {
        console.error("❌ Error loading resource plans:", error);
        toast.error("Fehler beim Laden der Ressourcenpläne");
        throw error;
      }

      const initialData: Record<string, RowData> = {};
      const groupedPlans: Record<string, any[]> = {};

      // Group plans by their unique combination of fields
      // IMPORTANT: Use consistent grouping for plans WITHOUT mitarbeiter_id to avoid duplicate rows
      resourcePlansData.forEach(plan => {
        // For plans without mitarbeiter_id, we group by project-costRate-team-costCenter-piId/sprintId
        // This ensures that multiple plans for the same period configuration are grouped together
        const groupKey = `${plan.project_id || 'noproject'}-${plan.cost_rate_id}-${plan.team_id}-${plan.mitarbeiter_id || 'nomitarbeiter'}-${plan.cost_center || 'nocostcenter'}`;
        
        if (!groupedPlans[groupKey]) {
          groupedPlans[groupKey] = [];
        }
        groupedPlans[groupKey].push(plan);
      });

      Object.entries(groupedPlans).forEach(([groupKey, plans]) => {
        const firstPlan = plans[0];
        // Use a consistent rowKey based on project-costRate-team-mitarbeiter-costCenter
        // This ensures the same logical row always has the same key, even after reload
        const rowKey = `${firstPlan.project_id || 'noproject'}-${firstPlan.cost_rate_id}-${firstPlan.team_id}-${firstPlan.mitarbeiter_id || 'nomitarbeiter'}-${firstPlan.cost_center || 'nocostcenter'}`;

        const rowBase: RowData = {
          project_id: firstPlan.project_id || "",
          team_id: firstPlan.team_id,
          mitarbeiter_id: firstPlan.mitarbeiter_id || null,
          cost_center: firstPlan.cost_center || "",
          pis: {},
          sprints: {},
          is_active: firstPlan.is_active !== false,
          cost_rate_id: firstPlan.cost_rate_id,
          row_group_id: null,
          standard_cost_profile_id: null,
          fte_type: firstPlan.fte_type || null,
        };

        const associatedCostRate = costRatesData.find(cr => cr.id === firstPlan.cost_rate_id);
        if (associatedCostRate) {
          rowBase.standard_cost_profile_id = associatedCostRate.standard_cost_profile_id || null;
        }

        plans.forEach(plan => {
          if (plan.planning_level === 'rough' && plan.pi_id) {
            rowBase.pis[plan.pi_id] = {
              id: plan.id,
              utilization: plan.utilization_percentage || 0,
              costs: plan.calculated_costs || 0
            };
          } else if (plan.planning_level === 'detailed' && plan.sprint_id) {
            rowBase.sprints[plan.sprint_id] = {
              id: plan.id,
              utilization: plan.utilization_percentage || 0,
              costs: plan.calculated_costs || 0
            };
          }
        });

        initialData[rowKey] = rowBase;
      });

      // Set all data first
      setPlanningData(initialData);
      setDraftRows([]);
      setEditingRows(new Set());
      setModifiedRowKeys(new Set());
      
      // Mark data as ready - this will trigger the effect to hide loading
      setIsDataReady(true);

    } catch (error) {
      console.error("Error fetching program data:", error);
      toast.error("Fehler beim Laden der Daten");
      setIsLoading(false);
      setIsDataReady(false);
    }
  }, []);

  useEffect(() => {
    // Wait until permissions are resolved. Otherwise a programmleiter could
    // briefly fall through to localStorage / default_program_id below before
    // `isProgramLocked` flips to true.
    if (permissionsLoading) return;

    const loadInitialData = async () => {
      setIsLoading(true);
      try {
        const [programsData, rolesData, mitarbeiterData, currentUser] = await Promise.all([
          fetchAPI("/api/programs?is_active=true", ProgramDTOArraySchema),
          fetchAPI("/api/standard-profiles?is_active=true", StandardCostProfileDTOArraySchema),
          fetchAPI("/api/mitarbeiter?is_active=true", MitarbeiterDTOArraySchema),
          fetchAPI("/api/user/me", UserDTOSchema),
        ]);

        setPrograms(programsData);
        setAllRoles(rolesData);
        setAllMitarbeiter(mitarbeiterData);

        // Load absence planning data (used to reduce available capacity and
        // adjust costs). Failures must not block the planning page.
        try {
          const [calendarData, absencesData] = await Promise.all([
            fetchAPI("/api/standard-calendar", StandardCalendarEntryDTOArraySchema),
            fetchAPI(
              "/api/absences?status=Genehmigt&resolve_mitarbeiter=true",
              ResolvedAbsenceDTOArraySchema,
            ),
          ]);
          setStandardCalendarEntries(calendarData);
          setApprovedAbsences(absencesData);
        } catch (error) {
          console.warn("Absence planning data not available:", error);
          setStandardCalendarEntries([]);
          setApprovedAbsences([]);
        }

        // Programmleiter ALWAYS gets his assigned program — no localStorage,
        // no default_program_id, no "first program" fallback. This must be
        // the very first branch evaluated.
        if (isProgramLocked && assignedProgramId) {
          if (programsData.find(p => p.id === assignedProgramId)) {
            setProgramFilter(assignedProgramId);
          } else {
            // The assigned program is not in the list (e.g. inactive). Do
            // not silently fall back to another program — leave it empty
            // so the user sees no foreign data.
            setIsLoading(false);
          }
          return;
        }

        // Don't set isLoading(false) here - let fetchProgramData handle it
        const shared = getSharedFilters();
        if (shared.program && programsData.find(p => p.id === shared.program)) {
          setProgramFilter(shared.program);
        } else if (currentUser?.default_program_id) {
          const defaultProgram = programsData.find(p => p.id === currentUser.default_program_id);
          if (defaultProgram) {
            setProgramFilter(defaultProgram.id!);
          } else if (programsData.length > 0) {
            setProgramFilter(programsData[0].id!);
          } else {
            // No programs available
            setIsLoading(false);
          }
        } else if (programsData.length > 0) {
          setProgramFilter(programsData[0].id!);
        } else {
          // No programs available
          setIsLoading(false);
        }
      } catch (error) {
        console.error("Error loading initial data:", error);
        toast.error("Fehler beim Laden der Anfangsdaten");
        setIsLoading(false);
      }
    };

    loadInitialData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [permissionsLoading, isProgramLocked, assignedProgramId]);

  // Safety net: keep a programmleiter pinned to his assigned program at all
  // times — e.g. against stale state, restored filters, or other side effects.
  useEffect(() => {
    if (
      isProgramLocked &&
      assignedProgramId &&
      programFilter &&
      programFilter !== assignedProgramId
    ) {
      setProgramFilter(assignedProgramId);
    }
  }, [isProgramLocked, assignedProgramId, programFilter]);

  useEffect(() => {
    if (programFilter) {
      setIsDataReady(false);
      fetchProgramData(programFilter);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [programFilter]);

  // Effect to hide loading spinner only after data is fully ready
  useEffect(() => {
    if (isDataReady && isLoading) {
      // Use requestAnimationFrame to ensure React has completed rendering
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setIsLoading(false);
        });
      });
    }
  }, [isDataReady, isLoading]);

  // Handler for program change - checks for unsaved changes first
  const handleProgramChange = useCallback((programId: string) => {
    if (programId === programFilter) return;
    // Programmleiter cannot change the program filter
    if (isProgramLocked) return;
    
    // Check if there are unsaved changes
    if (hasActualChanges()) {
      // Show confirmation dialog
      setPendingProgramChange(programId);
      setShowProgramChangeWarning(true);
    } else {
      // No changes, switch directly
      performProgramChange(programId);
    }
  }, [programFilter, hasActualChanges, performProgramChange, isProgramLocked]);

  const handleViewModeChange = (mode: string) => {
    if (mode === 'sprint') {
      // Beim Wechsel in Detailplanung: PI-Auswahl-Dialog öffnen
      setShowPiSelectDialog(true);
    } else {
      // Zurück zur Grobplanung: alle PIs anzeigen
      setViewMode('pi');
      setSelectedDetailPiId(null);
    }
  };

  /** Wird aufgerufen, wenn im Dialog ein PI ausgewählt wird */
  const handleSelectPiForDetail = useCallback((piId: string) => {
    setSelectedDetailPiId(piId);
    setShowPiSelectDialog(false);

    // PI-Werte in Sprints des ausgewählten PIs übertragen
    // WICHTIG: Nur übertragen, wenn:
    // 1. Es einen "echten" PI-Wert gibt (nicht aus Sprints aggregiert)
    // 2. Die Zeile KEINE Sprint-Daten für dieses PI hat
    // Dies verhindert, dass aggregierte Werte zurück in die Sprints geschrieben werden
    const piSprints = sprints.filter(s => s.program_increment_id === piId);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    setPlanningData(prevData => {
      const updatedData = { ...prevData };
      let hasTransferred = false;

      Object.keys(updatedData).forEach(rowId => {
        const rowData = updatedData[rowId];
        const project = activeProjects.find(p => p.id === rowData.project_id);
        if (!project) return;

        const piData = rowData.pis?.[piId];
        if (!piData || piData.utilization <= 0) return;

        // Check if this row already has ANY sprint data for this PI
        // If so, don't transfer PI values (they might be aggregated from sprints)
        const hasAnySprintDataForPI = piSprints.some(sprint => {
          const sprintData = rowData.sprints?.[sprint.id!];
          return sprintData && sprintData.utilization > 0;
        });

        // If the row already has sprint data for this PI, skip transfer
        // This prevents aggregated values from being written back to individual sprints
        if (hasAnySprintDataForPI) return;

        const newSprints = { ...(rowData.sprints || {}) };
        let transferredForRow = false;

        piSprints.forEach(sprint => {
          const sprintStart = new Date(sprint.start_date);
          sprintStart.setHours(0, 0, 0, 0);
          // Only transfer to future sprints
          if (sprintStart <= today) return;

          const calculatedCosts = calculateCosts(piData.utilization, sprint, rowData.cost_rate_id, rowData.project_id, rowData.standard_cost_profile_id, rowData.cost_center || null, rowData.mitarbeiter_id);
          newSprints[sprint.id!] = { utilization: piData.utilization, costs: calculatedCosts };
          transferredForRow = true;
        });

        if (transferredForRow) {
          updatedData[rowId] = { ...rowData, sprints: newSprints };
          hasTransferred = true;
        }
      });

      if (hasTransferred) {
        toast.success("PI-Werte wurden in die Sprints übertragen");
      }

      return hasTransferred ? updatedData : prevData;
    });

    setViewMode('sprint');
  }, [sprints, activeProjects, calculateCosts]);

  // Wrapper around performSave: when the user clicks "Planung speichern", we first
  // check whether any draft rows are still incomplete (i.e. they don't have the green
  // check / haven't been confirmed yet, or they are missing required data).
  // If so, show a warning popup instead of immediately saving.
  const handleSave = async () => {
    if (!selectedProgram) {
      toast.error("Bitte wählen Sie zuerst ein Programm aus.");
      return;
    }

    const incompleteDraftRows = draftRows.filter(
      row => !(row.isConfirmed && row.project_id && row.team_id && row.cost_rate_id)
    );

    if (incompleteDraftRows.length > 0) {
      setIncompleteRowsCount(incompleteDraftRows.length);
      setShowIncompleteRowsWarning(true);
      return;
    }

    await performSave();
  };

  const performSave = async () => {
    if (!selectedProgram) {
      toast.error("Bitte wählen Sie zuerst ein Programm aus.");
      return;
    }

    setIsLoading(true);

    try {
      const plansToCreate: any[] = [];
      const finalRowsToSave = { ...planningData };

      const completeDraftRows = draftRows.filter(row => row.isConfirmed && row.project_id && row.team_id && row.cost_rate_id);

      completeDraftRows.forEach(draftRow => {
        const selectedCostRate = costRates.find(cr => cr.id === draftRow.cost_rate_id);
        if (selectedCostRate) {
          // Use consistent key generation matching the loading logic
          const draftKey = `${draftRow.project_id || 'noproject'}-${draftRow.cost_rate_id}-${draftRow.team_id}-${draftRow.mitarbeiter_id || 'nomitarbeiter'}-${draftRow.cost_center || 'nocostcenter'}`;
          finalRowsToSave[draftKey] = {
            ...draftRow,
            standard_cost_profile_id: selectedCostRate.standard_cost_profile_id || null,
            is_active: draftRow.is_active !== false,
            row_group_id: draftRow.mitarbeiter_id ? null : draftRow.row_group_id,
          };
        }
      });

      if (Object.keys(finalRowsToSave).length === 0) {
        toast.warning("Keine Daten zum Speichern");
        setIsLoading(false);
        return;
      }

      // Validate cost centers for internal projects
      const rowsWithMissingCostCenter: string[] = [];
      for (const [rowKey, rowData] of Object.entries(finalRowsToSave)) {
        const project = activeProjects.find(p => p.id === rowData.project_id);
        const isInternalProject = project?.project_type === 'internal';
        
        // Check if internal project has missing cost center
        if (isInternalProject && !rowData.cost_center) {
          const team = teamsMap.get(rowData.team_id);
          const costRateObj = costRatesMap.get(rowData.cost_rate_id);
          const mitarbeiterObj = rowData.mitarbeiter_id ? mitarbeiterMap.get(rowData.mitarbeiter_id) : null;
          
          let description = "";
          if (mitarbeiterObj) {
            description = `${mitarbeiterObj.first_name} ${mitarbeiterObj.last_name}`;
          }
          if (costRateObj) {
            description += description ? ` (${costRateObj.name})` : costRateObj.name;
          }
          if (team) {
            description += description ? ` - Team: ${team.name}` : `Team: ${team.name}`;
          }
          rowsWithMissingCostCenter.push(description || rowKey);
        }
      }

      // If there are rows with missing cost centers for internal projects, show error and abort
      if (rowsWithMissingCostCenter.length > 0) {
        toast.error(
          <div className="text-black">
            <div className="font-semibold mb-2">Bitte definiere die Kostenstelle der geplanten Rolle.</div>
            <div className="text-sm mb-2">
              Falls die Kostenstelle noch nicht klar ist, verwende die generische KST <strong>0000000</strong> für interne oder <strong>0000001</strong> für externe Rollen.
            </div>
            <div className="text-xs text-gray-600 mt-2">
              Betroffene Zeilen: {rowsWithMissingCostCenter.slice(0, 3).join(", ")}
              {rowsWithMissingCostCenter.length > 3 ? ` und ${rowsWithMissingCostCenter.length - 3} weitere...` : ""}
            </div>
          </div>,
          {
            duration: 8000,
            style: {
              background: '#FEE2E2',
              border: '1px solid #EF4444',
              maxWidth: '500px',
            },
          }
        );
        setIsLoading(false);
        return;
      }

      // SAFETY GUARD: A previously-saved row must NEVER be silently dropped.
      // The save endpoint works by delete-all + recreate, so any saved row that
      // is missing team or role here would be permanently deleted (it would
      // "disappear" after saving). This typically happens when a team change
      // resets the role and the row is confirmed/saved before a new role is
      // picked. Instead of dropping such rows, we abort the whole save and tell
      // the user exactly which rows need to be completed — keeping the data safe.
      const savedRowKeys = new Set(Object.keys(planningData));
      const incompleteSavedRows: string[] = [];
      for (const [rowKey, rowData] of Object.entries(finalRowsToSave)) {
        if (!savedRowKeys.has(rowKey)) continue; // only check existing saved rows here
        if (!rowData.team_id || !rowData.cost_rate_id) {
          const team = teamsMap.get(rowData.team_id);
          const costRateObj = costRatesMap.get(rowData.cost_rate_id);
          const mitarbeiterObj = rowData.mitarbeiter_id ? mitarbeiterMap.get(rowData.mitarbeiter_id) : null;
          let description = "";
          if (mitarbeiterObj) description = `${mitarbeiterObj.first_name} ${mitarbeiterObj.last_name}`;
          if (costRateObj) description += description ? ` (${costRateObj.name})` : costRateObj.name;
          if (team) description += description ? ` - Team: ${team.name}` : `Team: ${team.name}`;
          incompleteSavedRows.push(description || rowKey);
        }
      }

      if (incompleteSavedRows.length > 0) {
        toast.error(
          <div className="text-black">
            <div className="font-semibold mb-2">Speichern abgebrochen – unvollständige Zeile(n)</div>
            <div className="text-sm mb-2">
              Bei mindestens einer bearbeiteten Zeile fehlt das Team oder die Rolle
              (z. B. nach einem Teamwechsel). Bitte vervollständige die Zeile, bevor
              du speicherst. Es wurde nichts gelöscht.
            </div>
            <div className="text-xs text-gray-600 mt-2">
              Betroffene Zeilen: {incompleteSavedRows.slice(0, 3).join(", ")}
              {incompleteSavedRows.length > 3 ? ` und ${incompleteSavedRows.length - 3} weitere...` : ""}
            </div>
          </div>,
          {
            duration: 8000,
            style: { background: '#FEE2E2', border: '1px solid #EF4444', maxWidth: '500px' },
          }
        );
        setIsLoading(false);
        return;
      }

      for (const [rowKey, rowData] of Object.entries(finalRowsToSave)) {
        const project = activeProjects.find(p => p.id === rowData.project_id);
        // Allow rows without project (as long as they have required fields for placeholder)
        // Also allow rows without fte_type - will default to null
        // Note: previously-saved rows are guaranteed complete by the guard above;
        // this skip now only applies to incomplete (unconfirmed) draft rows.
        if (!rowData.cost_rate_id || !rowData.team_id) {
          console.warn(`Skipping row ${rowKey}: missing cost_rate_id or team_id`);
          continue;
        }

        let hasAnyPlan = false;
        
        // Determine fte_type: use existing value, or derive from mitarbeiter, or default to "intern"
        let effectiveFteType: string | null = rowData.fte_type || null;
        if (!effectiveFteType && rowData.mitarbeiter_id) {
          const mitarbeiter = allMitarbeiter.find(m => m.id === rowData.mitarbeiter_id);
          if (mitarbeiter?.anstellung) {
            effectiveFteType = mitarbeiter.anstellung;
          }
        }
        // Default to "intern" if still null
        if (!effectiveFteType) {
          effectiveFteType = "intern";
        }

        const basePlan = {
          programId: selectedProgram.id!,
          projectId: rowData.project_id || null,
          costRateId: rowData.cost_rate_id,
          teamId: rowData.team_id,
          fteType: effectiveFteType,
          mitarbeiterId: rowData.mitarbeiter_id || null,
          costCenter: rowData.cost_center || null,
          planningDate: new Date().toISOString().split('T')[0],
          isActive: rowData.is_active !== false,
          roleId: null,
          baselineId: null,
        };

        if (rowData.sprints) {
          // WICHTIG: Wir speichern IMMER ALLE Sprints aller PIs, unabhängig davon,
          // ob wir uns in der Grob- oder Detailplanung befinden und welches PI aktuell
          // ausgewählt ist. Der Save-Endpunkt arbeitet nach einem "delete all + recreate"-
          // Muster. Würden wir nur die Sprints des aktuell gewählten PI senden,
          // würden alle gespeicherten Sprint-Werte anderer PIs verloren gehen.
          // Unveränderte Werte anderer PIs sind bereits in rowData.sprints enthalten
          // (sie wurden beim Laden aus der DB gefüllt) und werden somit unverändert
          // wieder zurückgeschrieben.
          const sprintsToSave = Object.entries(rowData.sprints);

          for (const [sprintId, plan] of sprintsToSave) {
            if (plan && plan.utilization > 0) {
              const sprint = sprints.find(s => s.id === sprintId);
              if (sprint) {
                const calculatedCosts = calculateCosts(plan.utilization, sprint, rowData.cost_rate_id, rowData.project_id, rowData.standard_cost_profile_id, rowData.cost_center || null, rowData.mitarbeiter_id);
                plansToCreate.push({
                  ...basePlan,
                  planningLevel: 'detailed',
                  sprintId: sprintId,
                  piId: null,
                  utilizationPercentage: plan.utilization,
                  calculatedCosts: calculatedCosts,
                });
                hasAnyPlan = true;
              }
            }
          }
        }

        // IMPORTANT: Iterate over ALL PIs, not just those in rowData.pis
        // This ensures that sprint data is aggregated into PI plans even when
        // the row didn't have any PI entries before (e.g., new row only edited in Detailplanung)
        for (const pi of pis) {
          const piId = pi.id!;
          const existingPiData = rowData.pis?.[piId];
          
          // Get stored PI values (if any)
          const piUtilization = existingPiData?.utilization || 0;
          const piCosts = existingPiData?.costs || 0;

          // Calculate weighted average utilization and total costs from sprints
          // IMPORTANT: Include ALL sprints in the PI, even those with 0% utilization
          const sprintsInPI = sprints.filter(s => s.program_increment_id === piId);
          let totalWeightedUtilization = 0;
          let totalWorkingDays = 0;
          let aggregatedCosts = 0;
          let hasSprintData = false;

          sprintsInPI.forEach(sprint => {
            if (sprint.start_date && sprint.end_date) {
              const sprintWorkingDays = getWorkingDays(sprint.start_date, sprint.end_date);
              if (sprintWorkingDays > 0) {
                // Get sprint data (0 if no data exists)
                const sprintData = rowData.sprints?.[sprint.id!];
                const sprintUtilization = sprintData?.utilization || 0;

                totalWeightedUtilization += sprintUtilization * sprintWorkingDays;
                totalWorkingDays += sprintWorkingDays;

                // Only add costs if sprint has data
                if (sprintData && sprintData.utilization > 0) {
                  aggregatedCosts += sprintData.costs;
                  hasSprintData = true;
                }
              }
            }
          });

          // Calculate weighted average utilization
          const aggregatedUtilization = totalWorkingDays > 0 && hasSprintData ? totalWeightedUtilization / totalWorkingDays : 0;

          // Use aggregated sprint values if they exist and have data, otherwise use stored PI values
          const finalUtilization = hasSprintData && aggregatedUtilization > 0 ? aggregatedUtilization : piUtilization;
          const finalCosts = hasSprintData && aggregatedCosts > 0 ? aggregatedCosts : piCosts || calculateCosts(piUtilization, pi, rowData.cost_rate_id, rowData.project_id, rowData.standard_cost_profile_id, rowData.cost_center || null, rowData.mitarbeiter_id);

          if (finalUtilization > 0) {
            plansToCreate.push({
              ...basePlan,
              planningLevel: 'rough',
              piId: piId,
              sprintId: null,
              utilizationPercentage: finalUtilization,
              calculatedCosts: finalCosts,
            });
            hasAnyPlan = true;
          }
        }

        if (!hasAnyPlan) {
          // Even if no plan with utilization > 0 exists, we need to save the row
          // to preserve its configuration (team, role, mitarbeiter assignment)
          if (viewMode === 'sprint' && filteredSprintsForDetail.length > 0) {
            const firstSprint = filteredSprintsForDetail[0];
            plansToCreate.push({
              ...basePlan,
              planningLevel: 'detailed',
              sprintId: firstSprint.id,
              piId: null,
              utilizationPercentage: 0,
              calculatedCosts: 0,
            });
          } else if (pis.length > 0) {
            const firstPi = pis[0];
            plansToCreate.push({
              ...basePlan,
              planningLevel: 'rough',
              piId: firstPi.id,
              sprintId: null,
              utilizationPercentage: 0,
              calculatedCosts: 0,
            });
          }
        }
      }

      if (plansToCreate.length > 0) {
        console.log(`📊 Saving ${plansToCreate.length} plans for program ${selectedProgram.id}...`);
        console.log(`📋 Plans overview:`, plansToCreate.map(p => ({
          projectId: p.projectId,
          teamId: p.teamId,
          fteType: p.fteType,
          planningLevel: p.planningLevel,
          utilizationPercentage: p.utilizationPercentage,
          costCenter: p.costCenter,
        })));
        
        const response = await fetch('/api/resource-plans-v2', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            programId: selectedProgram.id,
            plans: plansToCreate,
          }),
        });

        if (!response.ok) {
          const errorData = await response.json();
          console.error('❌ Save failed:', errorData);
          const errorMessage = errorData.message 
            ? errorData.message
            : errorData.details 
              ? `Validierung fehlgeschlagen: ${JSON.stringify(errorData.details)}` 
              : 'Speichern fehlgeschlagen';
          throw new Error(errorMessage);
        }

        const result = await response.json();
        console.log('✅ Save successful:', result);

        // Report only NEW + EDITED rows (not the total number of generated DB
        // records). New rows = confirmed draft rows; edited rows = existing rows
        // the user changed since the last save (tracked in modifiedRowKeys).
        const newRowsCount = completeDraftRows.length;
        const editedRowsCount = Array.from(modifiedRowKeys).filter(
          key => planningData[key] !== undefined
        ).length;
        const changedRowsCount = newRowsCount + editedRowsCount;

        const entriesLabel = changedRowsCount === 1 ? "Eintrag" : "Einträge";
        toast.success(`Ressourcenplanung erfolgreich gespeichert! (${changedRowsCount} ${entriesLabel})`);
        setDraftRows(prev => prev.filter(row => !row.isConfirmed));
        setEditingRows(new Set());
        setModifiedRowKeys(new Set());
        // Reset user modifications flag after successful save
        setHasUserModifications(false);
        await fetchProgramData(selectedProgram.id!);
      } else {
        console.warn('⚠️ No plans to save. planningData keys:', Object.keys(planningData).length);
        toast.warning("Keine Pläne zum Speichern");
      }

    } catch (error) {
      console.error("Error saving:", error);
      if (error instanceof Error) {
        toast.error(`Fehler beim Speichern: ${error.message}`);
      } else {
        toast.error("Fehler beim Speichern");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddRow = () => {
    // Determine project auto-fill: if a specific project is selected in filter, use it
    const autoProjectId = filterProject !== "all" ? filterProject : "";
    
    const newRow: DraftRow = {
      id: `new-${Date.now()}`,
      project_id: autoProjectId,
      team_id: "",
      mitarbeiter_id: null,
      cost_center: "",
      cost_rate_id: "",
      standard_cost_profile_id: null,
      fte_type: "intern",
      pis: {},
      sprints: {},
      is_active: true,
      isConfirmed: false,
      row_group_id: `row-${Date.now()}`,
    };
    setDraftRows([...draftRows, newRow]);
  };

  const handleConfirmDraftRow = (id: string) => {
    const draftRow = draftRows.find(row => row.id === id);
    if (!draftRow) return;

    // Check if this is an internal project without cost center
    const project = projectsMap.get(draftRow.project_id);
    const isInternalProject = project?.project_type === 'internal';
    
    if (isInternalProject && !draftRow.cost_center) {
      toast.error(
        <div className="text-black">
          <div className="font-semibold mb-1">Kostenstelle fehlt</div>
          <div className="text-sm">
            Bitte definiere die Kostenstelle der geplanten Rolle. Falls die Kostenstelle noch nicht klar ist, verwende die generische KST <strong>0000000</strong> für interne oder <strong>0000001</strong> für externe Rollen.
          </div>
        </div>,
        {
          duration: 5000,
          style: {
            background: '#FEE2E2',
            border: '1px solid #EF4444',
          },
        }
      );
      // Do NOT confirm the row - user must fill in cost center first
      return;
    }

    // All validations passed - confirm the row
    const updatedDraftRows = draftRows.map(row =>
      row.id === id ? { ...row, isConfirmed: true } : row
    );
    setDraftRows(updatedDraftRows);
  };

  const handleUpdatePlanningValue = (rowKey: string, periodId: string, value: number, isDraft: boolean = false) => {
    // Mark that user has made modifications
    setHasUserModifications(true);
    
    const periodType = viewMode === 'sprint' ? 'sprints' : 'pis';
    const periods = viewMode === 'sprint' ? filteredSprintsForDetail : pis;
    const period = periods.find(p => p.id === periodId);

    if (!period) return;

    if (isDraft) {
      setDraftRows(prev => prev.map(row => {
        if (row.id === rowKey) {
          const costs = calculateCosts(value, period, row.cost_rate_id, row.project_id, row.standard_cost_profile_id, row.cost_center || null, row.mitarbeiter_id);
          
          // In Grobplanung (PI-Modus): Werte auch auf alle Sprints des PIs verteilen
          if (viewMode === 'pi') {
            const sprintsInPI = sprintsByPIMap.get(periodId) || [];
            const updatedSprints = { ...row.sprints };
            
            sprintsInPI.forEach(sprint => {
              if (sprint.id) {
                const sprintCosts = calculateCosts(value, sprint, row.cost_rate_id, row.project_id, row.standard_cost_profile_id, row.cost_center || null, row.mitarbeiter_id);
                updatedSprints[sprint.id] = { utilization: value, costs: sprintCosts };
              }
            });
            
            return {
              ...row,
              pis: {
                ...row.pis,
                [periodId]: { utilization: value, costs }
              },
              sprints: updatedSprints
            };
          }
          
          return {
            ...row,
            [periodType]: {
              ...row[periodType],
              [periodId]: { utilization: value, costs }
            }
          };
        }
        return row;
      }));
    } else {
      // Existing row inline value edit -> track it as modified for the save count.
      setModifiedRowKeys(prev => {
        if (prev.has(rowKey)) return prev;
        const next = new Set(prev);
        next.add(rowKey);
        return next;
      });
      setPlanningData(prev => {
        const rowData = prev[rowKey];
        if (!rowData) return prev;

        const costs = calculateCosts(value, period, rowData.cost_rate_id, rowData.project_id, rowData.standard_cost_profile_id, rowData.cost_center || null, rowData.mitarbeiter_id);
        
        // In Grobplanung (PI-Modus): Werte auch auf alle Sprints des PIs verteilen
        if (viewMode === 'pi') {
          const sprintsInPI = sprintsByPIMap.get(periodId) || [];
          const updatedSprints = { ...rowData.sprints };
          
          sprintsInPI.forEach(sprint => {
            if (sprint.id) {
              const sprintCosts = calculateCosts(value, sprint, rowData.cost_rate_id, rowData.project_id, rowData.standard_cost_profile_id, rowData.cost_center || null, rowData.mitarbeiter_id);
              updatedSprints[sprint.id] = { utilization: value, costs: sprintCosts };
            }
          });
          
          return {
            ...prev,
            [rowKey]: {
              ...rowData,
              pis: {
                ...rowData.pis,
                [periodId]: { utilization: value, costs }
              },
              sprints: updatedSprints
            }
          };
        }
        
        return {
          ...prev,
          [rowKey]: {
            ...rowData,
            [periodType]: {
              ...rowData[periodType],
              [periodId]: { utilization: value, costs }
            }
          }
        };
      });
    }
  };

  const handleDeleteDraftRow = (rowId: string) => {
    setDraftRows(prev => prev.filter(r => r.id !== rowId));
  };

  const handleUpdateDraftRow = (rowId: string, field: string, value: any) => {
    setDraftRows(prev => prev.map(row => {
      if (row.id === rowId) {
        const updates: any = { [field]: value };

        // --- 1. When PROJECT changes: clear team, role, and downstream ---
        if (field === 'project_id') {
          updates.team_id = '';
          updates.cost_rate_id = '';
          updates.standard_cost_profile_id = null;
          updates.mitarbeiter_id = null;
          updates.cost_center = '';
          updates.fte_type = 'intern';
        }

        // --- 2. When TEAM changes: clear role and downstream ---
        if (field === 'team_id') {
          updates.cost_rate_id = '';
          updates.standard_cost_profile_id = null;
        }

        // --- 3. When ROLLE (cost_rate_id) changes ---
        if (field === 'cost_rate_id') {
          const currentProjectId = updates.project_id ?? row.project_id;
          const project = projectsMap.get(currentProjectId);
          const isCustomerProject = project?.project_type === 'customer';
          
          if (value) {
            const selectedCostRate = costRates.find(cr => cr.id === value);

            if (isCustomerProject && selectedCostRate) {
              // Kundenvorgehen: derive profile from ServiceTypeMapping (Rolle → Einsatzprofil)
              const mapping = serviceTypeMappings.find(
                (m: any) => m.is_active !== false && (
                  m.role_id === selectedCostRate.id ||
                  m.role_name === selectedCostRate.name ||
                  (m.role_id && m.role_id === selectedCostRate.standard_cost_profile_id)
                )
              );
              
              // If mapping found, use mapping's profile; otherwise fall back to cost_rate's own profile
              if (mapping?.standard_cost_profile_id) {
                updates.standard_cost_profile_id = mapping.standard_cost_profile_id;
              } else if (selectedCostRate.standard_cost_profile_id) {
                updates.standard_cost_profile_id = selectedCostRate.standard_cost_profile_id;
              } else {
                updates.standard_cost_profile_id = null;
              }
              
              // Recalculate costs for customer projects with new profile
              const profileId = updates.standard_cost_profile_id;
              if (profileId) {
                const newPis: Record<string, PeriodData> = {};
                const newSprints: Record<string, PeriodData> = {};
                
                if (row.pis) {
                  for (const [piId, piData] of Object.entries(row.pis)) {
                    const pi = pis.find(p => p.id === piId);
                    if (pi && piData) {
                      const costs = calculateCosts(piData.utilization, pi, value as string, currentProjectId, profileId, row.cost_center || null, row.mitarbeiter_id);
                      newPis[piId] = { ...piData, costs };
                    } else {
                      newPis[piId] = piData;
                    }
                  }
                  updates.pis = newPis;
                }
                
                if (row.sprints) {
                  for (const [sprintId, sprintData] of Object.entries(row.sprints)) {
                    const sprint = sprints.find(s => s.id === sprintId);
                    if (sprint && sprintData) {
                      const costs = calculateCosts(sprintData.utilization, sprint, value as string, currentProjectId, profileId, row.cost_center || null, row.mitarbeiter_id);
                      newSprints[sprintId] = { ...sprintData, costs };
                    } else {
                      newSprints[sprintId] = sprintData;
                    }
                  }
                  updates.sprints = newSprints;
                }
              }
            } else if (selectedCostRate) {
              // Internes Vorgehen: set standard_cost_profile_id from cost_rate (role-based)
              updates.standard_cost_profile_id = selectedCostRate.standard_cost_profile_id || null;
                
              // Recalculate costs for internal projects when cost_rate changes
              const newPis: Record<string, PeriodData> = {};
              const newSprints: Record<string, PeriodData> = {};
              
              // Recalculate PI costs
              if (row.pis) {
                for (const [piId, piData] of Object.entries(row.pis)) {
                  const pi = pis.find(p => p.id === piId);
                  if (pi && piData) {
                    const costs = calculateCosts(
                      piData.utilization, 
                      pi, 
                      value as string, // new cost_rate_id
                      row.project_id,
                      updates.standard_cost_profile_id || row.standard_cost_profile_id,
                      row.cost_center || null,
                      row.mitarbeiter_id
                    );
                    newPis[piId] = { ...piData, costs };
                  } else {
                    newPis[piId] = piData;
                  }
                }
                updates.pis = newPis;
              }
              
              // Recalculate Sprint costs
              if (row.sprints) {
                for (const [sprintId, sprintData] of Object.entries(row.sprints)) {
                  const sprint = sprints.find(s => s.id === sprintId);
                  if (sprint && sprintData) {
                    const costs = calculateCosts(
                      sprintData.utilization, 
                      sprint, 
                      value as string, // new cost_rate_id
                      row.project_id,
                      updates.standard_cost_profile_id || row.standard_cost_profile_id,
                      row.cost_center || null,
                      row.mitarbeiter_id
                    );
                    newSprints[sprintId] = { ...sprintData, costs };
                  } else {
                    newSprints[sprintId] = sprintData;
                  }
                }
                updates.sprints = newSprints;
              }
            }
          } else {
            // Only clear standard_cost_profile_id if it's an internal project
            const project = projectsMap.get(row.project_id);
            const isInternalProject = project?.project_type === 'internal';
            if (isInternalProject) {
              updates.standard_cost_profile_id = null;
            }
          }
        }

        // When standard_cost_profile_id changes for customer projects
        // This ensures the cost calculation updates correctly
        if (field === 'standard_cost_profile_id') {
          const project = projectsMap.get(row.project_id);
          const isCustomerProject = project?.project_type === 'customer';
          
          if (isCustomerProject) {
            // For customer projects, changing the profile should trigger recalculation
            const newPis: Record<string, PeriodData> = {};
            const newSprints: Record<string, PeriodData> = {};
            
            // Recalculate PI costs with new profile
            if (row.pis) {
              for (const [piId, piData] of Object.entries(row.pis)) {
                const pi = pis.find(p => p.id === piId);
                if (pi && piData) {
                  const costs = calculateCosts(
                    piData.utilization, 
                    pi, 
                    row.cost_rate_id,
                    row.project_id,
                    value as string, // new standard_cost_profile_id
                    row.cost_center || null,
                    row.mitarbeiter_id
                  );
                  newPis[piId] = { ...piData, costs };
                } else {
                  newPis[piId] = piData;
                }
              }
            updates.pis = newPis;
          }
          
          // Recalculate Sprint costs with new profile
          if (row.sprints) {
            for (const [sprintId, sprintData] of Object.entries(row.sprints)) {
              const sprint = sprints.find(s => s.id === sprintId);
              if (sprint && sprintData) {
                const costs = calculateCosts(
                  sprintData.utilization, 
                  sprint, 
                  row.cost_rate_id,
                  row.project_id,
                  value as string, // new standard_cost_profile_id
                  row.cost_center || null,
                  row.mitarbeiter_id
                );
                newSprints[sprintId] = { ...sprintData, costs };
              } else {
                newSprints[sprintId] = sprintData;
              }
            }
            updates.sprints = newSprints;
          }
        }
      }

        // When mitarbeiter_id changes: set fte_type and cost_center from employee data
        if (field === 'mitarbeiter_id') {
          if (value) {
            const selectedMitarbeiter = allMitarbeiter.find(m => m.id === value);

            if (selectedMitarbeiter) {
              if (selectedMitarbeiter.anstellung) {
                updates.fte_type = selectedMitarbeiter.anstellung;
              }

              // Auto-fill cost center from current year or most recent year
              if (selectedMitarbeiter.cost_centers) {
                const currentYear = new Date().getFullYear().toString();

                // Try current year first, then fallback to most recent year
                let kostenstellenTarifId = selectedMitarbeiter.cost_centers[currentYear];

                if (!kostenstellenTarifId) {
                  // Get all year keys as numbers, sort descending, and get the most recent
                  const years = Object.keys(selectedMitarbeiter.cost_centers).sort((a, b) => Number(b) - Number(a));
                  if (years.length > 0) {
                    kostenstellenTarifId = selectedMitarbeiter.cost_centers[years[0]];
                  }
                }

                if (kostenstellenTarifId) {
                  // Find the KostenstellenTarif to get the actual cost_center_id
                  const kostenstellenTarif = kostenstellenTarife.find(kt => kt.id === kostenstellenTarifId);

                  if (kostenstellenTarif?.cost_center_id) {
                    updates.cost_center = kostenstellenTarif.cost_center_id;
                  }
                }
              }
            }
          }
        }

        // When fte_type changes: reset cost_center if it doesn't match the new fte_type
        if (field === 'fte_type') {
          const currentCostCenter = row.cost_center;
          if (currentCostCenter && value) {
            // Find the KostenstellenTarif for the current cost_center
            const currentKostenstellenTarif = kostenstellenTarife.find(
              (kt: any) => kt.cost_center_id === currentCostCenter
            );
            // If the cost center has a different fte_type, reset it
            if (currentKostenstellenTarif?.fte_type && currentKostenstellenTarif.fte_type !== value) {
              updates.cost_center = '';
            }
          }
        }

        return { ...row, ...updates };
      }
      return row;
    }));
  };

  const getAggregatedUtilizationForPI = useCallback((piId: string, rowData: RowData) => {
    // Get all sprints that belong to this PI from the pre-computed map
    const sprintsInPI = sprintsByPIMap.get(piId) || [];

    // Calculate weighted average utilization based on working days
    // IMPORTANT: Include ALL sprints in the PI, even those with 0% utilization
    let totalWeightedUtilization = 0;
    let totalWorkingDays = 0;

    sprintsInPI.forEach(sprint => {
      if (sprint.start_date && sprint.end_date) {
        const sprintWorkingDays = getWorkingDays(sprint.start_date, sprint.end_date);
        if (sprintWorkingDays > 0) {
          // Get sprint utilization (0 if no data exists)
          const sprintData = rowData.sprints?.[sprint.id!];
          const sprintUtilization = sprintData?.utilization || 0;

          totalWeightedUtilization += sprintUtilization * sprintWorkingDays;
          totalWorkingDays += sprintWorkingDays;
        }
      }
    });

    // Return weighted average
    return totalWorkingDays > 0 ? totalWeightedUtilization / totalWorkingDays : 0;
  }, [sprintsByPIMap, getWorkingDays]);

  const getAggregatedCostsForPI = useCallback((piId: string, rowData: RowData) => {
    // Get all sprints that belong to this PI from the pre-computed map
    const sprintsInPI = sprintsByPIMap.get(piId) || [];

    // Sum up the costs from all sprints in this PI
    let totalCosts = 0;
    sprintsInPI.forEach(sprint => {
      const sprintData = rowData.sprints?.[sprint.id!];
      if (sprintData) {
        totalCosts += sprintData.costs || 0;
      }
    });

    return totalCosts;
  }, [sprintsByPIMap]);

  const checkDeletability = useCallback((rowData: RowData) => {
    if (!rowData) return true;

    const projectIsActive = Array.isArray(activeProjects) ? activeProjects.some(p => p.id === rowData.project_id) : false;
    if (!projectIsActive) return true;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Create period maps for faster lookup
    const sprintMap = new Map(sprints.map(s => [s.id, s]));

    const checkPeriodUtilization = (periodsData: Record<string, PeriodData>, periodMap: Map<string | undefined, ProgramIncrementDTO | SprintDTO>) => {
      if (!periodsData) return true;

      for (const periodId in periodsData) {
        const periodValue = periodsData[periodId];
        if (periodValue && periodValue.utilization > 0) {
          const period = periodMap.get(periodId);
          if (period && new Date(period.start_date) <= today) {
            return false;
          }
        }
      }
      return true;
    };

    // Check if sprints are deletable (any sprint with utilization in past/current)
    const sprintsDeletable = checkPeriodUtilization(rowData.sprints, sprintMap);
    if (!sprintsDeletable) return false;

    // Check ALL PIs (not just those in rowData.pis) for aggregated utilization
    // This is important because sprints might have data but PI might not
    if (Array.isArray(pis)) {
      for (const pi of pis) {
        const isPastOrCurrent = new Date(pi.start_date) <= today;
        if (!isPastOrCurrent) continue;

        // Calculate aggregated utilization from sprints in this PI
        const aggregatedUtilization = getAggregatedUtilizationForPI(pi.id!, rowData);

        // If PI is in past/current and has aggregated utilization > 0, not deletable
        if (aggregatedUtilization > 0) {
          return false;
        }

        // Also check stored PI value (if it exists)
        const piData = rowData.pis?.[pi.id!];
        if (piData && piData.utilization > 0) {
          return false;
        }
      }
    }

    return true;
  }, [activeProjects, pis, sprints, getAggregatedUtilizationForPI]);

  useEffect(() => {
    if (!isLoading && selectedProgram) {
      const deletabilityMap: Record<string, boolean> = {};
      const allRows = [
        ...Object.entries(planningData).map(([id, data]) => ({ id, data })),
        ...draftRows.map(row => ({ id: row.id, data: row }))
      ];

      allRows.forEach(item => {
        deletabilityMap[item.id] = checkDeletability(item.data);
      });
      setRowDeletability(deletabilityMap);
    }
  }, [planningData, draftRows, selectedProgram, isLoading, checkDeletability]);

  const handleEditRow = (rowId: string) => {
    setOriginalDataForEdit(prev => ({
      ...prev,
      [rowId]: JSON.parse(JSON.stringify(planningData[rowId]))
    }));
    setEditingRows(prev => new Set(prev).add(rowId));
    
    // Trigger column width recalculation after edit mode is activated
    // Multiple measurements to ensure layout is complete
    setTimeout(measureAndUpdateColumnWidths, 0);
    setTimeout(measureAndUpdateColumnWidths, 50);
    setTimeout(measureAndUpdateColumnWidths, 150);
  };

  const handleConfirmEdit = (rowId: string) => {
    const rowData = planningData[rowId];
    if (!rowData) return;

    // GUARD: A saved row must never be confirmed while it is incomplete.
    // Changing the team clears the role (cost_rate_id); if the edit were
    // confirmed without re-selecting a role, the row would be silently
    // dropped during save (delete-all + recreate), making it disappear.
    // We therefore block confirmation until team AND role are set again.
    if (!rowData.team_id) {
      toast.error(
        <div className="text-black">
          <div className="font-semibold mb-1">Team fehlt</div>
          <div className="text-sm">
            Bitte wähle ein Team aus, bevor du die Änderungen bestätigst.
          </div>
        </div>,
        {
          duration: 5000,
          style: { background: '#FEE2E2', border: '1px solid #EF4444' },
        }
      );
      return;
    }

    if (!rowData.cost_rate_id) {
      toast.error(
        <div className="text-black">
          <div className="font-semibold mb-1">Rolle fehlt</div>
          <div className="text-sm">
            Durch den Teamwechsel wurde die Rolle zurückgesetzt. Bitte wähle eine
            Rolle aus, bevor du die Änderungen bestätigst, sonst kann die Zeile
            nicht gespeichert werden.
          </div>
        </div>,
        {
          duration: 6000,
          style: { background: '#FEE2E2', border: '1px solid #EF4444' },
        }
      );
      return;
    }

    // Check if this is an internal project without cost center
    const project = projectsMap.get(rowData.project_id);
    const isInternalProject = project?.project_type === 'internal';
    
    if (isInternalProject && !rowData.cost_center) {
      toast.error(
        <div className="text-black">
          <div className="font-semibold mb-1">Kostenstelle fehlt</div>
          <div className="text-sm">
            Bitte definiere die Kostenstelle der geplanten Rolle. Falls die Kostenstelle noch nicht klar ist, verwende die generische KST <strong>0000000</strong> für interne oder <strong>0000001</strong> für externe Rollen.
          </div>
        </div>,
        {
          duration: 5000,
          style: {
            background: '#FEE2E2',
            border: '1px solid #EF4444',
          },
        }
      );
      // Do NOT confirm the edit - user must fill in cost center first
      return;
    }

    // All validations passed - confirm the edit
    setEditingRows(prev => {
      const newSet = new Set(prev);
      newSet.delete(rowId);
      return newSet;
    });
    setOriginalDataForEdit(prev => {
      const newOriginals = { ...prev };
      delete newOriginals[rowId];
      return newOriginals;
    });
    
    // Trigger column width recalculation after edit mode is deactivated
    setTimeout(measureAndUpdateColumnWidths, 0);
    setTimeout(measureAndUpdateColumnWidths, 50);
  };

  const handleCancelEdit = (rowId: string) => {
    setPlanningData(prev => ({
      ...prev,
      [rowId]: originalDataForEdit[rowId]
    }));

    // The row was reverted to its original state -> no longer counts as modified.
    setModifiedRowKeys(prev => {
      if (!prev.has(rowId)) return prev;
      const next = new Set(prev);
      next.delete(rowId);
      return next;
    });

    setEditingRows(prev => {
      const newSet = new Set(prev);
      newSet.delete(rowId);
      return newSet;
    });
    setOriginalDataForEdit(prev => {
      const newOriginals = { ...prev };
      delete newOriginals[rowId];
      return newOriginals;
    });
    
    // Trigger column width recalculation after edit mode is cancelled
    setTimeout(measureAndUpdateColumnWidths, 0);
    setTimeout(measureAndUpdateColumnWidths, 50);
  };

  const handleUpdateEditingRow = (rowId: string, field: string, value: any) => {
    // Editing a field of an existing row -> track it as modified for the count.
    setModifiedRowKeys(prev => {
      if (prev.has(rowId)) return prev;
      const next = new Set(prev);
      next.add(rowId);
      return next;
    });
    setPlanningData(prev => {
      const row = prev[rowId];
      if (!row) return prev;

      const updates: any = { [field]: value };

      // --- 1. When PROJECT changes: clear team, role, and downstream ---
      if (field === 'project_id') {
        updates.team_id = '';
        updates.cost_rate_id = '';
        updates.standard_cost_profile_id = null;
        updates.mitarbeiter_id = null;
        updates.cost_center = '';
        updates.fte_type = 'intern';
      }

      // --- 2. When TEAM changes: clear role and downstream ---
      if (field === 'team_id') {
        updates.cost_rate_id = '';
        updates.standard_cost_profile_id = null;
      }

      // --- 3. When ROLLE (cost_rate_id) changes ---
      if (field === 'cost_rate_id') {
        const currentProjectId = updates.project_id ?? row.project_id;
        const project = projectsMap.get(currentProjectId);
        const isCustomerProject = project?.project_type === 'customer';
        
        if (value) {
          const selectedCostRate = costRates.find(cr => cr.id === value);

          if (isCustomerProject && selectedCostRate) {
            // Kundenvorgehen: derive profile from ServiceTypeMapping (Rolle → Einsatzprofil)
            const mapping = serviceTypeMappings.find(
              (m: any) => m.is_active !== false && (
                m.role_id === selectedCostRate.id ||
                m.role_name === selectedCostRate.name ||
                (m.role_id && m.role_id === selectedCostRate.standard_cost_profile_id)
              )
            );
            
            // If mapping found, use mapping's profile; otherwise fall back to cost_rate's own profile
            if (mapping?.standard_cost_profile_id) {
              updates.standard_cost_profile_id = mapping.standard_cost_profile_id;
            } else if (selectedCostRate.standard_cost_profile_id) {
              updates.standard_cost_profile_id = selectedCostRate.standard_cost_profile_id;
            } else {
              updates.standard_cost_profile_id = null;
            }
            
            // Recalculate costs for customer projects with new profile
            const profileId = updates.standard_cost_profile_id;
            if (profileId) {
              const newPis: Record<string, PeriodData> = {};
              const newSprints: Record<string, PeriodData> = {};
              
              if (row.pis) {
                for (const [piId, piData] of Object.entries(row.pis)) {
                  const pi = pis.find(p => p.id === piId);
                  if (pi && piData) {
                    const costs = calculateCosts(piData.utilization, pi, value as string, currentProjectId, profileId, row.cost_center || null, row.mitarbeiter_id);
                    newPis[piId] = { ...piData, costs };
                  } else {
                    newPis[piId] = piData;
                  }
                }
                updates.pis = newPis;
              }
              
              if (row.sprints) {
                for (const [sprintId, sprintData] of Object.entries(row.sprints)) {
                  const sprint = sprints.find(s => s.id === sprintId);
                  if (sprint && sprintData) {
                    const costs = calculateCosts(sprintData.utilization, sprint, value as string, currentProjectId, profileId, row.cost_center || null, row.mitarbeiter_id);
                    newSprints[sprintId] = { ...sprintData, costs };
                  } else {
                    newSprints[sprintId] = sprintData;
                  }
                }
                updates.sprints = newSprints;
              }
            }
          } else if (selectedCostRate) {
            // Internes Vorgehen: set standard_cost_profile_id from cost_rate (role-based)
            updates.standard_cost_profile_id = selectedCostRate.standard_cost_profile_id || null;
            
            // Recalculate costs for internal projects when cost_rate changes
            const newPis: Record<string, PeriodData> = {};
            const newSprints: Record<string, PeriodData> = {};
            
            // Recalculate PI costs
            if (row.pis) {
              for (const [piId, piData] of Object.entries(row.pis)) {
                const pi = pis.find(p => p.id === piId);
                if (pi && piData) {
                  const costs = calculateCosts(
                    piData.utilization, 
                    pi, 
                    value as string, // new cost_rate_id
                    row.project_id,
                    updates.standard_cost_profile_id || row.standard_cost_profile_id,
                    row.cost_center || null,
                    row.mitarbeiter_id
                  );
                  newPis[piId] = { ...piData, costs };
                } else {
                  newPis[piId] = piData;
                }
              }
              updates.pis = newPis;
            }
            
            // Recalculate Sprint costs
            if (row.sprints) {
              for (const [sprintId, sprintData] of Object.entries(row.sprints)) {
                const sprint = sprints.find(s => s.id === sprintId);
                if (sprint && sprintData) {
                  const costs = calculateCosts(
                    sprintData.utilization, 
                    sprint, 
                    value as string, // new cost_rate_id
                    row.project_id,
                    updates.standard_cost_profile_id || row.standard_cost_profile_id,
                    row.cost_center || null,
                    row.mitarbeiter_id
                  );
                  newSprints[sprintId] = { ...sprintData, costs };
                } else {
                  newSprints[sprintId] = sprintData;
                }
              }
              updates.sprints = newSprints;
            }
          }
        } else {
          // Clear cost_rate: only clear standard_cost_profile_id if it's an internal project
          const project = projectsMap.get(row.project_id);
          const isInternalProject = project?.project_type === 'internal';
          if (isInternalProject) {
            updates.standard_cost_profile_id = null;
          }
        }
      }

      // When standard_cost_profile_id changes for customer projects
      // This ensures the cost calculation updates correctly
      if (field === 'standard_cost_profile_id') {
        const project = projectsMap.get(row.project_id);
        const isCustomerProject = project?.project_type === 'customer';
        
        if (isCustomerProject) {
          // For customer projects, changing the profile should trigger recalculation
          const newPis: Record<string, PeriodData> = {};
          const newSprints: Record<string, PeriodData> = {};
        
          // Recalculate PI costs with new profile
          if (row.pis) {
            for (const [piId, piData] of Object.entries(row.pis)) {
              const pi = pis.find(p => p.id === piId);
              if (pi && piData) {
                const costs = calculateCosts(
                  piData.utilization, 
                  pi, 
                  row.cost_rate_id,
                  row.project_id,
                  value as string, // new standard_cost_profile_id
                  row.cost_center || null,
                  row.mitarbeiter_id
                );
                newPis[piId] = { ...piData, costs };
              } else {
                newPis[piId] = piData;
              }
            }
            updates.pis = newPis;
          }
          
          // Recalculate Sprint costs with new profile
          if (row.sprints) {
            for (const [sprintId, sprintData] of Object.entries(row.sprints)) {
              const sprint = sprints.find(s => s.id === sprintId);
              if (sprint && sprintData) {
                const costs = calculateCosts(
                  sprintData.utilization, 
                  sprint, 
                  row.cost_rate_id,
                  row.project_id,
                  value as string, // new standard_cost_profile_id
                  row.cost_center || null,
                  row.mitarbeiter_id
                );
                newSprints[sprintId] = { ...sprintData, costs };
              } else {
                newSprints[sprintId] = sprintData;
              }
            }
          updates.sprints = newSprints;
        }
        }
      }

      // When mitarbeiter_id changes: set fte_type and cost_center from employee data
      if (field === 'mitarbeiter_id') {
        if (value) {
          const selectedMitarbeiter = allMitarbeiter.find(m => m.id === value);

          if (selectedMitarbeiter) {
            if (selectedMitarbeiter.anstellung) {
              updates.fte_type = selectedMitarbeiter.anstellung;
            }

            // Auto-fill cost center from current year or most recent year
            if (selectedMitarbeiter.cost_centers) {
              const currentYear = new Date().getFullYear().toString();

              // Try current year first, then fallback to most recent year
              let kostenstellenTarifId = selectedMitarbeiter.cost_centers[currentYear];

              if (!kostenstellenTarifId) {
                // Get all year keys as numbers, sort descending, and get the most recent
                const years = Object.keys(selectedMitarbeiter.cost_centers).sort((a, b) => Number(b) - Number(a));
                if (years.length > 0) {
                  kostenstellenTarifId = selectedMitarbeiter.cost_centers[years[0]];
                }
              }

              if (kostenstellenTarifId) {
                // Find the KostenstellenTarif to get the actual cost_center_id
                const kostenstellenTarif = kostenstellenTarife.find(kt => kt.id === kostenstellenTarifId);

                if (kostenstellenTarif?.cost_center_id) {
                  updates.cost_center = kostenstellenTarif.cost_center_id;
                }
              }
            }
          }
        }
      }

      // When fte_type changes: reset cost_center if it doesn't match the new fte_type
      if (field === 'fte_type') {
        const currentCostCenter = row.cost_center;
        if (currentCostCenter && value) {
          // Find the KostenstellenTarif for the current cost_center
          const currentKostenstellenTarif = kostenstellenTarife.find(
            (kt: any) => kt.cost_center_id === currentCostCenter
          );
          // If the cost center has a different fte_type, reset it
          if (currentKostenstellenTarif?.fte_type && currentKostenstellenTarif.fte_type !== value) {
            updates.cost_center = '';
          }
        }
      }

      return {
        ...prev,
        [rowId]: { ...row, ...updates }
      };
    });
  };

  // ---------------------------------------------------------------------------
  // Team-/Projektwechsel mit Ist-Daten-Prüfung
  // ---------------------------------------------------------------------------

  /** Wendet einen Team-Wechsel auf die passende Datenquelle an. */
  const applyTeamChange = (rowId: string, isDraft: boolean, newTeamId: string) => {
    if (isDraft) {
      handleUpdateDraftRow(rowId, "team_id", newTeamId);
    } else {
      handleUpdateEditingRow(rowId, "team_id", newTeamId);
    }
  };

  /** Wendet einen Projekt-Wechsel auf die passende Datenquelle an. */
  const applyProjectChange = (rowId: string, isDraft: boolean, newProjectId: string) => {
    if (isDraft) {
      handleUpdateDraftRow(rowId, "project_id", newProjectId);
    } else {
      handleUpdateEditingRow(rowId, "project_id", newProjectId);
    }
  };

  /**
   * Wird beim Ändern des Teams im Dropdown aufgerufen. Entscheidet anhand der
   * Ist-Daten, ob direkt geändert werden kann (Fall 1) oder ob zuvor ein
   * Hinweis-Modal angezeigt werden muss (Fall 2.1 / 2.2).
   */
  const requestTeamChange = (rowId: string, isDraft: boolean, newTeamId: string) => {
    const row = isDraft
      ? draftRows.find(r => r.id === rowId)
      : planningData[rowId];

    if (!row) {
      applyTeamChange(rowId, isDraft, newTeamId);
      return;
    }

    // Prüfen, ob für den Mitarbeiter in diesem Projekt Ist-Daten vorhanden sind.
    // Die Verknüpfung erfolgt indirekt über das PSP-Element ("Allg. Empfänger")
    // -> Epic -> Projekt, daher den Resolver verwenden (project_id auf dem
    // Ist-Datensatz selbst ist nicht gesetzt).
    const mitarbeiter = row.mitarbeiter_id ? mitarbeiterMap.get(row.mitarbeiter_id) : null;
    const hasActualDataForEmployee = !!mitarbeiter && employeeHasActualDataForProject(
      mitarbeiter.personal_number,
      row.project_id
    );

    // Fall 1: keine Ist-Werte für den Mitarbeiter in diesem Projekt -> direkt ändern, kein Hinweis.
    if (!hasActualDataForEmployee) {
      applyTeamChange(rowId, isDraft, newTeamId);
      return;
    }

    // Fall 2: mindestens ein Ist-Wert vorhanden für den Mitarbeiter in diesem Projekt.
    const teamCount = countEmployeeTeamsInProject(
      row.mitarbeiter_id,
      row.project_id,
      rowId,
      isDraft
    );

    const teamName = teamsMap.get(newTeamId)?.name || "—";

    setTeamChangeConfirm({
      rowId,
      isDraft,
      newTeamId,
      teamName,
      // Fall 2.2: bereits einem anderen Team zugeordnet -> nach Zuteilung > 1.
      multipleTeams: teamCount >= 1,
    });
  };

  /**
   * Wird beim Ändern des Projekts im Dropdown aufgerufen. Falls dem bisherigen
   * Projekt Ist-Daten zugeordnet sind, wird zunächst ein Hinweis-Modal
   * angezeigt (Fall 3.2), andernfalls wird direkt geändert (Fall 3.1).
   */
  const requestProjectChange = (rowId: string, isDraft: boolean, newProjectId: string) => {
    const row = isDraft
      ? draftRows.find(r => r.id === rowId)
      : planningData[rowId];

    if (!row) {
      applyProjectChange(rowId, isDraft, newProjectId);
      return;
    }

    // Prüfen, ob für den Mitarbeiter im bisherigen Projekt Ist-Daten vorhanden
    // sind. Verknüpfung indirekt über PSP-Element -> Epic -> Projekt.
    const mitarbeiter = row.mitarbeiter_id ? mitarbeiterMap.get(row.mitarbeiter_id) : null;
    const hasActualDataForEmployee = !!mitarbeiter && employeeHasActualDataForProject(
      mitarbeiter.personal_number,
      row.project_id
    );

    // Fall 3.1: keine Ist-Daten für den Mitarbeiter im bisherigen Projekt -> direkt ändern.
    if (!hasActualDataForEmployee) {
      applyProjectChange(rowId, isDraft, newProjectId);
      return;
    }

    // Fall 3.2: bisheriges Projekt hat Ist-Daten für den Mitarbeiter -> Hinweis-Modal anzeigen.
    const prevProject = projectsMap.get(row.project_id);
    const previousProjectName =
      prevProject?.internal_id || prevProject?.name || "—";

    setProjectChangeConfirm({
      rowId,
      isDraft,
      newProjectId,
      previousProjectName,
    });
  };

  const confirmTeamChange = () => {
    if (!teamChangeConfirm) return;
    applyTeamChange(
      teamChangeConfirm.rowId,
      teamChangeConfirm.isDraft,
      teamChangeConfirm.newTeamId
    );
    setTeamChangeConfirm(null);
  };

  const confirmProjectChange = () => {
    if (!projectChangeConfirm) return;
    applyProjectChange(
      projectChangeConfirm.rowId,
      projectChangeConfirm.isDraft,
      projectChangeConfirm.newProjectId
    );
    setProjectChangeConfirm(null);
  };

  const handleDuplicateRow = useCallback((row: { key: string; data: RowData; isDraft: boolean }) => {
    const newId = `new-${Date.now()}-${Math.random().toString(36).substring(2)}`;

    const duplicationData = { ...row.data };

    setDraftRows(prev => [
      ...prev,
      {
        ...duplicationData,
        id: newId,
        isConfirmed: false,
        row_group_id: duplicationData.mitarbeiter_id ? null : `row-${Date.now()}-${Math.random().toString(36).substring(2)}`,
      }
    ]);
  }, []);

  const handleDeleteRow = async (rowId: string) => {
    const rowData = planningData[rowId];
    if (!rowData) return;

    const isDeletable = checkDeletability(rowData);
    if (!isDeletable) {
      // Show a more prominent error message with black text
      toast.error(
        <div className="text-black font-medium">
          <div className="font-semibold text-base mb-1">Löschen nicht möglich</div>
          <div className="text-sm">
            Diese Planungszeile kann nicht gelöscht werden, da bereits Planungen in laufenden oder vergangenen Perioden existieren. Sie können sie stattdessen deaktivieren.
          </div>
        </div>,
        {
          duration: 6000,
          style: {
            background: '#FEE2E2',
            border: '1px solid #EF4444',
          },
        }
      );
      return;
    }

    // Build a description for the confirmation dialog
    const team = teamsMap.get(rowData.team_id);
    const costRate = costRatesMap.get(rowData.cost_rate_id);
    const mitarbeiter = rowData.mitarbeiter_id ? mitarbeiterMap.get(rowData.mitarbeiter_id) : null;
    
    let description = "";
    if (mitarbeiter) {
      description = `${mitarbeiter.first_name} ${mitarbeiter.last_name}`;
    }
    if (costRate) {
      description += description ? ` (${costRate.name})` : costRate.name;
    }
    if (team) {
      description += description ? ` - Team: ${team.name}` : `Team: ${team.name}`;
    }
    
    // Show confirmation dialog
    setDeleteConfirmDialog({
      open: true,
      rowId: rowId,
      rowDescription: description || "Planungszeile",
    });
  };

  const executeDeleteRow = async (rowId: string) => {
    const rowData = planningData[rowId];
    if (!rowData) return;

    setIsLoading(true);

    try {
      console.log(`🗑️ Deleting row ${rowId}...`);
      console.log(`📋 Row data:`, {
        project_id: rowData.project_id,
        team_id: rowData.team_id,
        cost_rate_id: rowData.cost_rate_id,
        mitarbeiter_id: rowData.mitarbeiter_id,
        cost_center: rowData.cost_center,
      });

      // Use bulk delete by criteria to ensure ALL resource plans for this row are deleted
      // This is more reliable than deleting by individual IDs
      const deleteParams = new URLSearchParams({
        programId: selectedProgram!.id!,
        teamId: rowData.team_id,
        costRateId: rowData.cost_rate_id,
      });

      if (rowData.project_id) {
        deleteParams.set('projectId', rowData.project_id);
      }

      // Handle mitarbeiterId - explicitly set "null" if not present
      if (rowData.mitarbeiter_id) {
        deleteParams.set('mitarbeiterId', rowData.mitarbeiter_id);
      } else {
        deleteParams.set('mitarbeiterId', 'null');
      }

      // Handle costCenter - explicitly set "null" if not present or empty
      if (rowData.cost_center && rowData.cost_center.trim() !== '') {
        deleteParams.set('costCenter', rowData.cost_center);
      } else {
        deleteParams.set('costCenter', 'null');
      }

      const response = await fetch(`/api/resource-plans-v2?${deleteParams.toString()}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Löschen fehlgeschlagen');
      }

      const result = await response.json();
      console.log(`✅ Delete successful:`, result);

      // Remove from local state immediately
      setPlanningData(prev => {
        const newData = { ...prev };
        delete newData[rowId];
        return newData;
      });

      toast.success(`Planungszeile erfolgreich gelöscht (${result.deletedCount || 0} Einträge)`);

      // NO fetchProgramData call here - we trust the local state update
      // This prevents the "ghost row" issue where the row reappears briefly
      
    } catch (error) {
      console.error("Error deleting row:", error);
      toast.error(error instanceof Error ? error.message : "Fehler beim Löschen der Planungszeile");
      
      // Only refresh data on error to restore consistent state
      if (selectedProgram?.id) {
        await fetchProgramData(selectedProgram.id);
      }
    } finally {
      setIsLoading(false);
    }
  };

  // costCenterOptions must be defined before filteredRows (which uses it in search)
  const costCenterOptions = useMemo(() => {
    const options = [{ value: "", label: "# (Leer)" }];
    kostenstellenTarife.forEach((kt: any) => {
      const label = kt.name ? `${kt.cost_center_id} - ${kt.name}` : `${kt.cost_center_id} - (KS-Name folgt)`;
      options.push({
        value: kt.cost_center_id,
        label: label
      });
    });
    return options;
  }, [kostenstellenTarife]);

  const filteredRows = useMemo(() => {
    const allRows: Array<{ key: string; data: RowData; isDraft: boolean }> = [];

    // Add draft rows first (they appear at the top)
    draftRows.forEach(row => {
      allRows.push({ key: row.id, data: row, isDraft: true });
    });

    // Then add saved rows
    Object.entries(planningData).forEach(([key, data]) => {
      allRows.push({ key, data, isDraft: false });
    });

    return allRows.filter(({ data, isDraft }) => {
      if (!isDraft && filterProject !== "all" && data.project_id !== filterProject) return false;
      if (!showInactiveRows && data.is_active === false) return false;

      if (hideEmptyRows && !isDraft) {
        const periodType = viewMode === 'sprint' ? 'sprints' : 'pis';
        if (viewMode === 'sprint') {
          // In Detailplanung: nur Sprints des ausgewählten PIs prüfen
          const sprintIdsInView = new Set(filteredSprintsForDetail.map(s => s.id));
          const hasValues = Object.entries(data.sprints || {}).some(([sprintId, p]: [string, any]) =>
            p && p.utilization > 0 && sprintIdsInView.has(sprintId)
          );
          if (!hasValues) return false;
        } else {
          const hasValues = Object.values(data[periodType] || {}).some((p: any) => p && p.utilization > 0);
          if (!hasValues) return false;
        }
      }

      // Search filter: search across multiple fields
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        
        // Get display values for search
        const team = teamsMap.get(data.team_id);
        const mitarbeiter = allMitarbeiter.find(m => m.id === data.mitarbeiter_id);
        const costRate = costRatesMap.get(data.cost_rate_id);
        const profile = rolesMap.get(data.standard_cost_profile_id || '');
        const costCenterOption = costCenterOptions.find(opt => opt.value === data.cost_center);
        
        const searchableFields = [
          team?.name || '',
          mitarbeiter?.first_name || '',
          mitarbeiter?.last_name || '',
          `${mitarbeiter?.first_name || ''} ${mitarbeiter?.last_name || ''}`,
          `${mitarbeiter?.last_name || ''} ${mitarbeiter?.first_name || ''}`,
          costRate?.name || '',
          profile?.name || '',
          data.fte_type || '',
          data.cost_center || '',
          costCenterOption?.label || '',
        ].map(f => f.toLowerCase());
        
        const matchesSearch = searchableFields.some(field => field.includes(query));
        if (!matchesSearch) return false;
      }

      return true;
    }).sort((a, b) => {
      // Draft rows always stay at the top, sorted among themselves by their ID
      if (a.isDraft && b.isDraft) return a.key.localeCompare(b.key);
      if (a.isDraft) return -1;
      if (b.isDraft) return 1;
      // Saved rows are always sorted by their key (ID) to ensure stable order
      return a.key.localeCompare(b.key);
    });
  }, [planningData, draftRows, filterProject, showInactiveRows, hideEmptyRows, viewMode, filteredSprintsForDetail, searchQuery, teamsMap, allMitarbeiter, costRatesMap, rolesMap, costCenterOptions]);

  const periods = viewMode === 'sprint' ? filteredSprintsForDetail : pis;

  /**
   * Rekalkulation ("Planung aktualisieren").
   *
   * Berechnet Zeit und Kosten für die aktuell SICHTBAREN Einträge der unteren
   * Tabelle neu, so als ob die Daten frisch erfasst würden. Eine Rekalkulation
   * ist nötig, wenn sich zugrunde liegende Daten geändert haben:
   *   - Abwesenheiten (bearbeitet / gelöscht / neu genehmigt)
   *   - Standardkalender (Feiertage / Abwesenheiten)
   *   - Programmkonfiguration (Sprints / PIs)
   *
   * Wichtige Regeln:
   *   - Nur sichtbare, gespeicherte Zeilen (filteredRows ohne Drafts) werden
   *     neu berechnet. Nicht sichtbare Zeilen bleiben in planningData unberührt
   *     und werden beim Speichern unverändert zurückgeschrieben.
   *   - Es werden sowohl die Grobplanung (PIs) als auch die Detailplanung
   *     (Sprints) aktualisiert.
   *   - Es gehen KEINE Daten verloren: Die eingegebenen Auslastungswerte
   *     (utilization) der jeweiligen Ebene bleiben erhalten – es werden nur die
   *     Kosten/Zeiten auf Basis der aktuellen Kalender-, Abwesenheits- und
   *     Tarifdaten neu berechnet.
   *   - Detailplanung wird NICHT durch die Grobplanung überschrieben: PI- und
   *     Sprint-Kosten werden jeweils aus ihrer EIGENEN gespeicherten Auslastung
   *     berechnet. PI-Werte werden nicht auf die Sprints verteilt. Wenn ein PI
   *     bereits konkrete Sprint-Werte besitzt, aggregiert der Speichervorgang
   *     diese ohnehin korrekt in den PI.
   */
  const handleRecalculate = useCallback(async () => {
    if (!selectedProgram) {
      toast.error("Bitte wählen Sie zuerst ein Programm aus.");
      return;
    }

    // Nur sichtbare, bereits gespeicherte Zeilen (keine Draft-Zeilen).
    const visibleSavedRowKeys = filteredRows
      .filter(({ isDraft }) => !isDraft)
      .map(({ key }) => key);

    if (visibleSavedRowKeys.length === 0) {
      toast.warning("Keine sichtbaren Einträge zum Aktualisieren.");
      return;
    }

    setIsRecalculating(true);
    setIsLoading(true);

    try {
      let recalculatedRowCount = 0;

      // 1) Kosten/Zeiten der sichtbaren Zeilen in planningData neu berechnen.
      //    Auslastungen bleiben unverändert – nur die Kosten werden anhand der
      //    aktuellen Kalender-/Abwesenheits-/Tarifdaten neu gerechnet.
      const updatedPlanningData: Record<string, RowData> = {};

      Object.entries(planningData).forEach(([rowKey, rowData]) => {
        if (!visibleSavedRowKeys.includes(rowKey)) {
          // Nicht sichtbare Zeilen bleiben unverändert.
          updatedPlanningData[rowKey] = rowData;
          return;
        }

        // Grobplanung: jede PI-Kosten aus ihrer eigenen Auslastung neu rechnen.
        const newPis: Record<string, PeriodData> = {};
        Object.entries(rowData.pis || {}).forEach(([piId, piData]) => {
          const pi = pis.find(p => p.id === piId);
          if (pi && piData) {
            const costs = calculateCosts(
              piData.utilization,
              pi,
              rowData.cost_rate_id,
              rowData.project_id,
              rowData.standard_cost_profile_id,
              rowData.cost_center || null,
              rowData.mitarbeiter_id,
            );
            newPis[piId] = { ...piData, costs };
          } else {
            newPis[piId] = piData;
          }
        });

        // Detailplanung: jede Sprint-Kosten aus ihrer eigenen Auslastung neu
        // rechnen. Die konkreten Sprint-Werte bleiben damit erhalten und werden
        // NICHT durch eine PI-Verteilung überschrieben.
        const newSprints: Record<string, PeriodData> = {};
        Object.entries(rowData.sprints || {}).forEach(([sprintId, sprintData]) => {
          const sprint = sprints.find(s => s.id === sprintId);
          if (sprint && sprintData) {
            const costs = calculateCosts(
              sprintData.utilization,
              sprint,
              rowData.cost_rate_id,
              rowData.project_id,
              rowData.standard_cost_profile_id,
              rowData.cost_center || null,
              rowData.mitarbeiter_id,
            );
            newSprints[sprintId] = { ...sprintData, costs };
          } else {
            newSprints[sprintId] = sprintData;
          }
        });

        updatedPlanningData[rowKey] = {
          ...rowData,
          pis: newPis,
          sprints: newSprints,
        };
        recalculatedRowCount++;
      });

      // 2) State aktualisieren und sichtbare Zeilen als geändert markieren,
      //    damit die anschließende Speicherung die neuen Kosten persistiert.
      setPlanningData(updatedPlanningData);

      // 3) Persistieren: Aufbau der Pläne analog zum normalen Speichervorgang,
      //    aber mit den frisch berechneten Daten. Da der Endpunkt nach dem
      //    Muster "delete all + recreate" arbeitet, senden wir ALLE Zeilen
      //    (sichtbare = neu berechnet, nicht sichtbare = unverändert), damit
      //    keine Daten verloren gehen.
      const plansToCreate: any[] = [];

      for (const [rowKey, rowData] of Object.entries(updatedPlanningData)) {
        if (!rowData.cost_rate_id || !rowData.team_id) {
          continue;
        }

        let effectiveFteType: string | null = rowData.fte_type || null;
        if (!effectiveFteType && rowData.mitarbeiter_id) {
          const mitarbeiter = allMitarbeiter.find(m => m.id === rowData.mitarbeiter_id);
          if (mitarbeiter?.anstellung) {
            effectiveFteType = mitarbeiter.anstellung;
          }
        }
        if (!effectiveFteType) {
          effectiveFteType = "intern";
        }

        const basePlan = {
          programId: selectedProgram.id!,
          projectId: rowData.project_id || null,
          costRateId: rowData.cost_rate_id,
          teamId: rowData.team_id,
          fteType: effectiveFteType,
          mitarbeiterId: rowData.mitarbeiter_id || null,
          costCenter: rowData.cost_center || null,
          planningDate: new Date().toISOString().split('T')[0],
          isActive: rowData.is_active !== false,
          roleId: null,
          baselineId: null,
        };

        let hasAnyPlan = false;

        // Detailplanung: alle Sprints mit Auslastung > 0 schreiben.
        if (rowData.sprints) {
          for (const [sprintId, plan] of Object.entries(rowData.sprints)) {
            if (plan && plan.utilization > 0) {
              const sprint = sprints.find(s => s.id === sprintId);
              if (sprint) {
                plansToCreate.push({
                  ...basePlan,
                  planningLevel: 'detailed',
                  sprintId: sprintId,
                  piId: null,
                  utilizationPercentage: plan.utilization,
                  calculatedCosts: plan.costs,
                });
                hasAnyPlan = true;
              }
            }
          }
        }

        // Grobplanung: PI-Werte. Wenn Sprint-Daten vorhanden sind, werden diese
        // (gewichtet) in den PI aggregiert – die Detailplanung hat damit Vorrang
        // und überschreibt die Grobplanung nicht umgekehrt.
        for (const pi of pis) {
          const piId = pi.id!;
          const existingPiData = rowData.pis?.[piId];
          const piUtilization = existingPiData?.utilization || 0;
          const piCosts = existingPiData?.costs || 0;

          const sprintsInPI = sprints.filter(s => s.program_increment_id === piId);
          let totalWeightedUtilization = 0;
          let totalWorkingDays = 0;
          let aggregatedCosts = 0;
          let hasSprintData = false;

          sprintsInPI.forEach(sprint => {
            if (sprint.start_date && sprint.end_date) {
              const sprintWorkingDays = getWorkingDays(sprint.start_date, sprint.end_date);
              if (sprintWorkingDays > 0) {
                const sprintData = rowData.sprints?.[sprint.id!];
                const sprintUtilization = sprintData?.utilization || 0;
                totalWeightedUtilization += sprintUtilization * sprintWorkingDays;
                totalWorkingDays += sprintWorkingDays;
                if (sprintData && sprintData.utilization > 0) {
                  aggregatedCosts += sprintData.costs;
                  hasSprintData = true;
                }
              }
            }
          });

          const aggregatedUtilization = totalWorkingDays > 0 && hasSprintData
            ? totalWeightedUtilization / totalWorkingDays
            : 0;

          const finalUtilization = hasSprintData && aggregatedUtilization > 0
            ? aggregatedUtilization
            : piUtilization;
          const finalCosts = hasSprintData && aggregatedCosts > 0
            ? aggregatedCosts
            : piCosts;

          if (finalUtilization > 0) {
            plansToCreate.push({
              ...basePlan,
              planningLevel: 'rough',
              piId: piId,
              sprintId: null,
              utilizationPercentage: finalUtilization,
              calculatedCosts: finalCosts,
            });
            hasAnyPlan = true;
          }
        }

        // Konfigurationszeile ohne Auslastung erhalten (analog performSave).
        if (!hasAnyPlan) {
          if (pis.length > 0) {
            const firstPi = pis[0];
            plansToCreate.push({
              ...basePlan,
              planningLevel: 'rough',
              piId: firstPi.id,
              sprintId: null,
              utilizationPercentage: 0,
              calculatedCosts: 0,
            });
          } else if (sprints.length > 0) {
            const firstSprint = sprints[0];
            plansToCreate.push({
              ...basePlan,
              planningLevel: 'detailed',
              sprintId: firstSprint.id,
              piId: null,
              utilizationPercentage: 0,
              calculatedCosts: 0,
            });
          }
        }
      }

      const response = await fetch('/api/resource-plans-v2', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          programId: selectedProgram.id,
          plans: plansToCreate,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        const errorMessage = errorData.message
          ? errorData.message
          : errorData.details
            ? `Validierung fehlgeschlagen: ${JSON.stringify(errorData.details)}`
            : 'Aktualisierung fehlgeschlagen';
        throw new Error(errorMessage);
      }

      const entriesLabel = recalculatedRowCount === 1 ? "Eintrag" : "Einträge";
      toast.success(`Planung aktualisiert! (${recalculatedRowCount} ${entriesLabel} neu berechnet)`);

      // Frisch laden, damit aggregierte Werte / IDs konsistent sind.
      setModifiedRowKeys(new Set());
      setHasUserModifications(false);
      await fetchProgramData(selectedProgram.id!);
    } catch (error) {
      console.error("Error recalculating:", error);
      if (error instanceof Error) {
        toast.error(`Fehler bei der Aktualisierung: ${error.message}`);
      } else {
        toast.error("Fehler bei der Aktualisierung");
      }
    } finally {
      setIsRecalculating(false);
      setIsLoading(false);
    }
  }, [
    selectedProgram,
    filteredRows,
    planningData,
    pis,
    sprints,
    allMitarbeiter,
    calculateCosts,
    getWorkingDays,
    fetchProgramData,
  ]);

  // Calculate maximum column widths for Auslastung and Stunden for each period
  const columnWidths = useMemo(() => {

    const widths: Record<string, { percent: string; hours: string }> = {};
    
    periods.forEach(period => {
      let maxPercentLen = 0;
      let maxHoursLen = 0;
      
      filteredRows.forEach(({ data }) => {
        const team = teamsMap.get(data.team_id);
        const isAggregatedFromSprints = viewMode === 'sprint' && data.sprints?.[period.id!]?.is_aggregated;
        
        let utilization = 0;
        if (viewMode === 'sprint') {
          const sprintData = data.sprints?.[period.id!];
          utilization = sprintData?.utilization || 0;
        } else {
          // Check for aggregated costs from sprints first
          const aggregatedCosts = getAggregatedCostsForPI(period.id!, data);
          const hasAggregatedSprints = aggregatedCosts > 0;
          
          if (hasAggregatedSprints) {
            // Calculate aggregated utilization from sprints
            const sprintsInPI = sprintsByPIMap.get(period.id!) || [];
            let totalUtilization = 0;
            let totalWeight = 0;
            
            sprintsInPI.forEach(sprint => {
              const sprintData = data.sprints?.[sprint.id!];
              if (sprintData?.utilization) {
                if (sprint?.start_date && sprint?.end_date) {
                  const sprintDays = getWorkingDays(sprint.start_date, sprint.end_date);
                  totalUtilization += sprintData.utilization * sprintDays;
                  totalWeight += sprintDays;
                }
              }
            });
            
            utilization = totalWeight > 0 ? totalUtilization / totalWeight : 0;
          } else {
            utilization = data.pis?.[period.id!]?.utilization || 0;
          }
        }
        
        const periodData = viewMode === 'sprint' ? data.sprints?.[period.id!] : data.pis?.[period.id!];
        
        // Get working days for this period — reduced by holidays (always) and
        // by absences (only when an employee is assigned) so that the column
        // width matches the actually displayed hours.
        const periodWorkingDays = period.start_date && period.end_date 
          ? getAvailableWorkingDays(period, data.mitarbeiter_id) 
          : 0;
        
        // Get daily hours
        const dailyHours = selectedProgram?.daily_hours
          ? parseFloat(selectedProgram.daily_hours.toString())
          : DAILY_HOURS_CONSTANT;
          
        // Get attendance factor — full daily hours for rows with an assigned
        // employee, program-wide Abwesenheitsabzug otherwise.
        const attendanceFactor = data.mitarbeiter_id
          ? 1
          : (selectedProgram?.attendance_factor 
              ? parseFloat(selectedProgram.attendance_factor.toString()) 
              : 1);
        const effectiveDailyHours = dailyHours * attendanceFactor;
        
        // Calculate display values - keep decimal precision for utilization
        const percentValue = utilization > 0 ? utilization : 0;
        const totalPeriodHours = utilization > 0 
          ? periodWorkingDays * effectiveDailyHours * (utilization / 100)
          : 0;
        
        // Format with decimals if necessary
        const displayPercent = percentValue > 0 
          ? (Number.isInteger(percentValue) ? percentValue.toString() : percentValue.toFixed(2).replace(/\.?0+$/, ''))
          : "";
        const displayHours = totalPeriodHours > 0 ? totalPeriodHours.toFixed(1) : "";
        
        if (displayPercent.length > maxPercentLen) maxPercentLen = displayPercent.length;
        if (displayHours.length > maxHoursLen) maxHoursLen = displayHours.length;
      });
      
      const getWidthClass = (len: number) => {
        if (len >= 6) return "w-28";
        if (len >= 5) return "w-24";
        if (len >= 3) return "w-20";
        return "w-16";
      };
      
      widths[period.id!] = {
        percent: getWidthClass(maxPercentLen),
        hours: getWidthClass(maxHoursLen)
      };
    });
    
    return widths;
  }, [filteredRows, periods, viewMode, teamsMap, sprintsByPIMap, selectedProgram, getAggregatedCostsForPI, sprints, getAvailableWorkingDays, getWorkingDays]);

  const grandTotalCosts = useMemo(() => {
    let total = 0;

    filteredRows.forEach(({ data }) => {
      if (data.is_active === false) return;

      if (viewMode === 'sprint') {
        // Sprint mode: nur Sprints des ausgewählten PIs summieren
        const sprintIdsInView = new Set(filteredSprintsForDetail.map(s => s.id));
        Object.entries(data.sprints || {}).forEach(([sprintId, p]: [string, any]) => {
          if (p && p.costs && sprintIdsInView.has(sprintId)) total += p.costs;
        });
      } else {
        // PI mode: sum aggregated costs from sprints (or stored PI costs if no sprints)
        pis.forEach(pi => {
          const aggregatedCosts = getAggregatedCostsForPI(pi.id!, data);
          if (aggregatedCosts > 0) {
            total += aggregatedCosts;
          } else {
            const piData = data.pis?.[pi.id!];
            if (piData && piData.costs) {
              total += piData.costs;
            }
          }
        });
      }
    });

    return total;
  }, [filteredRows, viewMode, pis, filteredSprintsForDetail, getAggregatedCostsForPI]);

  const projectOptions = useMemo(() => {
    const options = [{ value: "all", label: "Alle Projekte" }];
    activeProjects.forEach(p => {
      options.push({ value: p.id!, label: p.name });
    });
    return options;
  }, [activeProjects]);

  const getPeriodName = (period: ProgramIncrementDTO | SprintDTO) => {
    const name = period.name || "";
    if (!period.start_date || !period.end_date) {
      return name;
    }

    // Format: "PI 24.3 (01.11 - 30.11.25)"
    const startDate = new Date(period.start_date);
    const endDate = new Date(period.end_date);
    const startFormatted = format(startDate, "dd.MM");
    const endFormatted = format(endDate, "dd.MM.yy");

    return `${name} (${startFormatted} - ${endFormatted})`;
  };

  const isPeriodEditable = useCallback((period: ProgramIncrementDTO | SprintDTO, team: TeamDTO | undefined) => {
    if (!period?.start_date || !team?.is_active) return false;
    
    // If past editing is allowed, only check team activity
    if (allowPastEditing) return true;
    
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const periodStart = new Date(period.start_date);
    periodStart.setHours(0, 0, 0, 0);

    // Only allow editing if period hasn't started yet
    return periodStart > today;
  }, [allowPastEditing]);

  /** Get teams that belong to a specific project */
  const getTeamsForProject = useCallback((projectId: string | null) => {
    if (!projectId) return [];
    // Only show teams directly assigned to this project
    return teams.filter(t => t.project_id === projectId);
  }, [teams]);

  const getAvailableCostRatesForTeam = useCallback((teamId: string | null) => {
    if (!teamId || !teamCostRateAssignments.length || !costRates.length) {
      return [];
    }

    const assignedCostRateIds = teamCostRateAssignments
      .filter((tra: TeamCostRateAssignmentDTO) => tra.team_id === teamId && tra.is_active)
      .map((tra: TeamCostRateAssignmentDTO) => tra.cost_rate_id);

    return costRates.filter((cr: CostRateDTO) => assignedCostRateIds.includes(cr.id!));
  }, [teamCostRateAssignments, costRates]);

  /** Get cost center options filtered by fte_type (intern/extern) for internal projects */
  const getFilteredCostCenterOptions = useCallback((fteType: string | null) => {
    const options = [{ value: "", label: "# (Leer)" }];
    kostenstellenTarife.forEach((kt: any) => {
      // Filter by fte_type if specified
      // Only show cost centers matching the selected fte_type (intern/extern)
      if (fteType && kt.fte_type && kt.fte_type !== fteType) {
        return; // Skip cost centers that don't match the fte_type
      }
      const label = kt.name ? `${kt.cost_center_id} - ${kt.name}` : `${kt.cost_center_id} - (KS-Name folgt)`;
      options.push({
        value: kt.cost_center_id,
        label: label
      });
    });
    return options;
  }, [kostenstellenTarife]);

  /** Get KostenstellenTarif rate for display in the Kostensatz column */
  const getKostenstellenTarifRate = useCallback((costCenterId: string | null) => {
    if (!costCenterId) return 0;
    const tarif = kostenstellenTarife.find((kt: any) => kt.cost_center_id === costCenterId);
    if (tarif?.yearly_rates) {
      const rates = tarif.yearly_rates as Record<string, number>;
      const years = Object.keys(rates).sort((a, b) => parseInt(b) - parseInt(a));
      if (years.length > 0) {
        return rates[years[0]] ?? 0;
      }
    }
    return 0;
  }, [kostenstellenTarife]);

  const getDisplayTitle = () => {
    if (!selectedProgram) return "";
    if (viewMode === 'sprint' && selectedDetailPiId) {
      const selectedPi = pis.find(p => p.id === selectedDetailPiId);
      return `${selectedProgram.name} – ${selectedPi?.name || 'PI'}`;
    }
    return selectedProgram.name;
  };

  if (isLoading && !selectedProgram) {
    return (

      <div className="min-h-screen gradient-bg p-6">
        <div className="max-w-screen-2xl mx-auto flex items-center justify-center" style={{ minHeight: 'calc(100vh - 3rem)' }}>
          <div className="flex flex-col items-center gap-4">
            <Loader2 className="w-12 h-12 text-blue-600 animate-spin" />
            <p className="text-gray-600 text-lg">Daten werden geladen...</p>
          </div>
        </div>
      </div>

    );
  }

  return (
    <>
    <div className="min-h-screen gradient-bg p-6">
      <div className="max-w-screen-2xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 mb-2 flex items-center gap-2">
              <Users className="w-8 h-8" />
              Personalplanung
              <div className="relative group">
                <Info className="w-5 h-5 text-blue-500 cursor-help" />
                <div className="absolute left-0 top-8 w-80 p-3 bg-gray-800 text-white text-sm rounded-lg shadow-lg opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none z-50">
                  Dieses Formular dient der Planung der verfügbaren Kapazitäten im Team. Sprintweise erfolgt eine präzise Erfassung der Auslastung, während auf PI-Ebene eine grobe Einschätzung genügt. Ziel ist eine realistische Ressourcenplanung zur Unterstützung der Programmsteuerung zu haben.
                </div>
              </div>
            </h1>
          </div>
          <div className="text-right">
            <Label className="text-xs text-gray-500">Total Plankosten (gefiltert)</Label>
            <p className="text-2xl font-bold">
              {grandTotalCosts.toLocaleString('de-CH', { style: 'currency', currency: 'CHF' })}
            </p>
          </div>
        </div>

        <Card className="glass-effect mb-6">
          <CardContent className="pt-6">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex-shrink-0 w-72">
                <Label htmlFor="program-select" className="text-xs font-medium">Programm *</Label>
                <Select
                  value={
                    isProgramLocked && assignedProgramId
                      ? assignedProgramId
                      : programFilter || ""
                  }
                  onValueChange={handleProgramChange}
                  disabled={isProgramLocked}
                >
                  <SelectTrigger className="h-10"><SelectValue placeholder="Programm wählen..." /></SelectTrigger>
                  <SelectContent>
                    {programs
                      .filter(p =>
                        isProgramLocked && assignedProgramId
                          ? p.id === assignedProgramId
                          : true,
                      )
                      .map(p => (
                        <SelectItem key={p.id} value={p.id!}>{p.name}</SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex-shrink-0 w-64">
                <Label htmlFor="project-filter" className="text-xs font-medium">Projekt</Label>
                <Select value={filterProject} onValueChange={setFilterProject}>
                  <SelectTrigger className="h-10"><SelectValue placeholder="Alle Projekte" /></SelectTrigger>
                  <SelectContent>
                    {projectOptions.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex-shrink-0 w-64">
                <Label className="text-xs font-medium">Planungs-Ebene</Label>
                <Tabs value={viewMode} onValueChange={handleViewModeChange}>
                  <TabsList className="grid grid-cols-2 h-10 w-full">
                    <TabsTrigger
                      value="pi"
                      className={`text-sm ${viewMode === 'pi' ? 'bg-blue-100 text-blue-800 data-[state=active]:bg-blue-100 data-[state=active]:text-blue-800' : ''}`}
                    >
                      Grobplanung
                    </TabsTrigger>
                    <TabsTrigger
                      value="sprint"
                      className={`text-sm ${viewMode === 'sprint' ? 'bg-green-100 text-green-800 data-[state=active]:bg-green-100 data-[state=active]:text-green-800' : ''}`}
                    >
                      Detailplanung
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>

              <div className="flex items-center space-x-2 pt-5">
                <Switch
                  id="hide-empty-rows"
                  checked={hideEmptyRows}
                  onCheckedChange={setHideEmptyRows}
                />
                <Label htmlFor="hide-empty-rows" className="text-sm whitespace-nowrap cursor-pointer">Leere ausblenden</Label>
              </div>

              <div className="flex items-center space-x-2 pt-5">
                <Switch
                  id="show-inactive-rows"
                  checked={showInactiveRows}
                  onCheckedChange={setShowInactiveRows}
                />
                <Label htmlFor="show-inactive-rows" className="text-sm whitespace-nowrap cursor-pointer">Inaktive anzeigen</Label>
              </div>

              <div className="flex items-center space-x-2 pt-5">
                <Switch
                  id="allow-past-editing"
                  checked={allowPastEditing}
                  onCheckedChange={setAllowPastEditing}
                />
                <Label htmlFor="allow-past-editing" className="text-sm whitespace-nowrap cursor-pointer">Vergangenheit bearbeiten</Label>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-5 ml-auto">
                <Badge variant="outline" className="text-xs">{filteredRows.length} Zeilen</Badge>
                {hideEmptyRows && <Badge variant="secondary" className="text-xs bg-blue-100 text-blue-800">Gefiltert</Badge>}
                {showInactiveRows && <Badge variant="secondary" className="text-xs bg-gray-100 text-gray-800">Inaktive</Badge>}
                {allowPastEditing && <Badge variant="secondary" className="text-xs bg-amber-100 text-amber-800">Vergangenheit</Badge>}
                {draftRows.length > 0 && <Badge variant="outline" className="text-xs bg-orange-100 text-orange-800">{draftRows.length} Entwürfe</Badge>}
                {editingRows.size > 0 && <Badge variant="secondary" className="text-xs bg-blue-100 text-blue-800">{editingRows.size} in Bearb.</Badge>}
              </div>
            </div>
          </CardContent>
        </Card>

        {isLoading ? (
          <div className="flex items-center justify-center py-32">
            <div className="flex flex-col items-center gap-4">
              <Loader2 className="w-12 h-12 text-blue-600 animate-spin" />
              <p className="text-gray-600 text-lg">Planungsdaten werden geladen...</p>
            </div>
          </div>
        ) : !selectedProgram ? (
          <Card className="glass-effect">
            <CardContent className="p-8 text-center">
              Bitte wählen Sie ein Programm aus.
            </CardContent>
          </Card>
        ) : (
          <Card className="glass-effect">
            <CardHeader>
              <div className="flex justify-between items-center">
                <div className="flex flex-col gap-2">
                  <CardTitle className="flex items-center gap-2">
                    {viewMode === 'pi' ? (
                      <>
                        <BarChart3 className="w-5 h-5" />
                        Grobplanung - {getDisplayTitle()}
                      </>
                    ) : (
                      <>
                        <Calendar className="w-5 h-5" />
                        Detailplanung - {getDisplayTitle()}
                      </>
                    )}
                  </CardTitle>
                  <div>
                    <Input
                      id="search-filter"
                      type="text"
                      placeholder="Suchen..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="h-8 w-64"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <Button
                    onClick={handleRecalculate}
                    variant="outline"
                    disabled={isLoading || isRecalculating || !selectedProgram || !canWritePersonal}
                    className="bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-100"
                    title="Berechnet Zeit und Kosten der sichtbaren Einträge neu (z.B. nach Änderungen an Abwesenheiten, Standardkalender oder Programmkonfiguration)."
                  >
                    <RefreshCw className={`w-4 h-4 mr-2 ${isRecalculating ? 'animate-spin' : ''}`} />
                    {isRecalculating ? 'Aktualisiert...' : 'Planung aktualisieren'}
                  </Button>
                  <div className="flex items-center gap-2">
                    <div
                      onClick={() => setInputMode("percent")}
                      className={`p-2 rounded-lg cursor-pointer transition-all duration-200 ${inputMode === "percent"
                        ? "bg-blue-100 text-blue-700 shadow-sm"
                        : "text-gray-400 hover:text-blue-600 hover:bg-blue-50"
                        }`}
                      title="Prozent-Eingabe"
                    >
                      <Percent className="w-5 h-5" />
                    </div>
                    <div
                      onClick={() => setInputMode("hours")}
                      className={`p-2 rounded-lg cursor-pointer transition-all duration-200 ${inputMode === "hours"
                        ? "bg-green-100 text-green-700 shadow-sm"
                        : "text-gray-400 hover:text-green-600 hover:bg-green-50"
                        }`}
                      title="Stunden-Eingabe"
                    >
                      <Clock className="w-5 h-5" />
                    </div>
                  </div>
                  {viewMode === 'sprint' && selectedDetailPiId && (
                    <Button
                      onClick={() => setShowPiSelectDialog(true)}
                      variant="outline"
                      className="bg-orange-50 border-orange-200 text-orange-700 hover:bg-orange-100"
                    >
                      <Calendar className="w-4 h-4 mr-2" />
                      PI wechseln
                    </Button>
                  )}
                  <Button onClick={handleAddRow} variant="outline" disabled={isLoading || !selectedProgram || !canWritePersonal}>
                    <Plus className="w-4 h-4 mr-2" />
                    Zeile hinzufügen
                  </Button>
                  <Button onClick={handleSave} disabled={isLoading || !selectedProgram || !canWritePersonal} className="bg-blue-600 hover:bg-blue-700">
                    <Save className="w-4 h-4 mr-2" />
                    {isLoading ? 'Speichert...' : 'Planung speichern'}
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto relative" ref={tableScrollContainerRef}>
                <Table className="min-w-max">
                  <TableHeader className="bg-slate-50">
                    <TableRow>
                      <TableHead
                        ref={setStickyHeaderRef("aktion")}
                        className="text-center sticky bg-slate-50 left-0"
                        style={{ 
                          width: 'fit-content',
                          minWidth: '4.5rem',
                          zIndex: STICKY_Z_INDEX 
                        }}
                      >
                        Aktion
                      </TableHead>
                      <TableHead
                        ref={setStickyHeaderRef("projekt")}
                        className="sticky bg-slate-50"
                        style={{ 
                          left: `${stickyColumnPositions.projekt}px`,
                          width: 'fit-content',
                          minWidth: '80px',
                          zIndex: STICKY_Z_INDEX 
                        }}
                      >
                        Projekt
                      </TableHead>
                      <TableHead
                        ref={setStickyHeaderRef("team")}
                        className="sticky bg-slate-50"
                        style={{ 
                          left: `${stickyColumnPositions.team}px`,
                          width: 'fit-content',
                          minWidth: '90px',
                          zIndex: STICKY_Z_INDEX 
                        }}
                      >
                        Team
                      </TableHead>
                      <TableHead
                        ref={setStickyHeaderRef("rolle")}
                        className="sticky bg-slate-50"
                        style={{ 
                          left: `${stickyColumnPositions.rolle}px`,
                          width: 'fit-content',
                          minWidth: '120px',
                          zIndex: STICKY_Z_INDEX 
                        }}
                      >
                        Rolle
                      </TableHead>
                      <TableHead
                        ref={setStickyHeaderRef("mitarbeiter")}
                        className="sticky bg-slate-50 shadow-[2px_0_0_rgba(15,23,42,0.10)]"
                        style={{ 
                          left: `${stickyColumnPositions.mitarbeiter}px`,
                          width: 'fit-content',
                          minWidth: '120px',
                          zIndex: STICKY_Z_INDEX 
                        }}
                      >
                        Mitarbeiter
                      </TableHead>
                      <TableHead className="w-24 text-center">Anstellung</TableHead>
                      <TableHead className="w-36">Profil</TableHead>
                      <TableHead className="w-32">Kostenstelle</TableHead>
                      <TableHead className="w-26">Kostensatz/h</TableHead>
                      <TableHead className="w-32 text-right">Totalkosten</TableHead>
                      {periods.map(p => (
                        <TableHead key={p.id} colSpan={3} className="text-center border-l min-w-[270px]">
                          {getPeriodName(p)}
                        </TableHead>
                      ))}
                    </TableRow>

                    <TableRow>
                      <TableHead
                        className="sticky bg-slate-50 left-0"
                        style={{ 
                          width: 'fit-content',
                          minWidth: '4.5rem',
                          zIndex: STICKY_Z_INDEX 
                        }}
                      />
                      <TableHead
                        className="sticky bg-slate-50"
                        style={{ 
                          left: `${stickyColumnPositions.projekt}px`,
                          width: 'fit-content',
                          minWidth: '80px',
                          zIndex: STICKY_Z_INDEX 
                        }}
                      />
                      <TableHead
                        className="sticky bg-slate-50"
                        style={{ 
                          left: `${stickyColumnPositions.team}px`,
                          width: 'fit-content',
                          minWidth: '90px',
                          zIndex: STICKY_Z_INDEX 
                        }}
                      />
                      <TableHead
                        className="sticky bg-slate-50"
                        style={{ 
                          left: `${stickyColumnPositions.rolle}px`,
                          width: 'fit-content',
                          minWidth: '120px',
                          zIndex: STICKY_Z_INDEX 
                        }}
                      />
                      <TableHead
                        className="sticky bg-slate-50 shadow-[2px_0_0_rgba(15,23,42,0.10)]"
                        style={{ 
                          left: `${stickyColumnPositions.mitarbeiter}px`,
                          width: 'fit-content',
                          minWidth: '120px',
                          zIndex: STICKY_Z_INDEX 
                        }}
                      />
                      <TableHead className="text-center" />
                      <TableHead />
                      <TableHead />
                      <TableHead className="text-center text-gray-500 text-xs" />
                      <TableHead className="text-right text-gray-500" />
                      {periods.map(p => (
                        <React.Fragment key={`${p.id}-sub`}>
                          <TableHead className={`text-center border-l text-xs ${inputMode === "percent" ? "bg-blue-50 text-blue-700" : ""}`}>
                            Auslastung %
                          </TableHead>
                          <TableHead className={`text-center text-xs ${inputMode === "hours" ? "bg-green-50 text-green-700" : ""}`}>
                            Stunden
                          </TableHead>
                          <TableHead className="text-center text-xs">Kosten</TableHead>
                        </React.Fragment>
                      ))}
                    </TableRow>
                  </TableHeader>

                  <TableBody>
                    {filteredRows.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={10 + periods.length * 3} className="text-center py-8 text-gray-500">
                          Für dieses Programm und die gewählten Filter wurden keine Planungszeilen gefunden.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredRows.map(({ key, data, isDraft }) => {
                        const project = projectsMap.get(data.project_id);
                        const team = teamsMap.get(data.team_id);
                        const costRate = costRatesMap.get(data.cost_rate_id);
                        const role = costRate?.standard_cost_profile_id ? rolesMap.get(costRate.standard_cost_profile_id) : null;
                        const mitarbeiter = data.mitarbeiter_id ? mitarbeiterMap.get(data.mitarbeiter_id) : null;
                        const periodType = viewMode === "sprint" ? "sprints" : "pis";

                        let rowTotalCosts = 0;
                        if (viewMode === "sprint") {
                          const sprintIdsInView = new Set(filteredSprintsForDetail.map(s => s.id));
                          Object.entries(data.sprints || {}).forEach(([sprintId, p]: [string, any]) => {
                            if (p?.costs && sprintIdsInView.has(sprintId)) rowTotalCosts += p.costs;
                          });
                        } else {
                          periods.forEach(period => {
                            const aggregatedCosts = getAggregatedCostsForPI(period.id!, data);
                            if (aggregatedCosts > 0) rowTotalCosts += aggregatedCosts;
                            else rowTotalCosts += data.pis?.[period.id!]?.costs || 0;
                          });
                        }

                        const dailyHours = selectedProgram?.daily_hours
                          ? parseFloat(selectedProgram.daily_hours.toString())
                          : DAILY_HOURS_CONSTANT;

                        // Calculate billing rate based on project type
                        let billingRate = 0;
                        const isCustomerProject = project?.project_type === 'customer';
                        const isInternalProject = project?.project_type === 'internal';
                        
                        // Helper to check if cost center is a generic one (0000000 or 0000001)
                        const isGenericCostCenter = (costCenter: string | null | undefined): boolean => {
                          return costCenter === '0000000' || costCenter === '0000001';
                        };
                        
                        // Helper to check if cost center is missing for internal projects
                        const isMissingCostCenterForInternal = isInternalProject && !data.cost_center;
                        
                        if (isCustomerProject && data.standard_cost_profile_id) {
                          // Kundenvorgehen: Verrechnungspreis des Einsatzprofils
                          const profile = rolesMap.get(data.standard_cost_profile_id);
                          if (profile && profile.yearly_rates) {
                            const years = Object.keys(profile.yearly_rates).sort((a, b) => parseInt(b) - parseInt(a));
                            if (years.length > 0) {
                              const latestYear = years[0];
                              const rate = profile.yearly_rates[latestYear];
                              billingRate = typeof rate === 'number' ? rate : 0;
                            }
                          }
                        } else if (isInternalProject) {
                          // Internes Vorgehen: Kostenstellentarif nur anzeigen wenn Kostenstelle vorhanden
                          if (data.cost_center) {
                            const ksRate = getKostenstellenTarifRate(data.cost_center);
                            if (ksRate > 0) {
                              billingRate = ksRate;
                            }
                          }
                          // Kein Fallback mehr - wenn keine Kostenstelle, kein Kostensatz anzeigen
                        }
                        
                        const isEditing = editingRows.has(key);
                        const canDelete = rowDeletability[key] === true;

                        const rowBgClass = isDraft
                          ? "bg-orange-50"
                          : isEditing
                            ? "bg-blue-50"
                            : data.is_active === false
                              ? "bg-gray-50"
                              : "bg-white";

                        return (
                          <TableRow key={key} className={rowBgClass}>
                            <TableCell
                              className={`text-center align-middle py-2 sticky ${rowBgClass} left-0`}
                              style={{ 
                                width: 'fit-content',
                                minWidth: '4.5rem',
                                zIndex: STICKY_Z_INDEX 
                              }}
                            >
                              <div className="flex gap-1 justify-center">
                                {isDraft ? (
                                  data.isConfirmed ? (
                                    // Fully confirmed draft - only show delete button
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="text-red-500 hover:text-red-700 hover:bg-red-50 h-8 w-8 p-0"
                                      onClick={() => handleDeleteDraftRow(key)}
                                      title="Entwurf verwerfen"
                                      disabled={!canWritePersonal}
                                    >
                                      <X className="h-4 w-4" />
                                    </Button>
                                  ) : (
                                    // Not yet confirmed - show check button (and X button)
                                    <>
                                      {data.project_id && data.team_id && data.cost_rate_id && (
                                        // For customer projects: require profile; for internal: cost_rate is enough
                                        (() => {
                                          const proj = projectsMap.get(data.project_id);
                                          const isCustomer = proj?.project_type === 'customer';
                                          if (isCustomer) return !!data.standard_cost_profile_id;
                                          // For internal projects: always show check button
                                          return true;
                                        })()
                                      ) && (
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                          className="text-green-500 hover:text-green-700 hover:bg-green-50 h-8 w-8 p-0"
                                          onClick={() => handleConfirmDraftRow(key)}
                                          title="Zeile bestätigen und zur Planung hinzufügen"
                                          disabled={!canWritePersonal}
                                        >
                                          <Check className="h-4 w-4" />
                                        </Button>
                                      )}
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        className="text-red-500 hover:text-red-700 hover:bg-red-50 h-8 w-8 p-0"
                                        onClick={() => handleDeleteDraftRow(key)}
                                        title="Entwurf verwerfen"
                                        disabled={!canWritePersonal}
                                      >
                                        <X className="h-4 w-4" />
                                      </Button>
                                    </>
                                  )
                                ) : isEditing ? (
                                  <>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="text-green-500 hover:text-green-700 hover:bg-green-50 h-8 w-8 p-0"
                                      onClick={() => handleConfirmEdit(key)}
                                      title="Änderungen bestätigen"
                                      disabled={!canWritePersonal}
                                    >
                                      <Check className="h-4 w-4" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="text-red-500 hover:text-red-700 hover:bg-red-50 h-8 w-8 p-0"
                                      onClick={() => handleCancelEdit(key)}
                                      title="Änderungen verwerfen"
                                      disabled={!canWritePersonal}
                                    >
                                      <X className="h-4 w-4" />
                                    </Button>
                                  </>
                                ) : (
                                  <>
                                    <DropdownMenu>
                                      <DropdownMenuTrigger asChild>
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          className="h-7 w-7 p-0"
                                          disabled={!canWritePersonal}
                                        >
                                          <MoreVertical className="w-4 h-4" />
                                        </Button>
                                      </DropdownMenuTrigger>
                                      <DropdownMenuContent align="start">
                                        <DropdownMenuItem onClick={() => handleDuplicateRow({ key, data, isDraft })} disabled={!canWritePersonal}>
                                          <Copy className="w-4 h-4 mr-2 text-blue-600" />
                                          <span className="text-blue-600">Duplizieren</span>
                                        </DropdownMenuItem>
                                        <DropdownMenuItem onClick={() => {
                                          setModifiedRowKeys(prev => {
                                            if (prev.has(key)) return prev;
                                            const next = new Set(prev);
                                            next.add(key);
                                            return next;
                                          });
                                          setPlanningData(prev => ({
                                            ...prev,
                                            [key]: { ...prev[key], is_active: !prev[key].is_active },
                                          }));
                                        }} disabled={!canWritePersonal}>
                                          {data.is_active === false ? (
                                            <>
                                              <Power className="w-4 h-4 mr-2 text-green-500" />
                                              <span className="text-green-600">Aktivieren</span>
                                            </>
                                          ) : (
                                            <>
                                              <PowerOff className="w-4 h-4 mr-2 text-yellow-500" />
                                              <span className="text-yellow-600">Deaktivieren</span>
                                            </>
                                          )}
                                        </DropdownMenuItem>
                                        <DropdownMenuItem 
                                          onClick={() => handleDeleteRow(key)}
                                          disabled={!canDelete || !canWritePersonal}
                                        >
                                          <Trash2 className="w-4 h-4 mr-2 text-red-600" />
                                          <span className={canDelete ? "text-red-600" : "text-gray-400"}>Löschen</span>
                                        </DropdownMenuItem>
                                      </DropdownMenuContent>
                                    </DropdownMenu>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      onClick={() => handleEditRow(key)}
                                      className="h-7 w-7 p-0 text-gray-500 hover:text-gray-700 hover:bg-gray-50"
                                      title="Zeile bearbeiten"
                                      disabled={!canWritePersonal}
                                    >
                                      <Edit className="w-4 h-4" />
                                    </Button>
                                  </>
                                )}
                              </div>
                            </TableCell>

                            <TableCell
                              className={`align-middle py-2 font-medium sticky ${rowBgClass}`}
                              style={{ 
                                left: `${stickyColumnPositions.projekt}px`,
                                width: 'fit-content',
                                minWidth: '80px',
                                zIndex: STICKY_Z_INDEX 
                              }}
                            >
                              {isDraft || isEditing ? (
                                <Select
                                  value={data.project_id}
                                  onValueChange={v => requestProjectChange(key, isDraft, v)}
                                  disabled={!selectedProgram || data.is_active === false}
                                >
                                  <SelectTrigger className={`h-7 w-full ${(!selectedProgram || data.is_active === false) ? DISABLED_FIELD_CLASS : EDITABLE_FIELD_CLASS}`}>
                                    <SelectValue placeholder="Projekt wählen" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {activeProjects.map(p => (
                                      <SelectItem key={p.id} value={p.id!}>
                                        {p.internal_id || p.name}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              ) : (
                                <div className="truncate text-sm" title={project?.internal_id || project?.name}>
                                  {project?.internal_id || project?.name || "-"}
                                </div>
                              )}
                            </TableCell>

                            <TableCell
                              className={`align-middle py-2 sticky ${rowBgClass}`}
                              style={{ 
                                left: `${stickyColumnPositions.team}px`,
                                width: 'fit-content',
                                minWidth: '90px',
                                zIndex: STICKY_Z_INDEX 
                              }}
                            >
                              {(() => {
                                const projectTeams = getTeamsForProject(data.project_id);

                                // Ensure the currently selected team is always part of the
                                // options list so the dropdown can show it as preselected,
                                // even if it is not (or no longer) directly assigned to the
                                // current project. Without this, the Select value has no
                                // matching SelectItem and renders empty in edit mode.
                                const availableTeams = (() => {
                                  if (
                                    data.team_id &&
                                    !projectTeams.some(t => t.id === data.team_id)
                                  ) {
                                    const selectedTeam = teamsMap.get(data.team_id);
                                    if (selectedTeam) {
                                      return [selectedTeam, ...projectTeams];
                                    }
                                  }
                                  return projectTeams;
                                })();
                                
                                // Auto-select if only one team available and not yet selected
                                if ((isDraft || isEditing) && data.project_id && availableTeams.length === 1 && !data.team_id) {
                                  // Trigger auto-select
                                  setTimeout(() => {
                                    if (isDraft) {
                                      handleUpdateDraftRow(key, "team_id", availableTeams[0].id!);
                                    } else {
                                      handleUpdateEditingRow(key, "team_id", availableTeams[0].id!);
                                    }
                                  }, 0);
                                }
                                
                                if (isDraft || isEditing) {
                                  // If only one team, show as locked field (no dropdown needed)
                                  if (data.project_id && availableTeams.length === 1) {
                                    return (
                                      <div className={`truncate text-sm px-2 py-1 rounded border ${DISABLED_FIELD_CLASS}`} title={availableTeams[0].name}>
                                        {availableTeams[0].name}
                                      </div>
                                    );
                                  }
                                  const isTeamDisabled = !data.project_id || !selectedProgram || data.is_active === false;
                                  
                                  return (
                                    <Select
                                      value={data.team_id}
                                      onValueChange={v => requestTeamChange(key, isDraft, v)}
                                      disabled={isTeamDisabled}
                                    >
                                      <SelectTrigger className={`h-7 w-full ${isTeamDisabled ? DISABLED_FIELD_CLASS : EDITABLE_FIELD_CLASS}`}>
                                        <SelectValue placeholder={!data.project_id ? "Zuerst Projekt wählen" : "Team wählen"} />
                                      </SelectTrigger>
                                      <SelectContent>
                                        {availableTeams.map(t => (
                                          <SelectItem key={t.id} value={t.id!}>
                                            {t.name}
                                          </SelectItem>
                                        ))}
                                        {data.project_id && availableTeams.length === 0 && (
                                          <SelectItem value="none" disabled>
                                            Keine Teams für dieses Projekt
                                          </SelectItem>
                                        )}
                                      </SelectContent>
                                    </Select>
                                  );
                                }
                                
                                return (
                                  <div className="truncate text-sm" title={team?.name}>
                                    {team?.name || "-"}
                                  </div>
                                );
                              })()}
                            </TableCell>

                            <TableCell
                              className={`align-middle py-2 sticky ${rowBgClass}`}
                              style={{ 
                                left: `${stickyColumnPositions.rolle}px`,
                                width: 'fit-content',
                                minWidth: '120px',
                                zIndex: STICKY_Z_INDEX 
                              }}
                            >
                              <div>
                                {isDraft || isEditing ? (
                                  // Check project type to determine cost rate selection behavior
                                  (() => {
                                    const project = projectsMap.get(data.project_id);
                                    const isCustomerProject = project?.project_type === 'customer';
                                    const isRoleDisabled = !data.team_id || data.is_active === false;
                                    
                                    return isCustomerProject ? (
                                      // For customer projects (Kundenvorhaben), role selection is informational only
                                      // Costs are calculated from standard_cost_profile
                                      <Select
                                        value={data.cost_rate_id}
                                        onValueChange={v => (isDraft ? handleUpdateDraftRow(key, "cost_rate_id", v) : handleUpdateEditingRow(key, "cost_rate_id", v))}
                                        disabled={isRoleDisabled}
                                      >
                                        <SelectTrigger className={`h-7 w-full ${isRoleDisabled ? DISABLED_FIELD_CLASS : EDITABLE_FIELD_CLASS}`}>
                                          <SelectValue placeholder={!data.team_id ? "Zuerst Team wählen" : "Rolle wählen"} />
                                        </SelectTrigger>
                                        <SelectContent>
                                          {getAvailableCostRatesForTeam(data.team_id).map(cr => (
                                            <SelectItem key={cr.id} value={cr.id!}>
                                              {cr.name}
                                            </SelectItem>
                                          ))}
                                          {data.team_id && getAvailableCostRatesForTeam(data.team_id).length === 0 && (
                                            <SelectItem value="none" disabled>
                                              Keine Rollen für dieses Team zugeordnet
                                            </SelectItem>
                                          )}
                                        </SelectContent>
                                      </Select>
                                    ) : (
                                      // For internal projects (Internes Vorhaben), role selection determines the cost rate
                                      <Select
                                        value={data.cost_rate_id}
                                        onValueChange={v => (isDraft ? handleUpdateDraftRow(key, "cost_rate_id", v) : handleUpdateEditingRow(key, "cost_rate_id", v))}
                                        disabled={isRoleDisabled}
                                      >
                                        <SelectTrigger className={`h-7 w-full ${isRoleDisabled ? DISABLED_FIELD_CLASS : EDITABLE_FIELD_CLASS}`}>
                                          <SelectValue placeholder={!data.team_id ? "Zuerst Team wählen" : "Rolle wählen"} />
                                        </SelectTrigger>
                                        <SelectContent>
                                          {getAvailableCostRatesForTeam(data.team_id).map(cr => (
                                            <SelectItem key={cr.id} value={cr.id!}>
                                              {cr.name}
                                            </SelectItem>
                                          ))}
                                          {data.team_id && getAvailableCostRatesForTeam(data.team_id).length === 0 && (
                                            <SelectItem value="none" disabled>
                                              Keine Rollen für dieses Team zugeordnet
                                            </SelectItem>
                                          )}
                                        </SelectContent>
                                      </Select>
                                    );
                                  })()
                                ) : (
                                  <div className="truncate text-sm" title={costRate?.name}>
                                    {costRate?.name || "-"}
                                  </div>
                                )}
                              </div>
                            </TableCell>

                            <TableCell
                              className={`align-middle py-2 sticky ${rowBgClass} shadow-[2px_0_0_rgba(15,23,42,0.10)]`}
                              style={{ 
                                left: `${stickyColumnPositions.mitarbeiter}px`,
                                width: 'fit-content',
                                minWidth: '120px',
                                zIndex: STICKY_Z_INDEX 
                              }}
                            >
                              <div>
                                {isDraft || isEditing ? (
                                  <MitarbeiterCombobox
                                    mitarbeiter={allMitarbeiter}
                                    value={data.mitarbeiter_id}
                                    onChange={v => (isDraft ? handleUpdateDraftRow(key, "mitarbeiter_id", v) : handleUpdateEditingRow(key, "mitarbeiter_id", v))}
                                    disabled={data.is_active === false}
                                    buttonClassName={data.is_active === false ? DISABLED_FIELD_CLASS : EDITABLE_FIELD_CLASS}
                                  />
                                ) : (
                                  <div
                                    className="truncate text-sm"
                                    title={mitarbeiter ? `${mitarbeiter.last_name} ${mitarbeiter.first_name}` : "-"}
                                  >
                                    {mitarbeiter ? `${mitarbeiter.last_name} ${mitarbeiter.first_name}` : "-"}
                                  </div>
                                )}
                              </div>
                            </TableCell>

                            <TableCell className="text-center align-middle py-2">
                              {isDraft || isEditing ? (
                                !data.mitarbeiter_id ? (
                                  <Select
                                    value={data.fte_type || "intern"}
                                    onValueChange={v => (isDraft ? handleUpdateDraftRow(key, "fte_type", v) : handleUpdateEditingRow(key, "fte_type", v))}
                                    disabled={data.is_active === false}
                                  >
                                    <SelectTrigger className={`h-7 w-full ${data.is_active === false ? DISABLED_FIELD_CLASS : EDITABLE_FIELD_CLASS}`}>
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="intern">Intern</SelectItem>
                                      <SelectItem value="extern">Extern</SelectItem>
                                    </SelectContent>
                                  </Select>
                                ) : (
                                  <Badge
                                    className={
                                      data.fte_type === "intern"
                                        ? "bg-green-100 text-green-800 border-green-200"
                                        : "bg-blue-100 text-blue-800 border-blue-200"
                                    }
                                  >
                                    {data.fte_type || "-"}
                                  </Badge>
                                )
                              ) : (
                                <Badge
                                  className={
                                    data.fte_type === "intern"
                                      ? "bg-green-100 text-green-800 border-green-200"
                                      : "bg-blue-100 text-blue-800 border-blue-200"
                                  }
                                >
                                  {data.fte_type || "-"}
                                </Badge>
                              )}
                            </TableCell>

                            <TableCell className="align-middle py-2">
                              {isDraft || isEditing ? (
                                (() => {
                                  const project = projectsMap.get(data.project_id);
                                  const isCustomerProject = project?.project_type === 'customer';
                                  const isProfileDisabled = data.is_active === false;
                                  // Profile is locked (not editable) when a role is selected
                                  const hasRoleSelected = !!data.cost_rate_id;
                                  const isProfileLocked = hasRoleSelected;
                                  
                                  // If profile is locked due to role selection, show as read-only
                                  if (isProfileLocked) {
                                    const profile = rolesMap.get(data.standard_cost_profile_id || '');
                                    return (
                                      <div 
                                        className={`truncate text-sm px-2 py-1 rounded border ${DISABLED_FIELD_CLASS}`} 
                                        title={profile?.name ? `${profile.name} (automatisch von Rolle)` : "Kein Profil zugeordnet"}
                                      >
                                        {profile?.name || "-"}
                                      </div>
                                    );
                                  }
                                  
                                  return isCustomerProject ? (
                                    // For customer projects (Kundenvorhaben), profile selection determines the cost rate
                                    <div className="relative">
                                      <Combobox
                                        options={allRoles.map(r => {
                                          return { 
                                            label: r.name, 
                                            value: r.id! 
                                          };
                                        })}
                                        value={data.standard_cost_profile_id || ""}
                                        onChange={value =>
                                          isDraft ? handleUpdateDraftRow(key, "standard_cost_profile_id", value) : handleUpdateEditingRow(key, "standard_cost_profile_id", value)
                                        }
                                        placeholder="Kostensatz wählen"
                                        searchPlaceholder="Suche Profil..."
                                        emptyText="Kein Profil gefunden."
                                        disabled={isProfileDisabled}
                                        className={`border-blue-300 focus:border-blue-500 ${isProfileDisabled ? DISABLED_FIELD_CLASS : EDITABLE_FIELD_CLASS}`}
                                        popoverWidth="320px"
                                      />
                                    </div>
                                  ) : (
                                    // For internal projects (Internes Vorhaben), profile is optional/informational
                                    <Combobox
                                      options={allRoles.map(r => ({ label: r.name, value: r.id! }))}
                                      value={data.standard_cost_profile_id || ""}
                                      onChange={value =>
                                        isDraft ? handleUpdateDraftRow(key, "standard_cost_profile_id", value) : handleUpdateEditingRow(key, "standard_cost_profile_id", value)
                                      }
                                      placeholder="Profil wählen"
                                      searchPlaceholder="Suche Profil..."
                                      emptyText="Kein Profil gefunden."
                                      disabled={isProfileDisabled}
                                      className={isProfileDisabled ? DISABLED_FIELD_CLASS : EDITABLE_FIELD_CLASS}
                                      popoverWidth="320px"
                                    />
                                  );
                                })()
                              ) : (
                                <div className="truncate text-sm" title={role?.name}>
                                  {role?.name || "-"}
                                </div>
                              )}
                            </TableCell>

                            <TableCell className="align-middle py-2">
                              {(() => {
                                const rowProject = projectsMap.get(data.project_id);
                                const isInternalProj = rowProject?.project_type === 'internal';
                                const isCustomerProj = rowProject?.project_type === 'customer';
                                const hasEmployee = !!data.mitarbeiter_id;
                                const isKsDisabled = data.is_active === false;
                                const hasCostCenter = !!data.cost_center;
                                const isGenericKS = data.cost_center === '0000000' || data.cost_center === '0000001';
                                
                                // Determine background color classes for cost center field
                                const getCostCenterBgClass = (): string => {
                                  if (isInternalProj) {
                                    if (!hasCostCenter) {
                                      // Missing cost center for internal project → red background
                                      return "bg-red-100 border-red-300";
                                    }
                                    if (isGenericKS) {
                                      // Generic cost center (0000000 or 0000001) → yellow background
                                      return "bg-yellow-100 border-yellow-300";
                                    }
                                  }
                                  return "";
                                };
                                
                                const costCenterBgClass = getCostCenterBgClass();
                                
                                if (isDraft || isEditing) {
                                  if (isInternalProj && hasEmployee) {
                                    // Internal project with employee → locked Kostenstelle from Stammdaten
                                    const ksLabel = costCenterOptions.find(opt => opt.value === data.cost_center)?.label || data.cost_center || "# (Leer)";
                                    const cellClass = costCenterBgClass 
                                      ? `truncate text-sm px-2 py-1 rounded border ${costCenterBgClass}` 
                                      : `truncate text-sm px-2 py-1 rounded border ${DISABLED_FIELD_CLASS}`;
                                    return (
                                      <div className={cellClass} title={hasCostCenter ? `${ksLabel} (aus Stammdaten)` : "Kostenstelle fehlt - bitte in Stammdaten hinterlegen"}>
                                        {ksLabel}
                                      </div>
                                    );
                                  }
                                  
                                  if (isInternalProj && !hasEmployee) {
                                    // Internal project without employee → filtered by fte_type
                                    const comboboxClass = costCenterBgClass 
                                      ? `${costCenterBgClass}` 
                                      : (isKsDisabled ? DISABLED_FIELD_CLASS : EDITABLE_FIELD_CLASS);
                                    return (
                                      <Combobox
                                        options={getFilteredCostCenterOptions(data.fte_type || null)}
                                        value={data.cost_center || ""}
                                        onChange={value => (isDraft ? handleUpdateDraftRow(key, "cost_center", value) : handleUpdateEditingRow(key, "cost_center", value))}
                                        placeholder="# (Leer)"
                                        searchPlaceholder="Suche Kostenstelle..."
                                        emptyText="Keine Kostenstelle gefunden."
                                        disabled={isKsDisabled}
                                        className={comboboxClass}
                                      />
                                    );
                                  }
                                  
                                  // Customer project → Kostenstelle editable
                                  return (
                                    <Combobox
                                      options={getFilteredCostCenterOptions(data.fte_type || null)}
                                      value={data.cost_center || ""}
                                      onChange={value => (isDraft ? handleUpdateDraftRow(key, "cost_center", value) : handleUpdateEditingRow(key, "cost_center", value))}
                                      placeholder="# (Leer)"
                                      searchPlaceholder="Suche Kostenstelle..."
                                      emptyText="Keine Kostenstelle gefunden."
                                      disabled={isKsDisabled}
                                      className={isKsDisabled ? DISABLED_FIELD_CLASS : EDITABLE_FIELD_CLASS}
                                    />
                                  );
                                }
                                
                                // Read-only mode - apply color coding
                                const displayCellClass = costCenterBgClass 
                                  ? `truncate text-sm px-2 py-1 rounded ${costCenterBgClass}` 
                                  : "truncate text-sm";
                                const displayTitle = isInternalProj && !hasCostCenter 
                                  ? "Kostenstelle fehlt!" 
                                  : (isGenericKS ? "Generische Kostenstelle" : (data.cost_center || "# (Leer)"));
                                  
                                return (
                                  <div className={displayCellClass} title={displayTitle}>
                                    {data.cost_center || "# (Leer)"}
                                  </div>
                                );
                              })()}
                            </TableCell>

                            <TableCell className="align-middle py-2">
                              <span 
                                className="text-sm" 
                                title={billingRate > 0 
                                  ? (isCustomerProject 
                                    ? "Verrechnungspreis des Einsatzprofils" 
                                    : data.cost_center 
                                      ? "Kostenstellentarif" 
                                      : "Kostenstelle erforderlich")
                                  : (isInternalProject && !data.cost_center
                                    ? "Kostenstelle erforderlich für Kostensatzberechnung"
                                    : "Kein Kostensatz verfügbar")
                                }
                              >
                                {billingRate > 0 ? `CHF ${billingRate.toFixed(2)}` : "-"}
                              </span>
                            </TableCell>

                            <TableCell className="text-right align-middle py-2">
                              <div className="font-medium text-gray-500 text-sm">
                                {rowTotalCosts.toLocaleString("de-CH", { style: "currency", currency: "CHF" })}
                              </div>
                            </TableCell>

                            {periods.map(period => {
                              const periodData = data[periodType]?.[period.id!];

                              let utilization: number;
                              let costs: number;
                              let isAggregatedFromSprints = false;

                              if (viewMode === "pi") {
                                // Always try to aggregate from sprints first
                                // This ensures that sprint data is reflected in the PI view
                                // regardless of whether the PI is in the past, present, or future
                                const aggregatedUtilization = getAggregatedUtilizationForPI(period.id!, data);
                                const aggregatedCosts = getAggregatedCostsForPI(period.id!, data);

                                if (aggregatedUtilization > 0) {
                                  // Sprint data exists - use aggregated values
                                  utilization = aggregatedUtilization;
                                  costs = aggregatedCosts;
                                  isAggregatedFromSprints = true;
                                } else {
                                  // No sprint data - use stored PI values (if any)
                                  utilization = periodData?.utilization || 0;
                                  costs = periodData?.costs || 0;
                                }
                              } else {
                                utilization = periodData?.utilization || 0;
                                costs = periodData?.costs || 0;
                              }

                              const isEditable = isPeriodEditable(period, team);
                              // In Grobplanung: Auch aggregierte Werte bearbeitbar machen
                              // (Änderungen werden auf Sprints verteilt)
                              const canCalculateCosts = data.cost_rate_id && team;
                              const isRowInactive = data.is_active === false;
                              const isDisabled = !isEditable || !canCalculateCosts || isRowInactive;
                              const shouldShowCosts = canCalculateCosts && !isRowInactive;

                              // Calculate attendance factor (Anwesenheitsfaktor).
                              // The program-wide factor only applies to rows WITHOUT
                              // an assigned employee (it drives the blue-circle
                              // Abwesenheitsabzug). For rows WITH an employee the full
                              // programmatic daily hours are used, since the absence
                              // reduction already happens via the available days.
                              const programAttendanceFactor = selectedProgram?.attendance_factor 
                                ? parseFloat(selectedProgram.attendance_factor.toString()) 
                                : 1;
                              const abwesenheitsabzug = Math.round((1 - programAttendanceFactor) * 100);
                              const attendanceFactor = data.mitarbeiter_id ? 1 : programAttendanceFactor;
                              
                              // Effective daily hours after attendance factor deduction
                              const effectiveDailyHours = dailyHours * attendanceFactor;

                              // Holiday / absence deduction from the absence planning.
                              // - Feiertage (orange-red) always reduce capacity.
                              // - Abwesenheiten (blue) reduce capacity only for rows
                              //   with an assigned employee (approved absences +
                              //   standard-calendar absences, partial days supported).
                              const capacityDeduction = period.start_date && period.end_date
                                ? getCapacityDeduction(period, data.mitarbeiter_id)
                                : { holidayDays: 0, absenceDays: 0 };
                              const holidayDays = capacityDeduction.holidayDays;
                              const absenceDays = capacityDeduction.absenceDays;

                              // Gross working days for this period (Mon–Fri).
                              const grossWorkingDays = period.start_date && period.end_date
                                ? getWorkingDays(period.start_date, period.end_date)
                                : 0;
                              // Available working days after holiday + absence deduction.
                              const periodWorkingDays = Math.max(
                                0,
                                grossWorkingDays - holidayDays - absenceDays,
                              );

                              // Format absence days with up to 2 decimals (e.g. 0.5),
                              // trimming trailing zeros (de-CH uses a comma).
                              const formatDays = (n: number) =>
                                (Number.isInteger(n)
                                  ? n.toString()
                                  : n.toFixed(2).replace(/\.?0+$/, "")).replace(".", ",");

                              // Shared tooltip rows for the absence planning:
                              //   1. Feiertage (orange-red circle) — always shown.
                              //   2. Abwesenheitstage (blue circle) — only for rows
                              //      with an assigned employee (approved + standard
                              //      calendar absences, decimals supported).
                              // For rows WITHOUT an employee the existing blue-circle
                              // Abwesenheitsabzug (%) line is kept unchanged.
                              const absencePlanningTooltip = (
                                <>
                                  <div className="flex items-center gap-2">
                                    <span className="w-2 h-2 rounded-full bg-orange-600"></span>
                                    <span>Feiertage: {formatDays(holidayDays)}</span>
                                  </div>
                                  {data.mitarbeiter_id ? (
                                    <div className="flex items-center gap-2">
                                      <span className="w-2 h-2 rounded-full bg-blue-500"></span>
                                      <span>Abwesenheitstage: {formatDays(absenceDays)}</span>
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-2">
                                      <span className="w-2 h-2 rounded-full bg-blue-500"></span>
                                      <span>Abwesenheitsabzug: {abwesenheitsabzug}%</span>
                                    </div>
                                  )}
                                </>
                              );

                              // Calculate both percent and hours values
                              // Hours = working days * effective daily hours * (utilization% / 100)
                              // Keep decimal precision for utilization to avoid rounding errors when converting back from hours
                              const percentValue = utilization > 0 ? utilization : 0;
                              const totalPeriodHours = utilization > 0 
                                ? periodWorkingDays * effectiveDailyHours * (utilization / 100)
                                : 0;
                              
                              // Format display: show decimals only if necessary (e.g., 50 vs 50.5)
                              const displayPercent = percentValue > 0 
                                ? (Number.isInteger(percentValue) ? percentValue.toString() : percentValue.toFixed(2).replace(/\.?0+$/, ''))
                                : "";
                              const displayHours = totalPeriodHours > 0 ? totalPeriodHours.toFixed(1) : "";

                              // Use pre-calculated column widths based on maximum values in each column
                              const percentWidth = columnWidths[period.id!]?.percent || "w-16";
                              const hoursWidth = columnWidths[period.id!]?.hours || "w-16";

                              // Max hours for the period (if employee assigned, max is 100% utilization)
                              const maxPercent = data.mitarbeiter_id ? 100 : undefined;
                              const maxPeriodHours = data.mitarbeiter_id ? periodWorkingDays * effectiveDailyHours : undefined;

                              const disabledTitle = !isPeriodEditable(period, team)
                                  ? "Periode ist bereits gestartet oder liegt in der Vergangenheit"
                                  : !canCalculateCosts
                                    ? "Bitte Team und Kostensatz auswählen"
                                    : isRowInactive
                                      ? "Planungszeile ist inaktiv"
                                      : "";
                              
                              const aggregatedHint = isAggregatedFromSprints && viewMode === 'pi'
                                ? "Änderungen werden auf alle Sprints dieses PIs verteilt"
                                : "";

                              return (
                                <React.Fragment key={`${key}-${period.id}`}>
                                  {/* Auslastung % Feld */}
                                  <TableCell className="border-l align-middle py-2 text-center">
                                    {inputMode === "percent" ? (
                                      <TooltipProvider>
                                        <Tooltip>
                                          <TooltipTrigger asChild>
                                            <Input
                                              type="text"
                                              inputMode="decimal"
                                              min="0"
                                              max={maxPercent}
                                              className={`${percentWidth} h-7 text-center ${
                                                isAggregatedFromSprints 
                                                  ? "bg-blue-50 font-semibold" 
                                                  : "border-blue-300 bg-blue-50 focus:border-blue-500 focus:ring-blue-500"
                                              }`}
                                              defaultValue={displayPercent}
                                              key={`percent-${key}-${period.id}-${displayPercent}`}
                                              disabled={isDisabled}
                                              onBlur={e => {
                                                const inputValue = parseFloat(e.target.value.replace(',', '.')) || 0;
                                                handleUpdatePlanningValue(key, period.id!, inputValue, isDraft);
                                              }}
                                              onKeyDown={e => {
                                                if (e.key === 'Enter') {
                                                  e.currentTarget.blur();
                                                }
                                              }}
                                            />
                                          </TooltipTrigger>
                                          <TooltipContent side="top" className="p-2">
                                            <div className="flex flex-col gap-1 text-sm">
                                              {absencePlanningTooltip}
                                              <div className="flex items-center gap-2">
                                                <span className="w-2 h-2 rounded-full bg-green-500"></span>
                                                <span>Stunden pro Tag: {effectiveDailyHours.toFixed(1)}h</span>
                                              </div>
                                              {aggregatedHint && (
                                                <div className="flex items-center gap-2 text-amber-200">
                                                  <span className="w-2 h-2 rounded-full bg-amber-400"></span>
                                                  <span>{aggregatedHint}</span>
                                                </div>
                                              )}
                                            </div>
                                            {disabledTitle && (
                                              <div className="mt-1 pt-1 border-t text-xs text-gray-200 whitespace-pre-line">
                                                {disabledTitle}
                                              </div>
                                            )}
                                          </TooltipContent>
                                        </Tooltip>
                                      </TooltipProvider>
                                    ) : (
                                      <Input
                                        type="text"
                                        inputMode="decimal"
                                        min="0"
                                        max={maxPercent}
                                        className={`${percentWidth} h-7 text-center ${
                                          isAggregatedFromSprints 
                                            ? "bg-blue-50 font-semibold" 
                                            : "bg-gray-100 text-gray-500 border-gray-300"
                                        }`}
                                        value={displayPercent}
                                        disabled={true}
                                      />
                                    )}
                                  </TableCell>
                                  {/* Stunden Feld */}
                                  <TableCell className="align-middle py-2 text-center">
                                    {inputMode === "hours" ? (
                                      <TooltipProvider>
                                        <Tooltip>
                                          <TooltipTrigger asChild>
                                            <Input
                                              type="text"
                                              inputMode="decimal"
                                              min="0"
                                              max={maxPeriodHours}
                                              className={`${hoursWidth} h-7 text-center ${
                                                isAggregatedFromSprints 
                                                  ? "bg-green-50 font-semibold border-green-300" 
                                                  : "border-green-300 bg-green-50 focus:border-green-500 focus:ring-green-500"
                                              }`}
                                              defaultValue={displayHours}
                                              key={`hours-${key}-${period.id}-${displayHours}`}
                                              disabled={isDisabled}
                                              onBlur={e => {
                                                const inputHours = parseFloat(e.target.value.replace(',', '.')) || 0;
                                                // Convert period hours back to utilization percentage
                                                // utilization% = (inputHours / (workingDays * effectiveDailyHours)) * 100
                                                const totalPossibleHours = periodWorkingDays * effectiveDailyHours;
                                                const percentFromHours = totalPossibleHours > 0 
                                                  ? (inputHours / totalPossibleHours) * 100 
                                                  : 0;
                                                handleUpdatePlanningValue(key, period.id!, percentFromHours, isDraft);
                                              }}
                                              onKeyDown={e => {
                                                if (e.key === 'Enter') {
                                                  e.currentTarget.blur();
                                                }
                                              }}
                                            />
                                          </TooltipTrigger>
                                          <TooltipContent side="top" className="p-2">
                                            <div className="flex flex-col gap-1 text-sm">
                                              {absencePlanningTooltip}
                                              <div className="flex items-center gap-2">
                                                <span className="w-2 h-2 rounded-full bg-green-500"></span>
                                                <span>Stunden pro Tag: {effectiveDailyHours.toFixed(1)}h</span>
                                              </div>
                                              {aggregatedHint && (
                                                <div className="flex items-center gap-2 text-amber-200">
                                                  <span className="w-2 h-2 rounded-full bg-amber-400"></span>
                                                  <span>{aggregatedHint}</span>
                                                </div>
                                              )}
                                            </div>
                                            {disabledTitle && (
                                              <div className="mt-1 pt-1 border-t text-xs text-gray-200 whitespace-pre-line">
                                                {disabledTitle}
                                              </div>
                                            )}
                                          </TooltipContent>
                                        </Tooltip>
                                      </TooltipProvider>
                                    ) : (
                                      <Input
                                        type="number"
                                        step="0.1"
                                        min="0"
                                        max={maxPeriodHours}
                                        className={`${hoursWidth} h-7 text-center ${
                                          isAggregatedFromSprints 
                                            ? "bg-green-50 font-semibold" 
                                            : "bg-gray-100 text-gray-500 border-gray-300"
                                        }`}
                                        value={displayHours}
                                        disabled={true}
                                      />
                                    )}
                                  </TableCell>
                                  {/* Kosten Feld */}
                                  <TableCell className="text-right align-middle py-2 text-xs pr-2">
                                    <div className={`min-w-0 text-gray-600 ${isAggregatedFromSprints ? "font-semibold" : ""}`}>
                                      {shouldShowCosts ? (costs ?? 0).toLocaleString("de-CH", { style: "currency", currency: "CHF" }) : "-"}
                                    </div>
                                  </TableCell>
                                </React.Fragment>
                              );
                            })}
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>

    {/* PI-Auswahl Dialog für Detailplanung */}
    <Dialog open={showPiSelectDialog} onOpenChange={(open) => {
      if (!open) setShowPiSelectDialog(false);
    }}>
      <DialogContent className="sm:max-w-lg h-[90vh] max-h-[90vh] flex flex-col">
        <DialogHeader className="flex-shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <Calendar className="w-5 h-5" />
            PI für Detailplanung auswählen
          </DialogTitle>
          <DialogDescription>
            Wählen Sie das Program Increment, dessen Sprints Sie in der Detailplanung bearbeiten möchten.
            Die PI-Werte werden automatisch in die zukünftigen Sprints übertragen, sofern diese noch keine eigenen Werte haben.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2 mt-2 flex-1 min-h-0 overflow-y-auto pr-1">
          {pis.length === 0 ? (
            <p className="text-sm text-gray-500 text-center py-4">Keine PIs für dieses Programm vorhanden.</p>
          ) : (
            pis.map(pi => {
              const piSprints = sprintsByPIMap.get(pi.id!) || [];
              const startDate = pi.start_date ? format(new Date(pi.start_date), "dd.MM.yy") : "";
              const endDate = pi.end_date ? format(new Date(pi.end_date), "dd.MM.yy") : "";
              return (
                <Button
                  key={pi.id}
                  variant="outline"
                  className="w-full justify-start h-auto py-3 px-4 hover:bg-blue-50 hover:border-blue-300"
                  onClick={() => handleSelectPiForDetail(pi.id!)}
                >
                  <div className="flex flex-col items-start gap-1 w-full">
                    <div className="flex items-center justify-between w-full">
                      <span className="font-medium">{pi.name}</span>
                      <Badge variant="secondary" className="text-xs">
                        {piSprints.length} Sprint{piSprints.length !== 1 ? 's' : ''}
                      </Badge>
                    </div>
                    <span className="text-xs text-gray-500">{startDate} – {endDate}</span>
                  </div>
                </Button>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>

    {/* Incomplete Draft Rows Warning Dialog (shown when "Planung speichern" is clicked
        and one or more added rows are not yet confirmed/complete) */}
    <AlertDialog open={showIncompleteRowsWarning} onOpenChange={setShowIncompleteRowsWarning}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-100">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
            </div>
            <AlertDialogTitle>
              {incompleteRowsCount === 1 ? "Zeile nicht bestätigt" : "Zeilen nicht bestätigt"}
            </AlertDialogTitle>
          </div>
          <AlertDialogDescription className="pt-2 text-gray-700">
            {incompleteRowsCount === 1 ? (
              <>
                Es gibt <strong>1 Zeile</strong>, welche noch nicht mit dem grünen
                Haken bestätigt wurde. Diese Zeile wird beim Speichern{" "}
                <strong>nicht berücksichtigt</strong> und geht verloren.
              </>
            ) : (
              <>
                Es gibt <strong>{incompleteRowsCount} Zeilen</strong>, welche noch
                nicht mit dem grünen Haken bestätigt wurden. Diese Zeilen werden
                beim Speichern <strong>nicht berücksichtigt</strong> und gehen
                verloren.
              </>
            )}
            <div className="mt-3 text-sm text-gray-600">
              Möchtest Du trotzdem fortfahren und nur die vollständigen Zeilen speichern?
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setShowIncompleteRowsWarning(false)}>
            Abbrechen
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={async () => {
              setShowIncompleteRowsWarning(false);
              await performSave();
            }}
            className="bg-amber-600 hover:bg-amber-700 focus:ring-amber-600"
          >
            Zustimmen
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    {/* Program Change Warning Dialog */}
    <AlertDialog open={showProgramChangeWarning} onOpenChange={setShowProgramChangeWarning}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-100">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
            </div>
            <AlertDialogTitle>Nicht gespeicherte Änderungen</AlertDialogTitle>
          </div>
          <AlertDialogDescription className="pt-2 text-gray-700">
            Sie haben nicht gespeicherte Änderungen. Wenn Sie das Programm wechseln, gehen diese Änderungen verloren.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={cancelProgramChange}>Abbrechen</AlertDialogCancel>
          <AlertDialogAction
            onClick={confirmProgramChange}
            className="bg-amber-600 hover:bg-amber-700 focus:ring-amber-600"
          >
            Programm wechseln
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    {/* Lösch-Bestätigungsdialog */}
    <AlertDialog 
      open={deleteConfirmDialog.open} 
      onOpenChange={(open) => setDeleteConfirmDialog(prev => ({ ...prev, open }))}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-red-100">
              <AlertTriangle className="h-5 w-5 text-red-600" />
            </div>
            <AlertDialogTitle>Planungszeile löschen?</AlertDialogTitle>
          </div>
          <AlertDialogDescription className="pt-2 text-gray-700">
            Möchten Sie die folgende Planungszeile wirklich löschen?
            <div className="mt-2 p-3 bg-gray-50 rounded-md border">
              <span className="font-medium text-gray-900">{deleteConfirmDialog.rowDescription}</span>
            </div>
            <div className="mt-3 text-sm text-gray-600">
              Diese Aktion kann nicht rückgängig gemacht werden. Alle zugehörigen Planungsdaten werden endgültig entfernt.
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Abbrechen</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              if (deleteConfirmDialog.rowId) {
                executeDeleteRow(deleteConfirmDialog.rowId);
              }
              setDeleteConfirmDialog({ open: false, rowId: null, rowDescription: "" });
            }}
            className="bg-red-600 hover:bg-red-700 focus:ring-red-600"
          >
            <Trash2 className="w-4 h-4 mr-2" />
            Löschen
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    {/* Hinweis bei Team-Wechsel mit vorhandenen Ist-Daten (Fall 2.1 / 2.2) */}
    <AlertDialog
      open={teamChangeConfirm !== null}
      onOpenChange={(open) => { if (!open) setTeamChangeConfirm(null); }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-100">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
            </div>
            <AlertDialogTitle>Achtung</AlertDialogTitle>
          </div>
          <AlertDialogDescription className="pt-2 text-gray-700">
            Du bist dabei, dem Mitarbeiter das Team{" "}
            <span className="font-semibold text-gray-900">{teamChangeConfirm?.teamName}</span>{" "}
            zuzuteilen.
            <div className="mt-3">
              {teamChangeConfirm?.multipleTeams ? (
                <>
                  Nach der Zuteilung können die Ist-Kosten nicht mehr eindeutig
                  einem Team zugewiesen werden.
                </>
              ) : (
                <>
                  Nach der Zuteilung werden auch die bisherigen Ist-Kosten dem
                  Team{" "}
                  <span className="font-semibold text-gray-900">{teamChangeConfirm?.teamName}</span>{" "}
                  zugewiesen.
                </>
              )}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setTeamChangeConfirm(null)}>
            Abbrechen
          </AlertDialogCancel>
          <AlertDialogAction onClick={confirmTeamChange}>
            Fortfahren
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    {/* Hinweis bei Projekt-Wechsel mit vorhandenen Ist-Daten (Fall 3.2) */}
    <AlertDialog
      open={projectChangeConfirm !== null}
      onOpenChange={(open) => { if (!open) setProjectChangeConfirm(null); }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-100">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
            </div>
            <AlertDialogTitle>Achtung</AlertDialogTitle>
          </div>
          <AlertDialogDescription className="pt-2 text-gray-700">
            Du bist dabei, den Mitarbeiter mit verknüpften Ist-Kosten einem
            neuen Projekt zuzuordnen.
            <div className="mt-3">
              Dadurch geht die Teamzuordnung der Ist-Daten auf dem Projekt{" "}
              <span className="font-semibold text-gray-900">{projectChangeConfirm?.previousProjectName}</span>{" "}
              verloren.
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setProjectChangeConfirm(null)}>
            Abbrechen
          </AlertDialogCancel>
          <AlertDialogAction onClick={confirmProjectChange}>
            Fortfahren
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
}
