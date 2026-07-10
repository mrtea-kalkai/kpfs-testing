"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TagInput } from "@/components/ui/tag-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Edit,
  Power,
  PowerOff,
  ExternalLink,
  Save,
  X,
  Layers,
  Search,
  MoreVertical,
  Copy,
  Trash2,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";

// Force toast text to always be black on the Epic tab, regardless of theme/variant.
const BLACK_TEXT_TOAST = {
  classNames: {
    toast: "!text-black",
    title: "!text-black",
    description: "!text-black",
  },
} as const;
import { fetchAPI, mutateAPI } from "@/lib/api";
import {
  CostCenterDTO,
  ProjectDTO,
  EpicDTO,
  MitarbeiterDTO,
  CostCenterDTOArraySchema,
  CostCenterDTOSchema,
  ProjectDTOArraySchema,
  EpicDTOArraySchema,
  EpicDTOSchema,
  EpicType,
  ReleaseStatus,
  MitarbeiterDTOArraySchema,
  BudgetChangeHistoryDTO,
} from "@/lib/types";
import { formatCurrency } from "@/lib/utils";
import { z } from "zod";
import { format } from "date-fns";
import { de } from "date-fns/locale";
import BudgetPlanningEpicsCard from "./budget-planning-epics-card";
import { MitarbeiterCombobox } from "@/components/ui/mitarbeiter-combobox";
import BudgetChangeReasonDialog from "./budget-change-reason-dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import BudgetHistoryInfoIcon from "./budget-history-info-icon";
import { usePermissions } from "@/hooks/use-permissions";
import { useConfirmDelete } from "@/components/ui/confirm-delete-dialog";
import { getBudgetplanungFilters, setBudgetplanungFilters } from "@/lib/session-filters";

const ITEMS_PER_BATCH = 50; // For infinite scroll

// Lightweight schema for the cross-program PSP duplicate check
const PspCheckEpicSchema = z.object({
  id: z.string(),
  name: z.string(),
  psp_elements: z.array(z.string()).default([]),
  program_id: z.string(),
  program: z
    .object({ id: z.string(), name: z.string() })
    .nullable(),
  project: z
    .object({
      id: z.string(),
      name: z.string(),
      internal_id: z.string(),
    })
    .nullable(),
});
const PspCheckEpicArraySchema = z.array(PspCheckEpicSchema);
type PspCheckEpic = z.infer<typeof PspCheckEpicSchema>;

// Per-Epic-Status: ist das Feld „Projekt *" editierbar? Wird beim Laden der
// Epic-Verwaltung über /api/epics/project-edit-status ermittelt.
const EpicProjectEditStatusSchema = z.object({
  epic_id: z.string(),
  has_sachmittel: z.boolean(),
  has_istdaten: z.boolean(),
  project_editable: z.boolean(),
  tooltip: z.string(),
  messages: z.array(z.string()),
});
const EpicProjectEditStatusArraySchema = z.array(EpicProjectEditStatusSchema);
type EpicProjectEditStatus = z.infer<typeof EpicProjectEditStatusSchema>;

interface EpicsTabProps {
  programId: string;
  selectedProjectId?: string | null;
  activeYears?: number[];
  /**
   * Reports to the parent whether an existing epic is currently open in edit
   * mode. The parent uses this to decide whether a program-filter switch needs
   * to be confirmed first (see the program-switch confirmation dialog on the
   * budgets page). Only true while the "Epic bearbeiten" card is open.
   */
  onEditingChange?: (isEditing: boolean) => void;
}

export default function BudgetEpicsTab({
  programId,
  selectedProjectId,
  activeYears = [],
  onEditingChange,
}: EpicsTabProps) {
  const { canWrite } = usePermissions();
  const canWriteEpic = canWrite("konfiguration.budget.epic");
  const [epics, setEpics] = useState<EpicDTO[]>([]);
  // Lightweight list of ALL epics across every program – used purely to
  // validate that a PSP-element is not already assigned anywhere in the system.
  // This is independent from the visible/filtered epic list.
  const [allEpicsForPspCheck, setAllEpicsForPspCheck] = useState<
    PspCheckEpic[]
  >([]);

  // Per-Epic-Status (keyed by epic id): ob das Feld „Projekt *" editierbar ist
  // und – falls nicht – welche Tooltip-Meldung(en) anzuzeigen sind. Wird beim
  // Laden der Epic-Verwaltung gefüllt.
  const [projectEditStatus, setProjectEditStatus] = useState<
    Record<string, EpicProjectEditStatus>
  >({});
  const [costCenters, setCostCenters] = useState<CostCenterDTO[]>([]);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [mitarbeiter, setMitarbeiter] = useState<MitarbeiterDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingEpic, setEditingEpic] = useState<EpicDTO | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // Delete confirmation dialog
  const { confirm: confirmDelete, dialog: deleteDialog } = useConfirmDelete();

  // Load saved filters from session on mount
  const savedFilters = useMemo(() => getBudgetplanungFilters(), []);
  
  // Filters - initialize from session storage
  const [showInactive, setShowInactive] = useState(() => savedFilters.epicsShowInactive ?? false);
  const [showAll, setShowAll] = useState(() => savedFilters.epicsShowAll ?? false);
  const [searchQuery, setSearchQuery] = useState(() => savedFilters.epicsSearchQuery ?? "");
  const [projectFilter, setProjectFilter] = useState<string>("");
  const [lbcFilter, setLbcFilter] = useState<string>(() => savedFilters.epicsLbcFilter ?? "");
  const [typeFilter, setTypeFilter] = useState<string>(() => savedFilters.epicsTypeFilter ?? "all");
  const [statusFilter, setStatusFilter] = useState<string>(() => savedFilters.epicsStatusFilter ?? "all");

  // Track data changes to refresh the budget planning card
  const [refreshKey, setRefreshKey] = useState(0);

  // Budget change reason dialog state
  const [showReasonDialog, setShowReasonDialog] = useState(false);
  const [pendingSubmitData, setPendingSubmitData] = useState<Partial<EpicDTO> | null>(null);

  // Modal shown when the last PSP element cannot be removed because accrued or
  // invoiced values still exist for cost plan entries linked to this epic.
  const [showPspRequiredDialog, setShowPspRequiredDialog] = useState(false);

  // Infinite scroll state
  const [visibleCount, setVisibleCount] = useState(ITEMS_PER_BATCH);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Sorting state
  type SortField =
    | "name"
    | "type"
    | "project"
    | "costCenter"
    | "status"
    | "start"
    | "end"
    | "budget"
    | "points"
    | "psp"
    | "owner";
  type SortDirection = "asc" | "desc" | null;
  const [sortField, setSortField] = useState<SortField | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>(null);

  // Save filters to session when they change
  useEffect(() => {
    setBudgetplanungFilters({
      epicsLbcFilter: lbcFilter,
      epicsTypeFilter: typeFilter,
      epicsStatusFilter: statusFilter,
      epicsShowInactive: showInactive,
      epicsShowAll: showAll,
      epicsSearchQuery: searchQuery,
    });
  }, [lbcFilter, typeFilter, statusFilter, showInactive, showAll, searchQuery]);

  // Form state
  const [formData, setFormData] = useState<
    Partial<EpicDTO & { owner_id: string | null }>
  >({
    name: "",
    description: "",
    program_id: programId,
    project_id: undefined,
    cost_center_id: "",
    owner_id: null,
    type: "personal_team",
    psp_elements: [],
    cost_accounting_circle: "",
    jira_id: "",
    jira_link: "",
    release_status: "backlog",
    start_date: "",
    end_date: "",
    budget: 0,
    story_points: undefined,
    is_active: true,
  });


  // Sorting functions
  const handleSort = (field: SortField) => {
    if (sortField === field) {
      if (sortDirection === "asc") {
        setSortDirection("desc");
      } else if (sortDirection === "desc") {
        setSortField(null);
        setSortDirection(null);
      } else {
        setSortDirection("asc");
      }
    } else {
      setSortField(field);
      setSortDirection("asc");
    }
  };

  const getSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="ml-1 h-3 w-3 text-gray-400" />;
    }
    if (sortDirection === "asc") {
      return <ArrowUp className="ml-1 h-3 w-3 text-blue-600" />;
    }
    if (sortDirection === "desc") {
      return <ArrowDown className="ml-1 h-3 w-3 text-blue-600" />;
    }
    return <ArrowUpDown className="ml-1 h-3 w-3 text-gray-400" />;
  };

  // Load data
  const loadData = useCallback(async () => {
    try {
      setIsLoading(true);

      const [
        epicsData,
        costCentersData,
        projectsData,
        mitarbeiterData,
        allEpicsPspData,
        projectEditStatusData,
      ] = await Promise.all([
          fetchAPI<EpicDTO[]>(
            `/api/epics?program_id=${programId}`,
            EpicDTOArraySchema
          ),
          fetchAPI<CostCenterDTO[]>(
            `/api/cost-centers?program_id=${programId}`,
            CostCenterDTOArraySchema
          ),
          fetchAPI<ProjectDTO[]>(
            `/api/projects?program_id=${programId}`,
            ProjectDTOArraySchema
          ),
          fetchAPI<MitarbeiterDTO[]>(
            `/api/mitarbeiter`,
            MitarbeiterDTOArraySchema
          ),
          fetchAPI<PspCheckEpic[]>(
            `/api/epics?psp_check=1`,
            PspCheckEpicArraySchema
          ),
          fetchAPI<EpicProjectEditStatus[]>(
            `/api/epics/project-edit-status?program_id=${programId}`,
            EpicProjectEditStatusArraySchema
          ),
        ]);

      setEpics(epicsData);
      setCostCenters(costCentersData);
      setProjects(projectsData);
      setMitarbeiter(mitarbeiterData);
      setAllEpicsForPspCheck(allEpicsPspData);

      // Status pro Epic in eine Map umwandeln für schnellen Zugriff.
      const statusMap: Record<string, EpicProjectEditStatus> = {};
      for (const status of projectEditStatusData) {
        statusMap[status.epic_id] = status;
      }
      setProjectEditStatus(statusMap);

      // If the currently selected Kostenträger filter does not belong to the
      // freshly loaded program (e.g. the program was switched on another page),
      // fall back to "Alle Kostenträger" so the view reflects the new program's
      // cost centers.
      setLbcFilter((current) => {
        if (!current || current === "__all__") return current;
        const stillExists = costCentersData.some((cc) => cc.id === current);
        return stillExists ? current : "__all__";
      });
    } catch (error: unknown) {
      console.error("Fehler beim Laden der Daten:", error);
      const errorMessage =
        error instanceof Error
          ? error.message
          : "Daten konnten nicht geladen werden";
      toast.error("Fehler beim Laden", {
        ...BLACK_TEXT_TOAST,
        description: errorMessage,
      });
    } finally {
      setIsLoading(false);
    }
  }, [programId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Load the cost center for the editing epic if it's not in the list
  useEffect(() => {
    const loadMissingCostCenter = async () => {
      if (editingEpic?.cost_center_id && costCenters.length > 0) {
        const hasCostCenter = costCenters.some(
          (cc) => cc.id === editingEpic.cost_center_id
        );

        if (!hasCostCenter) {
          try {
            const costCenter = await fetchAPI<CostCenterDTO>(
              `/api/cost-centers/${editingEpic.cost_center_id}`,
              CostCenterDTOSchema
            );
            setCostCenters((prev) => [...prev, costCenter]);
          } catch (error) {
            console.error("Error loading cost center:", error);
          }
        }
      }
    };

    loadMissingCostCenter();
  }, [editingEpic, costCenters]);

  // Set default project filter if selectedProjectId is provided
  useEffect(() => {
    if (selectedProjectId) {
      if (selectedProjectId === "__all__") {
        setProjectFilter("");
      } else {
        setProjectFilter(selectedProjectId);
      }
    }
  }, [selectedProjectId]);

  // Helper function to format date for input field
  const formatDateForInput = (
    dateString: string | null | undefined
  ): string => {
    if (!dateString) return "";
    return dateString.split("T")[0];
  };

  // Reset form when creating new
  useEffect(() => {
    if (!editingEpic && !showForm) {
      setFormData({
        name: "",
        description: "",
        program_id: programId,
        project_id:
          projectFilter && projectFilter !== "__all__"
            ? projectFilter
            : undefined,
        cost_center_id: "",
        owner_id: null,
        type: "personal_team",
        psp_elements: [],
        cost_accounting_circle: "",
        jira_id: "",
        jira_link: "",
        release_status: "backlog", // "backlog" entspricht "Offen" in der Anzeige
        start_date: "",
        end_date: "",
        budget: 0,
        story_points: 0,
        is_active: true,
      });
    }
  }, [editingEpic, showForm, programId, projectFilter]);

  // Keep formData.program_id in sync with the currently active program while
  // creating a new epic. The user may switch the top-level program filter while
  // the "Neues Epic erstellen" card is open; without this sync the form would
  // still carry the previously selected program_id and the epic would be saved
  // into the wrong program. This runs silently and does not affect the UX.
  useEffect(() => {
    if (showForm && !editingEpic) {
      setFormData((prev) =>
        prev.program_id === programId ? prev : { ...prev, program_id: programId }
      );
    }
  }, [programId, showForm, editingEpic]);

  // Same handling for the "Epic bearbeiten" card: when the active program
  // actually changes while editing (only ever reaches here AFTER the user
  // confirmed the switch in the parent's confirmation dialog), sync
  // formData.program_id to the new program and reset the now-invalid Projekt /
  // Kostenträger selections so they are re-picked from the new program –
  // mirroring the create-new-epic behaviour.
  useEffect(() => {
    if (showForm && editingEpic) {
      setFormData((prev) =>
        prev.program_id === programId
          ? prev
          : {
              ...prev,
              program_id: programId,
              project_id: undefined,
              cost_center_id: "",
            }
      );
    }
  }, [programId, showForm, editingEpic]);

  // Report edit-mode state up to the parent so it can gate program-filter
  // switches behind a confirmation dialog. We are "editing" whenever the form
  // is open for an existing epic.
  useEffect(() => {
    onEditingChange?.(showForm && editingEpic !== null);
  }, [showForm, editingEpic, onEditingChange]);

  // Make sure we clear the editing signal when the component unmounts so a
  // stale "editing" flag never lingers in the parent.
  useEffect(() => {
    return () => {
      onEditingChange?.(false);
    };
  }, [onEditingChange]);

  const handleEdit = (epic: EpicDTO) => {
    setFormData({
      id: epic.id,
      name: epic.name,
      description: epic.description,
      program_id: epic.program_id,
      project_id: epic.project_id ?? undefined,
      cost_center_id: epic.cost_center_id ?? "",
      owner_id: epic.owner_id ?? null,
      type: epic.type ?? "personal_team",
      psp_elements: epic.psp_elements ?? [],
      cost_accounting_circle: epic.cost_accounting_circle ?? "",
      jira_id: epic.jira_id ?? "",
      jira_link: epic.jira_link ?? "",
      release_status: epic.release_status ?? "backlog",
      start_date: formatDateForInput(epic.start_date),
      end_date: formatDateForInput(epic.end_date),
      budget: epic.budget ?? 0,
      story_points: epic.story_points ?? undefined,
      is_active: epic.is_active !== undefined ? epic.is_active : true,
    });
    setEditingEpic(epic);
    setTimeout(() => setShowForm(true), 0);
  };

  const handleToggleActive = async (epic: EpicDTO) => {
    try {
      await mutateAPI(`/api/epics/${epic.id}`, "PATCH", EpicDTOSchema, {
        is_active: !epic.is_active,
      } as EpicDTO);

      toast.success(epic.is_active ? "Epic deaktiviert" : "Epic aktiviert", {
        ...BLACK_TEXT_TOAST,
        description: `${epic.name} wurde ${
          epic.is_active ? "deaktiviert" : "aktiviert"
        }.`,
      });

      await loadData();
      setRefreshKey((prev) => prev + 1);
    } catch (error: unknown) {
      console.error("Fehler beim Aktivieren/Deaktivieren:", error);
      const errorMessage =
        error instanceof Error
          ? error.message
          : "Epic konnte nicht aktualisiert werden";
      toast.error("Fehler", {
        ...BLACK_TEXT_TOAST,
        description: errorMessage,
      });
    }
  };

  const handleDuplicate = async (epic: EpicDTO) => {
    try {
      const duplicateData: Partial<EpicDTO> = {
        name: `${epic.name} (Kopie)`,
        description: epic.description,
        program_id: epic.program_id,
        project_id: epic.project_id,
        cost_center_id: epic.cost_center_id,
        owner_id: epic.owner_id,
        type: epic.type,
        psp_elements: [], // PSP elements should not be duplicated
        cost_accounting_circle: epic.cost_accounting_circle,
        jira_id: null,
        jira_link: null,
        release_status: "backlog",
        start_date: epic.start_date,
        end_date: epic.end_date,
        budget: epic.budget,
        story_points: epic.story_points,
        is_active: true,
      };

      await mutateAPI(
        "/api/epics",
        "POST",
        EpicDTOSchema,
        duplicateData as EpicDTO
      );

      toast.success("Epic dupliziert", {
        ...BLACK_TEXT_TOAST,
        description: `${duplicateData.name} wurde erfolgreich erstellt.`,
      });

      await loadData();
      setRefreshKey((prev) => prev + 1);
    } catch (error: unknown) {
      console.error("Fehler beim Duplizieren:", error);
      const errorMessage =
        error instanceof Error
          ? error.message
          : "Epic konnte nicht dupliziert werden";
      toast.error("Fehler beim Duplizieren", {
        ...BLACK_TEXT_TOAST,
        description: errorMessage,
      });
    }
  };

  const handleDelete = async (epic: EpicDTO) => {
    if (!epic.id) {
      return;
    }

    // Pre-check whether the epic can be deleted at all. If not, immediately
    // show a centered popup with the reason instead of opening the confirm
    // dialog – this saves the user an extra click.
    try {
      const checkResponse = await fetch(
        `/api/epics/${epic.id}/can-delete`,
        { method: "GET" }
      );
      const checkData: { canDelete?: boolean; reason?: string } =
        await checkResponse.json().catch(() => ({}));

      if (!checkResponse.ok || checkData.canDelete === false) {
        confirmDelete({
          title: "Löschen nicht möglich",
          description:
            checkData.reason ||
            "Dieses Epic kann derzeit nicht gelöscht werden.",
          confirmText: "Verstanden",
          variant: "danger",
          hideCancel: true,
          onConfirm: () => {
            // No-op: the dialog only acknowledges the error.
          },
        });
        return;
      }
    } catch (error) {
      console.error("Fehler beim Prüfen der Löschbarkeit:", error);
      confirmDelete({
        title: "Löschen nicht möglich",
        description:
          "Beim Prüfen der Löschbarkeit ist ein Fehler aufgetreten. Bitte versuchen Sie es später erneut.",
        confirmText: "Verstanden",
        variant: "danger",
        hideCancel: true,
        onConfirm: () => {
          // No-op
        },
      });
      return;
    }

    // Use centered confirm dialog
    confirmDelete({
      title: "Epic löschen?",
      itemName: epic.name,
      description: `Möchten Sie das Epic "${epic.name}" wirklich löschen? Diese Aktion kann nicht rückgängig gemacht werden.`,
      confirmText: "Löschen",
      cancelText: "Abbrechen",
      variant: "danger",
      onConfirm: async () => {
        try {
          const response = await fetch(`/api/epics/${epic.id}`, {
            method: "DELETE",
          });

          if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(
              errorData.error || `Fehler beim Löschen: ${response.status}`
            );
          }

          toast.success("Epic gelöscht", {
            ...BLACK_TEXT_TOAST,
            description: `${epic.name} wurde erfolgreich gelöscht.`,
          });

          await loadData();
          setRefreshKey((prev) => prev + 1);
        } catch (error: unknown) {
          console.error("Fehler beim Löschen:", error);
          const errorMessage =
            error instanceof Error
              ? error.message
              : "Epic konnte nicht gelöscht werden";
          toast.error("Fehler beim Löschen", {
            ...BLACK_TEXT_TOAST,
            description: errorMessage,
          });
        }
      },
    });
  };

  // Validate PSP elements for duplicates – checks against ALL epics in the
  // system (across every program), not only the currently filtered/loaded ones.
  const validatePspElements = (
    pspElements: string[]
  ): {
    valid: boolean;
    warnings: string[];
    conflicts: Array<{
      psp: string;
      epicId?: string;
      epicName: string;
      projectName: string;
      programName: string;
      sameProgram: boolean;
    }>;
  } => {
    const warnings: string[] = [];
    const conflicts: Array<{
      psp: string;
      epicId?: string;
      epicName: string;
      projectName: string;
      programName: string;
      sameProgram: boolean;
    }> = [];
    const currentEpicId = editingEpic?.id;

    pspElements.forEach((psp) => {
      const trimmed = psp.trim();
      if (!trimmed) return;
      const existingEpic = allEpicsForPspCheck.find(
        (e) => e.id !== currentEpicId && e.psp_elements?.includes(trimmed)
      );

      if (existingEpic) {
        const projectName =
          existingEpic.project?.name || "Unbekanntes Projekt";
        const programName =
          existingEpic.program?.name || "Unbekanntes Programm";
        const sameProgram = existingEpic.program_id === programId;
        warnings.push(
          `PSP-Element "${trimmed}" wird bereits verwendet in Epic "${existingEpic.name}" (Programm: ${programName}, Projekt: ${projectName}).`
        );
        conflicts.push({
          psp: trimmed,
          epicId: existingEpic.id,
          epicName: existingEpic.name,
          projectName,
          programName,
          sameProgram,
        });
      }
    });

    return { valid: conflicts.length === 0, warnings, conflicts };
  };

  // Live PSP-conflict detection while the user types/adds tags in the form
  const pspConflicts = useMemo(() => {
    const list = formData.psp_elements ?? [];
    if (!list.length) return [];
    return validatePspElements(list).conflicts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.psp_elements, allEpicsForPspCheck, editingEpic?.id, programId]);

  // Check if budget-related fields have changed
  const hasBudgetFieldsChanged = useCallback((newData: Partial<EpicDTO>): boolean => {
    if (!editingEpic) return false;
    
    const budgetChanged = (newData.budget ?? 0) !== (editingEpic.budget ?? 0);
    const startDateChanged = (newData.start_date ?? null) !== (editingEpic.start_date ? editingEpic.start_date.split('T')[0] : null);
    const endDateChanged = (newData.end_date ?? null) !== (editingEpic.end_date ? editingEpic.end_date.split('T')[0] : null);
    
    return budgetChanged || startDateChanged || endDateChanged;
  }, [editingEpic]);

  // Save budget change history
  const saveBudgetChangeHistory = useCallback(async (
    epicId: string,
    epicName: string,
    submitData: Partial<EpicDTO>,
    reason: string
  ) => {
    const historyData: BudgetChangeHistoryDTO = {
      entity_type: 'epic',
      entity_id: epicId,
      entity_name: epicName,
      budget: submitData.budget ?? null,
      start_date: submitData.start_date ?? null,
      end_date: submitData.end_date ?? null,
      remark: reason,
      changed_by: 'System', // Default user for now
    };

    try {
      const response = await fetch('/api/budget-change-history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(historyData),
      });
      
      if (!response.ok) {
        console.error('[saveBudgetChangeHistory] Failed to save history');
      }
    } catch (error) {
      console.error('[saveBudgetChangeHistory] Error:', error);
    }
  }, []);

  // Check if budget-related fields have values (for initial history entry)
  const hasBudgetFieldsWithValue = useCallback((data: Partial<EpicDTO>): boolean => {
    const hasBudget = (data.budget ?? 0) > 0;
    const hasStartDate = !!data.start_date;
    const hasEndDate = !!data.end_date;
    
    return hasBudget || hasStartDate || hasEndDate;
  }, []);

  // Perform the actual save
  const performSave = useCallback(async (submitData: Partial<EpicDTO>, reason?: string) => {
    setIsSubmitting(true);

    try {
      if (editingEpic?.id) {
        const response = await fetch(`/api/epics/${editingEpic.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(submitData),
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          // Projektumteilung blockiert, weil Sachmittel und/oder Ist-Daten
          // vorhanden sind.
          if (
            response.status === 409 &&
            (errorData?.code === "PROJECT_CHANGE_BLOCKED" ||
              errorData?.code === "ISTDATEN_PRESENT")
          ) {
            confirmDelete({
              title: "Umteilung nicht möglich",
              description:
                errorData.error ||
                "Die Umteilung des Projekts kann für dieses Epic nicht vorgenommen werden.",
              confirmText: "Verstanden",
              variant: "warning",
              hideCancel: true,
              onConfirm: () => {
                // No-op: Dialog dient nur der Bestätigung der Meldung.
              },
            });
            return;
          }
          throw new Error(
            errorData?.error || `Fehler beim Speichern: ${response.status}`
          );
        }

        const updated = await response.json().catch(() => ({}));

        // Save change history if reason provided
        if (reason) {
          await saveBudgetChangeHistory(
            editingEpic.id,
            submitData.name || editingEpic.name,
            submitData,
            reason
          );
        }
        
        toast.success("Epic aktualisiert", {
          ...BLACK_TEXT_TOAST,
          description: `${submitData.name} wurde erfolgreich aktualisiert.`,
        });

        // Infomeldung bei erlaubter Projektumstellung (keine Ist-Daten).
        if (updated?.info) {
          confirmDelete({
            title: "Hinweis",
            description: updated.info,
            confirmText: "Verstanden",
            variant: "info",
            hideCancel: true,
            onConfirm: () => {
              // No-op: Dialog dient nur der Bestätigung der Meldung.
            },
          });
        }
      } else {
        // Create new epic
        const createdEpic = await mutateAPI(
          "/api/epics",
          "POST",
          EpicDTOSchema,
          submitData as EpicDTO
        );
        
        // Save initial history entry if budget-related fields have values
        if (createdEpic?.id && hasBudgetFieldsWithValue(submitData)) {
          await saveBudgetChangeHistory(
            createdEpic.id,
            submitData.name || 'Neues Epic',
            submitData,
            'Initialer Wert'
          );
        }
        
        toast.success("Epic erstellt", {
          ...BLACK_TEXT_TOAST,
          description: `${submitData.name} wurde erfolgreich erstellt.`,
        });
      }

      setShowForm(false);
      setEditingEpic(null);
      setPendingSubmitData(null);
      await loadData();
      setRefreshKey((prev) => prev + 1);
    } catch (error: unknown) {
      console.error("Fehler beim Speichern:", error);
      const errorMessage =
        error instanceof Error
          ? error.message
          : "Epic konnte nicht gespeichert werden";
      toast.error("Fehler beim Speichern", {
        ...BLACK_TEXT_TOAST,
        description: errorMessage,
      });
    } finally {
      setIsSubmitting(false);
    }
  }, [editingEpic, loadData, saveBudgetChangeHistory, hasBudgetFieldsWithValue, confirmDelete]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validate required fields
    if (
      !formData.name ||
      !formData.cost_center_id ||
      !formData.type ||
      !formData.project_id
    ) {
      toast.error("Pflichtfelder fehlen", {
        ...BLACK_TEXT_TOAST,
        description:
          "Name, Typ, Projekt und Kostenträger müssen ausgefüllt werden.",
      });
      return;
    }

    // Validate PSP elements – block save when duplicates exist anywhere in the system
    if (formData.psp_elements && formData.psp_elements.length > 0) {
      const validation = validatePspElements(formData.psp_elements);
      if (!validation.valid) {
        toast.error("PSP-Element bereits vergeben", {
          ...BLACK_TEXT_TOAST,
          description:
            validation.warnings.join("\n") +
            "\n\nDas Epic kann nicht gespeichert werden, solange ein PSP-Element doppelt vergeben ist.",
          duration: 10000,
        });
        return;
      }
    }

    // Block removing the last PSP element when accrued/invoiced values still
    // exist for cost plan entries linked to this epic. At least one PSP element
    // must remain in that case.
    if (
      editingEpic?.id &&
      (editingEpic.psp_elements?.length ?? 0) > 0 &&
      (formData.psp_elements?.length ?? 0) === 0
    ) {
      try {
        const checkResponse = await fetch(
          `/api/epics/${editingEpic.id}/has-accrued-or-invoiced`,
          { method: "GET" }
        );
        const checkData: { hasAccruedOrInvoiced?: boolean } =
          await checkResponse.json();
        if (checkResponse.ok && checkData.hasAccruedOrInvoiced) {
          setShowPspRequiredDialog(true);
          return;
        }
      } catch (error) {
        console.error("Error checking accrued/invoiced for epic:", error);
        toast.error("Prüfung fehlgeschlagen", {
          ...BLACK_TEXT_TOAST,
          description:
            "Die Abgrenzungs-/Rechnungswerte konnten nicht geprüft werden. Bitte versuche es erneut.",
        });
        return;
      }
    }

    const submitData: Partial<EpicDTO> = {
      name: formData.name!,
      description: formData.description || null,
      // For new epics always use the currently active programId from props –
      // never trust formData.program_id, which could be stale if the user
      // switched the program filter while the form was open.
      program_id: editingEpic ? formData.program_id! : programId,
      project_id: formData.project_id || null,
      cost_center_id: formData.cost_center_id!,
      owner_id: formData.owner_id || null,
      type: formData.type!,
      psp_elements: formData.psp_elements || [],
      cost_accounting_circle: formData.cost_accounting_circle || null,
      jira_id: formData.jira_id || null,
      jira_link: formData.jira_link || null,
      release_status: formData.release_status!,
      start_date: formData.start_date || null,
      end_date: formData.end_date || null,
      budget: formData.budget || null,
      story_points: formData.story_points || null,
      is_active: formData.is_active !== undefined ? formData.is_active : true,
    };

    // Check if this is an update and if budget-related fields changed
    if (editingEpic?.id && hasBudgetFieldsChanged(submitData)) {
      // Show reason dialog
      setPendingSubmitData(submitData);
      setShowReasonDialog(true);
    } else {
      // No budget changes or new entry - save directly
      await performSave(submitData);
    }
  };

  // Handle reason dialog confirm
  const handleReasonConfirm = useCallback(async (reason: string) => {
    setShowReasonDialog(false);
    if (pendingSubmitData) {
      await performSave(pendingSubmitData, reason);
    }
  }, [pendingSubmitData, performSave]);

  // Handle reason dialog cancel
  const handleReasonCancel = useCallback(() => {
    setShowReasonDialog(false);
    setPendingSubmitData(null);
  }, []);

  const handleCancel = () => {
    setShowForm(false);
    setEditingEpic(null);
  };

  const handleFormChange = (
    field: keyof (EpicDTO & { owner_id: string | null }),
    value: unknown
  ) => {
    setFormData((prev) => {
      const updated = { ...prev, [field]: value };

      // When project_id changes, reset cost_center_id
      if (field === "project_id") {
        updated.cost_center_id = "";
      }

      return updated;
    });
  };

  // Get cost centers filtered by selected project
  const getFilteredCostCenters = () => {
    if (!formData.project_id) return [];
    return costCenters.filter(
      (cc) =>
        cc.project_id === formData.project_id &&
        (cc.is_active || cc.id === formData.cost_center_id)
    );
  };

  // Badge color helpers
  const getTypeColor = (type: EpicType) => {
    switch (type) {
      case "personal_team":
        return "bg-blue-100 text-blue-800 border-blue-200";
      case "personal_management":
        return "bg-purple-100 text-purple-800 border-purple-200";
      case "material":
        return "bg-orange-100 text-orange-800 border-orange-200";
      default:
        return "bg-gray-100 text-gray-800 border-gray-200";
    }
  };

  const getTypeText = (type: EpicType) => {
    switch (type) {
      case "personal_team":
        return "Personal (Team)";
      case "personal_management":
        return "Personal (Führung)";
      case "material":
        return "Sachmittel";
      default:
        return type;
    }
  };

  const getReleaseStatusColor = (status: ReleaseStatus) => {
    switch (status) {
      case "backlog":
        return "bg-gray-100 text-gray-800 border-gray-200";
      case "implementing":
        return "bg-yellow-100 text-yellow-800 border-yellow-200";
      case "done":
        return "bg-green-100 text-green-800 border-green-200";
      default:
        return "bg-gray-100 text-gray-800 border-gray-200";
    }
  };

  const getReleaseStatusText = (status: ReleaseStatus) => {
    switch (status) {
      case "backlog":
        return "Backlog";
      case "implementing":
        return "Implementing";
      case "done":
        return "Done";
      default:
        return status;
    }
  };

  // Calculate if epic budget exceeds cost center budget
  const isBudgetExceeded = (epic: EpicDTO): boolean => {
    const costCenter = costCenters.find((cc) => cc.id === epic.cost_center_id);
    if (!costCenter || !costCenter.budget) return false;

    const totalEpicBudget = epics
      .filter((e) => e.cost_center_id === epic.cost_center_id && e.is_active)
      .reduce((sum, e) => sum + (e.budget || 0), 0);

    return totalEpicBudget > costCenter.budget;
  };

  // Format date for display
  const formatDateDisplay = (dateString: string | null | undefined) => {
    if (!dateString) return "-";
    try {
      return format(new Date(dateString), "dd.MM.yy", { locale: de });
    } catch {
      return "-";
    }
  };

  // Filter and sort epics
  const filteredEpics = useMemo(() => {
    // Check if we should filter by years - if activeYears is empty, exclude everything
    const hasYearFilter = activeYears && activeYears.length > 0;

    // If no years are selected and we are not showing all, return empty array
    if (!hasYearFilter && !showAll) {
      return [];
    }

    // Determine effective project filter: use parent selectedProjectId if set, otherwise use local projectFilter
    const effectiveProjectFilter =
      selectedProjectId && selectedProjectId !== "__all__"
        ? selectedProjectId
        : projectFilter;

    let filtered = epics
      .filter((epic) => (showInactive ? true : epic.is_active))
      .filter((epic) => {
        if (!effectiveProjectFilter || effectiveProjectFilter === "__all__")
          return true;
        return epic.project_id === effectiveProjectFilter;
      })
      .filter((epic) => {
        if (!lbcFilter || lbcFilter === "__all__") return true;
        return epic.cost_center_id === lbcFilter;
      })
      .filter((epic) => {
        if (typeFilter === "all") return true;
        return epic.type === typeFilter;
      })
      .filter((epic) => {
        if (statusFilter === "all") return true;
        return epic.release_status === statusFilter;
      })
      .filter((epic) => {
        // Year filter - filter by epic date range (skipped when "show all" is active)
        if (showAll) return true;
        if (!epic.start_date && !epic.end_date) return true;

        const epicStartYear = epic.start_date
          ? new Date(epic.start_date).getFullYear()
          : Number.MIN_SAFE_INTEGER;
        const epicEndYear = epic.end_date
          ? new Date(epic.end_date).getFullYear()
          : Number.MAX_SAFE_INTEGER;

        // Check if any active year overlaps with epic date range
        return activeYears.some(
          (year) => year >= epicStartYear && year <= epicEndYear
        );
      })
      .filter((epic) => {
        if (!searchQuery.trim()) return true;
        const query = searchQuery.toLowerCase().trim();
        const ownerName = epic.owner
          ? `${epic.owner.first_name} ${epic.owner.last_name}`.toLowerCase()
          : "";
        const projectName = epic.project?.name?.toLowerCase() || "";
        const costCenterName = epic.cost_center?.name?.toLowerCase() || "";
        const pspString = epic.psp_elements?.join(" ").toLowerCase() || "";

        return (
          epic.name.toLowerCase().includes(query) ||
          epic.description?.toLowerCase().includes(query) ||
          epic.jira_id?.toLowerCase().includes(query) ||
          ownerName.includes(query) ||
          projectName.includes(query) ||
          costCenterName.includes(query) ||
          pspString.includes(query) ||
          getTypeText(epic.type).toLowerCase().includes(query) ||
          getReleaseStatusText(epic.release_status)
            .toLowerCase()
            .includes(query)
        );
      });

    // Apply sorting
    if (sortField && sortDirection) {
      filtered = [...filtered].sort((a, b) => {
        let aValue: string | number;
        let bValue: string | number;

        switch (sortField) {
          case "name":
            aValue = a.name?.toLowerCase() || "";
            bValue = b.name?.toLowerCase() || "";
            break;
          case "type":
            aValue = a.type || "";
            bValue = b.type || "";
            break;
          case "project":
            aValue = a.project?.name?.toLowerCase() || "";
            bValue = b.project?.name?.toLowerCase() || "";
            break;
          case "costCenter":
            aValue = a.cost_center?.name?.toLowerCase() || "";
            bValue = b.cost_center?.name?.toLowerCase() || "";
            break;
          case "status":
            aValue = a.release_status || "";
            bValue = b.release_status || "";
            break;
          case "start":
            aValue = a.start_date || "";
            bValue = b.start_date || "";
            break;
          case "end":
            aValue = a.end_date || "";
            bValue = b.end_date || "";
            break;
          case "budget":
            aValue = a.budget || 0;
            bValue = b.budget || 0;
            break;
          case "points":
            aValue = a.story_points || 0;
            bValue = b.story_points || 0;
            break;
          case "psp":
            aValue = a.psp_elements?.join(",") || "";
            bValue = b.psp_elements?.join(",") || "";
            break;
          case "owner":
            aValue = a.owner
              ? `${a.owner.last_name} ${a.owner.first_name}`.toLowerCase()
              : "";
            bValue = b.owner
              ? `${b.owner.last_name} ${b.owner.first_name}`.toLowerCase()
              : "";
            break;
          default:
            return 0;
        }

        if (aValue < bValue) return sortDirection === "asc" ? -1 : 1;
        if (aValue > bValue) return sortDirection === "asc" ? 1 : -1;
        return 0;
      });
    }

    return filtered;
  }, [
    epics,
    showInactive,
    showAll,
    projectFilter,
    selectedProjectId,
    lbcFilter,
    typeFilter,
    statusFilter,
    searchQuery,
    sortField,
    sortDirection,
    activeYears,
  ]);

  // Reset visible count when filters change
  useEffect(() => {
    setVisibleCount(ITEMS_PER_BATCH);
  }, [epics, showInactive, showAll, projectFilter, selectedProjectId, lbcFilter, typeFilter, statusFilter, searchQuery, sortField, sortDirection, activeYears]);

  // Visible epics (for infinite scroll)
  const visibleEpics = useMemo(() => {
    return filteredEpics.slice(0, visibleCount);
  }, [filteredEpics, visibleCount]);

  // Infinite scroll observer
  useEffect(() => {
    if (!sentinelRef.current) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && visibleCount < filteredEpics.length) {
          setVisibleCount((prev) => Math.min(prev + ITEMS_PER_BATCH, filteredEpics.length));
        }
      },
      { threshold: 0.1 }
    );

    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [visibleCount, filteredEpics.length]);

  // Get cost centers filtered by project filter for the dropdown
  const getFilteredCostCentersForDropdown = () => {
    if (!projectFilter || projectFilter === "__all__") {
      return costCenters.filter((cc) => cc.is_active);
    }
    return costCenters.filter(
      (cc) => cc.project_id === projectFilter && cc.is_active
    );
  };

  // Status des aktuell bearbeiteten Epics: ist das Feld „Projekt *" editierbar?
  // Nur relevant beim Bearbeiten eines bestehenden Epics – für neue Epics gibt
  // es naturgemäss weder Sachmittel noch Ist-Daten.
  const editingEpicProjectStatus = useMemo<EpicProjectEditStatus | null>(() => {
    if (!editingEpic?.id) return null;
    return projectEditStatus[editingEpic.id] ?? null;
  }, [editingEpic?.id, projectEditStatus]);

  const isProjectFieldLocked = Boolean(
    editingEpic?.id && editingEpicProjectStatus && !editingEpicProjectStatus.project_editable
  );
  const projectLockMessages = editingEpicProjectStatus?.messages ?? [];

  return (
    <>
      {/* Budget Change Reason Dialog */}
      <BudgetChangeReasonDialog
        open={showReasonDialog}
        onOpenChange={setShowReasonDialog}
        onConfirm={handleReasonConfirm}
        onCancel={handleReasonCancel}
        isSubmitting={isSubmitting}
      />

      {/* Delete Confirmation Dialog */}
      {deleteDialog}

      {/* PSP-Element wird benötigt – centered modal */}
      <AlertDialog
        open={showPspRequiredDialog}
        onOpenChange={setShowPspRequiredDialog}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              PSP-Element wird benötigt
            </AlertDialogTitle>
            <AlertDialogDescription>
              Für mit diesem Epic verknüpfte Einträge in der Sachmittelplanung
              sind bereits Abgrenzungs- oder Rechnungswerte erfasst. Es muss
              mindestens ein PSP-Element bestehen bleiben. Bitte entferne zuerst
              die bestehenden Werte oder behalte mindestens ein PSP-Element.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction>Verstanden</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Budget Planning Card */}
      <BudgetPlanningEpicsCard
        programId={programId}
        selectedProjectId={selectedProjectId}
        lbcFilter={lbcFilter}
        typeFilter={typeFilter}
        statusFilter={statusFilter}
        showInactive={showInactive}
        refreshKey={refreshKey}
        activeYears={activeYears}
      />

      {/* Epic Management Card */}
      <Card className="glass-effect">
        <CardHeader>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Layers className="w-5 h-5" />
                Epic-Verwaltung
              </CardTitle>
            </div>
            <div className="flex items-end gap-4 flex-wrap">
              {/* Cost Center Filter */}
              <div className="flex flex-col gap-1">
                <Label className="text-sm font-medium">Kostenträger</Label>
                <Select value={lbcFilter} onValueChange={setLbcFilter}>
                  <SelectTrigger className="w-48">
                    <SelectValue placeholder="-" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">Alle Kostenträger</SelectItem>
                    {costCenters
                      .filter((cc) => cc.is_active)
                      .map((cc) => (
                        <SelectItem key={cc.id} value={cc.id!}>
                          {cc.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Type Filter */}
              <div className="flex flex-col gap-1">
                <Label className="text-sm font-medium">Typ</Label>
                <Select value={typeFilter} onValueChange={setTypeFilter}>
                  <SelectTrigger className="w-40">
                    <SelectValue placeholder="Personal (Team)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Alle Typen</SelectItem>
                    <SelectItem value="personal_team">
                      Personal (Team)
                    </SelectItem>
                    <SelectItem value="personal_management">
                      Personal (Führung)
                    </SelectItem>
                    <SelectItem value="material">Sachmittel</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Status Filter */}
              <div className="flex flex-col gap-1">
                <Label className="text-sm font-medium">Status</Label>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="w-36">
                    <SelectValue placeholder="Implementing" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Alle</SelectItem>
                    <SelectItem value="backlog">Backlog</SelectItem>
                    <SelectItem value="implementing">Implementing</SelectItem>
                    <SelectItem value="done">Done</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col justify-center gap-2 pb-1">
                <div className="flex items-center space-x-2">
                  <Switch
                    id="show-inactive-epics"
                    checked={showInactive}
                    onCheckedChange={setShowInactive}
                    className="scale-90"
                  />
                  <Label htmlFor="show-inactive-epics" className="text-sm whitespace-nowrap">
                    Inaktive anzeigen
                  </Label>
                </div>
                <div className="flex items-center space-x-2">
                  <Switch
                    id="show-all-epics"
                    checked={showAll}
                    onCheckedChange={setShowAll}
                    className="scale-90"
                  />
                  <Label htmlFor="show-all-epics" className="text-sm whitespace-nowrap">
                    Alle Epics einblenden
                  </Label>
                </div>
              </div>
              <Button
                onClick={() => {
                  setEditingEpic(null);
                  setShowForm(true);
                }}
                className="mb-0"
                disabled={showForm || !canWriteEpic}
              >
                Epic anlegen
              </Button>
            </div>
          </div>

          {/* Search Field */}
          <div className="mt-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                placeholder="Suchen"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {showForm && (
            <div className="mb-8">
              <form
                onSubmit={handleSubmit}
                className="space-y-6 p-6 border rounded-lg bg-slate-50"
              >
                {/* Title inside the form */}
                <h3 className="text-lg font-semibold -mt-2 mb-2">
                  {editingEpic ? "Epic bearbeiten" : "Neues Epic erstellen"}
                </h3>
                
                {/* Row 1: Name, Type */}
                <div className="grid md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <div className="flex h-5 items-center gap-2">
                      <Label htmlFor="name">Name *</Label>
                    </div>
                    <Input
                      id="name"
                      value={formData.name}
                      onChange={(e) => handleFormChange("name", e.target.value)}
                      placeholder="Epic Name eingeben"
                      required
                      disabled={isSubmitting}
                    />
                  </div>
                  <div className="space-y-2">
                    <div className="flex h-5 items-center gap-2">
                      <Label htmlFor="type">Typ *</Label>
                    </div>
                    <Select
                      value={formData.type ?? "personal_team"}
                      onValueChange={(value) =>
                        handleFormChange("type", value as EpicType)
                      }
                      disabled={isSubmitting}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Typ auswählen" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="personal_team">
                          Personal (Team)
                        </SelectItem>
                        <SelectItem value="personal_management">
                          Personal (Führung)
                        </SelectItem>
                        <SelectItem value="material">Sachmittel</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Row 2: Project, Cost Center */}
                <div className="grid md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <div className="flex h-5 items-center gap-2">
                      <Label htmlFor="project_id">Projekt *</Label>
                      {isProjectFieldLocked && (
                        <TooltipProvider delayDuration={150}>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <AlertTriangle
                                className="h-4 w-4 text-amber-500"
                                aria-label="Projekt nicht editierbar"
                              />
                            </TooltipTrigger>
                            <TooltipContent className="max-w-xs whitespace-pre-line">
                              {projectLockMessages.join("\n\n")}
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      )}
                    </div>
                    {isProjectFieldLocked ? (
                      <TooltipProvider delayDuration={150}>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            {/* Wrapper-Span, damit der Tooltip auch über dem
                                deaktivierten Select-Trigger erscheint. */}
                            <span className="block w-full cursor-not-allowed">
                              <Select value={formData.project_id ?? ""} disabled>
                                <SelectTrigger className="pointer-events-none">
                                  <SelectValue placeholder="Projekt auswählen" />
                                </SelectTrigger>
                                <SelectContent>
                                  {projects
                                    .filter((p) => p.is_active)
                                    .map((project) => (
                                      <SelectItem
                                        key={project.id}
                                        value={project.id!}
                                      >
                                        {project.name} ({project.internal_id})
                                      </SelectItem>
                                    ))}
                                </SelectContent>
                              </Select>
                            </span>
                          </TooltipTrigger>
                          <TooltipContent className="max-w-xs whitespace-pre-line">
                            {projectLockMessages.join("\n\n")}
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    ) : (
                      <Select
                        value={formData.project_id ?? ""}
                        onValueChange={(value) =>
                          handleFormChange(
                            "project_id",
                            value === "" ? undefined : value
                          )
                        }
                        disabled={isSubmitting}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Projekt auswählen" />
                        </SelectTrigger>
                        <SelectContent>
                          {projects
                            .filter((p) => p.is_active)
                            .map((project) => (
                              <SelectItem key={project.id} value={project.id!}>
                                {project.name} ({project.internal_id})
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                  <div className="space-y-2">
                    <div className="flex h-5 items-center gap-2">
                      <Label htmlFor="cost_center_id">Kostenträger *</Label>
                    </div>
                    <Select
                      value={formData.cost_center_id ?? ""}
                      onValueChange={(value) =>
                        handleFormChange("cost_center_id", value)
                      }
                      disabled={isSubmitting || !formData.project_id}
                    >
                      <SelectTrigger>
                        <SelectValue
                          placeholder={
                            formData.project_id
                              ? "Kostenträger auswählen"
                              : "Bitte zuerst Projekt auswählen"
                          }
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {getFilteredCostCenters().map((cc) => (
                          <SelectItem key={cc.id} value={cc.id!}>
                            {cc.name} {!cc.is_active && "(Inaktiv)"}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Row 3: Budget, Points */}
                <div className="grid md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <div className="flex h-5 items-center gap-2">
                      <Label htmlFor="budget">Budget (CHF)</Label>
                      {editingEpic?.id && (
                        <BudgetHistoryInfoIcon
                          entityType="epic"
                          entityId={editingEpic.id}
                          entityName={editingEpic.name}
                        />
                      )}
                    </div>
                    <Input
                      id="budget"
                      type="text"
                      inputMode="numeric"
                      value={
                        formData.budget !== undefined &&
                        formData.budget !== null &&
                        !Number.isNaN(formData.budget)
                          ? Math.trunc(formData.budget)
                              .toString()
                              .replace(/\B(?=(\d{3})+(?!\d))/g, "'")
                          : "0"
                      }
                      onChange={(e) => {
                        const digitsOnly = e.target.value.replace(/[^\d]/g, "");
                        handleFormChange(
                          "budget",
                          digitsOnly ? parseInt(digitsOnly, 10) : 0
                        );
                      }}
                      disabled={isSubmitting}
                    />
                  </div>
                  <div className="space-y-2">
                    <div className="flex h-5 items-center gap-2">
                      <Label htmlFor="story_points">Points</Label>
                    </div>
                    <Input
                      id="story_points"
                      type="number"
                      value={formData.story_points ?? 0}
                      onChange={(e) =>
                        handleFormChange(
                          "story_points",
                          e.target.value ? parseInt(e.target.value) : 0
                        )
                      }
                      disabled={isSubmitting}
                    />
                  </div>
                </div>

                {/* Row 4: Status, Startdatum, Enddatum */}
                <div className="grid md:grid-cols-4 gap-6">
                  <div className="md:col-span-2 space-y-2">
                    <div className="flex h-5 items-center gap-2">
                      <Label htmlFor="release_status">Status</Label>
                    </div>
                    <Select
                      value={formData.release_status ?? "backlog"}
                      onValueChange={(value) =>
                        handleFormChange(
                          "release_status",
                          value as ReleaseStatus
                        )
                      }
                      disabled={isSubmitting}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Status auswählen" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="backlog">Backlog</SelectItem>
                        <SelectItem value="implementing">
                          Implementing
                        </SelectItem>
                        <SelectItem value="done">Done</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <div className="flex h-5 items-center gap-2">
                      <Label htmlFor="start_date">Startdatum</Label>
                      {editingEpic?.id && (
                        <BudgetHistoryInfoIcon
                          entityType="epic"
                          entityId={editingEpic.id}
                          entityName={editingEpic.name}
                        />
                      )}
                    </div>
                    <Input
                      id="start_date"
                      type="date"
                      value={formData.start_date || ""}
                      onChange={(e) =>
                        handleFormChange("start_date", e.target.value)
                      }
                      disabled={isSubmitting}
                    />
                  </div>
                  <div className="space-y-2">
                    <div className="flex h-5 items-center gap-2">
                      <Label htmlFor="end_date">Enddatum</Label>
                      {editingEpic?.id && (
                        <BudgetHistoryInfoIcon
                          entityType="epic"
                          entityId={editingEpic.id}
                          entityName={editingEpic.name}
                        />
                      )}
                    </div>
                    <Input
                      id="end_date"
                      type="date"
                      value={formData.end_date || ""}
                      onChange={(e) =>
                        handleFormChange("end_date", e.target.value)
                      }
                      disabled={isSubmitting}
                    />
                  </div>
                </div>

                {/* Row 4b: Owner (gleiche Breite wie Status / Projekt) */}
                <div className="grid md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <div className="flex h-5 items-center gap-2">
                      <Label htmlFor="owner_id">Owner</Label>
                    </div>
                    <MitarbeiterCombobox
                      mitarbeiter={mitarbeiter}
                      value={formData.owner_id || null}
                      onChange={(value) => handleFormChange("owner_id", value)}
                      disabled={isSubmitting}
                      buttonClassName="h-9 w-full"
                    />
                  </div>
                </div>

                {/* Row 5: Jira-ID, Jira-Link */}
                <div className="grid md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <div className="flex h-5 items-center gap-2">
                      <Label htmlFor="jira_id">Jira-ID</Label>
                    </div>
                    <Input
                      id="jira_id"
                      value={formData.jira_id || ""}
                      onChange={(e) =>
                        handleFormChange("jira_id", e.target.value)
                      }
                      disabled={isSubmitting}
                    />
                  </div>
                  <div className="space-y-2">
                    <div className="flex h-5 items-center gap-2">
                      <Label htmlFor="jira_link">Jira-Link</Label>
                    </div>
                    <Input
                      id="jira_link"
                      type="url"
                      value={formData.jira_link || ""}
                      onChange={(e) =>
                        handleFormChange("jira_link", e.target.value)
                      }
                      disabled={isSubmitting}
                    />
                  </div>
                </div>

                {/* Row 6: PSP, Cost Accounting Circle */}
                <div className="grid md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <div className="flex h-5 items-center gap-2">
                      <Label htmlFor="psp_elements">PSP-Element</Label>
                    </div>
                    <TagInput
                      value={formData.psp_elements || []}
                      onChange={(tags) =>
                        handleFormChange("psp_elements", tags)
                      }
                      placeholder="z.B. KR01-00616.005.005 (Enter zum Hinzufügen)"
                      disabled={isSubmitting}
                    />
                    <p className="text-xs text-muted-foreground">
                      Geben Sie ein PSP-Element ein und drücken Sie Enter.
                    </p>
                    {pspConflicts.length > 0 && (
                      <div
                        role="alert"
                        className="mt-2 rounded-md border border-red-300 bg-red-50 p-3 text-red-900 dark:border-red-700 dark:bg-red-950/40 dark:text-red-200"
                      >
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                          <div className="space-y-1 text-xs">
                            <p className="font-semibold">
                              {pspConflicts.length === 1
                                ? "PSP-Element bereits vergeben – Speichern blockiert"
                                : `${pspConflicts.length} PSP-Elemente bereits vergeben – Speichern blockiert`}
                            </p>
                            <ul className="list-disc pl-4 space-y-0.5">
                              {pspConflicts.map((c, idx) => (
                                <li key={`${c.psp}-${c.epicId ?? idx}`}>
                                  <span className="font-mono font-medium">
                                    {c.psp}
                                  </span>{" "}
                                  wird bereits in Epic{" "}
                                  <span className="font-medium">
                                    „{c.epicName}“
                                  </span>{" "}
                                  (Programm:{" "}
                                  <span className="font-medium">
                                    {c.programName}
                                  </span>
                                  , Projekt:{" "}
                                  <span className="font-medium">
                                    {c.projectName}
                                  </span>
                                  ){" "}
                                  {!c.sameProgram && (
                                    <span className="ml-1 inline-block rounded bg-red-200/70 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide dark:bg-red-800/60">
                                      anderes Programm
                                    </span>
                                  )}{" "}
                                  verwendet.
                                </li>
                              ))}
                            </ul>
                            <p className="text-[11px] opacity-80">
                              Entfernen Sie die doppelten PSP-Elemente, um das
                              Epic speichern zu können.
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="space-y-2">
                    <div className="flex h-5 items-center gap-2">
                      <Label htmlFor="cost_accounting_circle">
                        Kostenrechnungskreis
                      </Label>
                    </div>
                    <Input
                      id="cost_accounting_circle"
                      value={formData.cost_accounting_circle || ""}
                      onChange={(e) =>
                        handleFormChange(
                          "cost_accounting_circle",
                          e.target.value
                        )
                      }
                      disabled={isSubmitting}
                    />
                  </div>
                </div>

                {/* Row 7: Description */}
                <div className="space-y-2">
                  <div className="flex h-5 items-center gap-2">
                    <Label htmlFor="description">Beschreibung</Label>
                  </div>
                  <Textarea
                    id="description"
                    value={formData.description || ""}
                    onChange={(e) =>
                      handleFormChange("description", e.target.value)
                    }
                    rows={3}
                    disabled={isSubmitting}
                  />
                </div>

                <div className="flex justify-end gap-3 pt-4 border-t">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleCancel}
                    disabled={isSubmitting}
                  >
                    <X className="w-4 h-4 mr-2" />
                    Abbrechen
                  </Button>
                  <Button
                    type="submit"
                    className="bg-gradient-to-r from-blue-600 to-blue-700"
                    disabled={isSubmitting || pspConflicts.length > 0}
                    title={
                      pspConflicts.length > 0
                        ? "Speichern nicht möglich: PSP-Element wird bereits in einem anderen Epic verwendet."
                        : undefined
                    }
                  >
                    <Save className="w-4 h-4 mr-2" />
                    {isSubmitting
                      ? "Wird gespeichert..."
                      : editingEpic
                      ? "Epic aktualisieren"
                      : "Epic erstellen"}
                  </Button>
                </div>
              </form>
            </div>
          )}

          {/* Epics Table with Sticky Header and Infinite Scroll */}
          <div className="border rounded-lg overflow-hidden">
            <div 
              ref={scrollContainerRef}
              className="overflow-auto"
              style={{ maxHeight: "calc(100vh - 400px)" }}
            >
              <table className="w-full caption-bottom text-sm border-separate border-spacing-0">
                <thead className="[&_tr]:border-b sticky top-0 z-30 bg-white shadow-[0_2px_6px_-1px_rgba(0,0,0,0.12)]">
                  <tr className="border-b">
                    <th 
                      className="h-10 px-2 text-left align-middle font-medium text-muted-foreground w-[120px] min-w-[120px] max-w-[120px] sticky left-0 z-40 border-r border-b"
                      style={{ backgroundColor: '#f8fafc' }}
                    >
                      Aktionen
                    </th>
                    <th 
                      className="h-10 px-2 text-left align-middle font-medium text-muted-foreground w-[250px] min-w-[250px] max-w-[250px] sticky left-[120px] z-40 border-r border-b"
                      style={{ backgroundColor: '#f8fafc' }}
                    >
                      <button
                        className="flex items-center hover:text-blue-600 transition-colors"
                        onClick={() => handleSort("name")}
                      >
                        Name {getSortIcon("name")}
                      </button>
                    </th>
                    <th 
                      className="h-10 px-2 text-left align-middle font-medium text-muted-foreground w-[120px] min-w-[120px] max-w-[120px] sticky left-[370px] z-40 border-r border-b shadow-[4px_0_8px_-4px_rgba(0,0,0,0.15)]"
                      style={{ backgroundColor: '#f8fafc' }}
                    >
                      <button
                        className="flex items-center hover:text-blue-600 transition-colors"
                        onClick={() => handleSort("type")}
                      >
                        Typ {getSortIcon("type")}
                      </button>
                    </th>
                    <th className="h-10 px-2 text-left align-middle font-medium text-muted-foreground bg-slate-50 border-b min-w-[180px]">
                      <button
                        className="flex items-center hover:text-blue-600 transition-colors"
                        onClick={() => handleSort("project")}
                      >
                        Projekt {getSortIcon("project")}
                      </button>
                    </th>
                    <th className="h-10 px-2 text-left align-middle font-medium text-muted-foreground bg-slate-50 border-b">
                      <button
                        className="flex items-center hover:text-blue-600 transition-colors"
                        onClick={() => handleSort("costCenter")}
                      >
                        Kostenträger {getSortIcon("costCenter")}
                      </button>
                    </th>
                    <th className="h-10 px-2 text-left align-middle font-medium text-muted-foreground bg-slate-50 border-b">
                      <button
                        className="flex items-center hover:text-blue-600 transition-colors"
                        onClick={() => handleSort("status")}
                      >
                        Status {getSortIcon("status")}
                      </button>
                    </th>
                    <th className="h-10 px-2 text-left align-middle font-medium text-muted-foreground bg-slate-50 border-b">
                      <button
                        className="flex items-center hover:text-blue-600 transition-colors"
                        onClick={() => handleSort("start")}
                      >
                        Start {getSortIcon("start")}
                      </button>
                    </th>
                    <th className="h-10 px-2 text-left align-middle font-medium text-muted-foreground bg-slate-50 border-b">
                      <button
                        className="flex items-center hover:text-blue-600 transition-colors"
                        onClick={() => handleSort("end")}
                      >
                        Ende {getSortIcon("end")}
                      </button>
                    </th>
                    <th className="h-10 px-2 text-left align-middle font-medium text-muted-foreground bg-slate-50 border-b">
                      <button
                        className="flex items-center hover:text-blue-600 transition-colors"
                        onClick={() => handleSort("budget")}
                      >
                        Budget {getSortIcon("budget")}
                      </button>
                    </th>
                    <th className="h-10 px-2 text-left align-middle font-medium text-muted-foreground bg-slate-50 border-b">
                      <button
                        className="flex items-center hover:text-blue-600 transition-colors"
                        onClick={() => handleSort("points")}
                      >
                        Points {getSortIcon("points")}
                      </button>
                    </th>
                    <th className="h-10 px-2 text-left align-middle font-medium text-muted-foreground bg-slate-50 border-b">
                      <button
                        className="flex items-center hover:text-blue-600 transition-colors"
                        onClick={() => handleSort("psp")}
                      >
                        PSP {getSortIcon("psp")}
                      </button>
                    </th>
                    <th className="h-10 px-2 text-left align-middle font-medium text-muted-foreground bg-slate-50 border-b min-w-[180px]">
                      <button
                        className="flex items-center hover:text-blue-600 transition-colors"
                        onClick={() => handleSort("owner")}
                      >
                        Owner {getSortIcon("owner")}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    Array(3)
                      .fill(0)
                      .map((_, i) => (
                        <tr key={i} className="border-b">
                          <td className="p-2 align-middle w-[120px] min-w-[120px] max-w-[120px] sticky left-0 z-10 border-r" style={{ backgroundColor: '#ffffff' }}>
                            <Skeleton className="h-8 w-16" />
                          </td>
                          <td className="p-2 align-middle w-[250px] min-w-[250px] max-w-[250px] sticky left-[120px] z-10 border-r" style={{ backgroundColor: '#ffffff' }}>
                            <Skeleton className="h-4 w-48" />
                          </td>
                          <td className="p-2 align-middle w-[120px] min-w-[120px] max-w-[120px] sticky left-[370px] z-10 border-r shadow-[4px_0_8px_-4px_rgba(0,0,0,0.15)]" style={{ backgroundColor: '#ffffff' }}>
                            <Skeleton className="h-6 w-24 rounded-full" />
                          </td>
                          <td className="p-2 align-middle">
                            <Skeleton className="h-4 w-32" />
                          </td>
                          <td className="p-2 align-middle">
                            <Skeleton className="h-4 w-32" />
                          </td>
                          <td className="p-2 align-middle">
                            <Skeleton className="h-6 w-24" />
                          </td>
                          <td className="p-2 align-middle">
                            <Skeleton className="h-4 w-20" />
                          </td>
                          <td className="p-2 align-middle">
                            <Skeleton className="h-4 w-20" />
                          </td>
                          <td className="p-2 align-middle">
                            <Skeleton className="h-4 w-24" />
                          </td>
                          <td className="p-2 align-middle">
                            <Skeleton className="h-4 w-16" />
                          </td>
                          <td className="p-2 align-middle">
                            <Skeleton className="h-4 w-32" />
                          </td>
                          <td className="p-2 align-middle">
                            <Skeleton className="h-4 w-28" />
                          </td>
                        </tr>
                      ))
                  ) : filteredEpics.length > 0 ? (
                    visibleEpics.map((epic) => (
                      <tr
                        key={epic.id}
                        className={`border-b transition-colors hover:bg-muted/50 ${!epic.is_active ? "opacity-60" : ""}`}
                      >
                        {/* Actions */}
                        <td
                          className="p-2 align-middle w-[120px] min-w-[120px] max-w-[120px] sticky left-0 z-10 border-r"
                          style={{ backgroundColor: !epic.is_active ? '#f9fafb' : '#ffffff' }}
                        >
                          <div className="flex items-center gap-1">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8"
                                  disabled={!canWriteEpic}
                                >
                                  <MoreVertical className="w-4 h-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="start">
                                <DropdownMenuItem
                                  onClick={() => handleDuplicate(epic)}
                                  disabled={!canWriteEpic}
                                >
                                  <Copy className="w-4 h-4 mr-2 text-blue-600" />
                                  <span className="text-blue-600">
                                    Kopieren
                                  </span>
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => handleToggleActive(epic)}
                                  disabled={!canWriteEpic}
                                >
                                  {epic.is_active ? (
                                    <>
                                      <PowerOff className="w-4 h-4 mr-2 text-red-500" />
                                      <span className="text-red-600">
                                        Deaktivieren
                                      </span>
                                    </>
                                  ) : (
                                    <>
                                      <Power className="w-4 h-4 mr-2 text-green-500" />
                                      <span className="text-green-600">
                                        Aktivieren
                                      </span>
                                    </>
                                  )}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => handleDelete(epic)}
                                  disabled={epic.is_active || !canWriteEpic}
                                >
                                  <Trash2 className="w-4 h-4 mr-2 text-red-600" />
                                  <span
                                    className={
                                      epic.is_active
                                        ? "text-gray-400"
                                        : "text-red-600"
                                    }
                                  >
                                    Löschen
                                  </span>
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              onClick={() => handleEdit(epic)}
                              disabled={!canWriteEpic}
                              title="Bearbeiten"
                            >
                              <Edit className="w-4 h-4 text-gray-500" />
                            </Button>
                          </div>
                        </td>

                        {/* Name with Jira Link */}
                        <td
                          className="p-2 align-middle w-[250px] min-w-[250px] max-w-[250px] sticky left-[120px] z-10 border-r"
                          style={{ backgroundColor: !epic.is_active ? '#f9fafb' : '#ffffff' }}
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{epic.name}</span>
                            {epic.jira_link && (
                              <a
                                href={epic.jira_link}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-blue-600 hover:text-blue-800"
                                title="Jira öffnen"
                              >
                                <ExternalLink className="w-4 h-4" />
                              </a>
                            )}
                          </div>
                          {epic.jira_id && (
                            <div className="text-sm text-gray-500">
                              {epic.jira_link ? (
                                <a
                                  href={epic.jira_link}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-blue-600 hover:text-blue-800 hover:underline"
                                >
                                  {epic.jira_id}
                                </a>
                              ) : (
                                epic.jira_id
                              )}
                            </div>
                          )}
                        </td>

                        {/* Type */}
                        <td
                          className="p-2 align-middle w-[120px] min-w-[120px] max-w-[120px] sticky left-[370px] z-10 border-r shadow-[4px_0_8px_-4px_rgba(0,0,0,0.15)]"
                          style={{ backgroundColor: !epic.is_active ? '#f9fafb' : '#ffffff' }}
                        >
                          <Badge
                            className={`${getTypeColor(epic.type)} border`}
                          >
                            {getTypeText(epic.type)}
                          </Badge>
                        </td>

                        {/* Project */}
                        <td className="p-2 align-middle min-w-[180px]">
                          {epic.project ? (
                            <div>
                              <div className="font-medium text-sm">
                                {epic.project.name}
                              </div>
                              <div className="text-xs text-gray-500">
                                {epic.project.internal_id}
                              </div>
                            </div>
                          ) : (
                            <span className="text-gray-400 text-sm">-</span>
                          )}
                        </td>

                        {/* Cost Center */}
                        <td className="p-2 align-middle text-sm">
                          {epic.cost_center?.name || "-"}
                        </td>

                        {/* Status */}
                        <td className="p-2 align-middle">
                          <Badge
                            className={`${getReleaseStatusColor(
                              epic.release_status
                            )} border`}
                          >
                            {getReleaseStatusText(epic.release_status)}
                          </Badge>
                        </td>

                        {/* Start */}
                        <td className="p-2 align-middle text-sm">
                          {formatDateDisplay(epic.start_date)}
                        </td>

                        {/* End */}
                        <td className="p-2 align-middle text-sm">
                          {formatDateDisplay(epic.end_date)}
                        </td>

                        {/* Budget */}
                        <td
                          className={`p-2 align-middle font-medium whitespace-nowrap ${
                            isBudgetExceeded(epic) ? "text-red-600" : ""
                          }`}
                        >
                          {formatCurrency(epic.budget)}
                        </td>

                        {/* Points */}
                        <td className="p-2 align-middle font-medium">
                          {epic.story_points || "-"}
                        </td>

                        {/* PSP */}
                        <td className="p-2 align-middle">
                          {epic.psp_elements && epic.psp_elements.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {epic.psp_elements.map((psp, idx) => (
                                <Badge
                                  key={idx}
                                  variant="outline"
                                  className="text-xs"
                                >
                                  {psp}
                                </Badge>
                              ))}
                            </div>
                          ) : (
                            <span className="text-gray-400 text-sm">-</span>
                          )}
                        </td>

                        {/* Owner */}
                        <td className="p-2 align-middle min-w-[180px]">
                          {epic.owner ? (
                            <span className="text-sm">
                              {epic.owner.first_name} {epic.owner.last_name}
                            </span>
                          ) : (
                            <span className="text-gray-400 text-sm">-</span>
                          )}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr className="border-b">
                      <td colSpan={12} className="p-2 align-middle text-center py-8">
                        {searchQuery ||
                        projectFilter ||
                        lbcFilter ||
                        typeFilter !== "all" ||
                        statusFilter !== "all"
                          ? "Keine Epics mit den aktuellen Filtern gefunden."
                          : "Noch keine Epics für dieses Programm angelegt."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              {/* Infinite scroll sentinel */}
              {visibleCount < filteredEpics.length && (
                <div ref={sentinelRef} className="h-10 flex items-center justify-center text-sm text-gray-500">
                  Weitere {filteredEpics.length - visibleCount} Einträge werden geladen...
                </div>
              )}
              {/* Summary row */}
              {filteredEpics.length > 0 && (
                <div className="text-xs text-muted-foreground text-center py-2 border-t">
                  {visibleCount >= filteredEpics.length 
                    ? `${filteredEpics.length} Epics angezeigt`
                    : `${visibleCount} von ${filteredEpics.length} Epics angezeigt`
                  }
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </>
  );
}
