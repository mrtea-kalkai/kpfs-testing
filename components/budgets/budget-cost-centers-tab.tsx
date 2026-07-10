"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { z } from "zod";
import {
  Plus,
  Edit,
  AlertTriangle,
  Power,
  PowerOff,
  ExternalLink,
  Save,
  X,
  BarChart,
  Search,
  MoreVertical,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Copy,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { fetchAPI, mutateAPI } from "@/lib/api";
import {
  CostCenterDTO,
  EpicDTO,
  MitarbeiterDTO,
  CostCenterDTOArraySchema,
  EpicDTOArraySchema,
  CostCenterDTOSchema,
  CostCenterType,
  ApprovalStatus,
  MitarbeiterDTOArraySchema,
  BudgetChangeHistoryDTO,
} from "@/lib/types";
import { formatCurrency } from "@/lib/utils";
import BudgetPlanningCostCentersCard from "./budget-planning-cost-centers-card";
import { MitarbeiterCombobox } from "@/components/ui/mitarbeiter-combobox";
import BudgetChangeReasonDialog from "./budget-change-reason-dialog";
import { useConfirmDelete } from "@/components/ui/confirm-delete-dialog";
import BudgetHistoryInfoIcon from "./budget-history-info-icon";
import { usePermissions } from "@/hooks/use-permissions";

interface CostCentersTabProps {
  programId: string;
  selectedProjectId?: string | null;
  activeYears?: number[];
}

// Editier-Status für das Feld „Projekt *" eines Kostenträgers. Wird beim Laden
// der Kostenträger-Verwaltung über /api/cost-centers/project-edit-status
// ermittelt (pro Kostenträger über alle seine Epics).
const CostCenterProjectEditStatusSchema = z.object({
  cost_center_id: z.string(),
  has_sachmittel: z.boolean(),
  has_istdaten: z.boolean(),
  project_editable: z.boolean(),
  tooltip: z.string(),
  messages: z.array(z.string()),
});
const CostCenterProjectEditStatusArraySchema = z.array(
  CostCenterProjectEditStatusSchema
);
type CostCenterProjectEditStatus = z.infer<
  typeof CostCenterProjectEditStatusSchema
>;

export default function BudgetCostCentersTab({ programId, selectedProjectId, activeYears = [] }: CostCentersTabProps) {
  const { canWrite } = usePermissions();
  const canWriteCostCenter = canWrite("konfiguration.budget.kostentraeger");
  const [costCenters, setCostCenters] = useState<CostCenterDTO[]>([]);
  const [epics, setEpics] = useState<EpicDTO[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [mitarbeiter, setMitarbeiter] = useState<MitarbeiterDTO[]>([]);
  // Pro Kostenträger: ist das Feld „Projekt *" editierbar und – falls nicht –
  // welche Tooltip-Meldung(en) sind anzuzeigen? Wird beim Laden ermittelt.
  const [projectEditStatus, setProjectEditStatus] = useState<
    Record<string, CostCenterProjectEditStatus>
  >({});
  const [isLoading, setIsLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingCostCenter, setEditingCostCenter] = useState<CostCenterDTO | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>("all");
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Track data changes to refresh the budget planning card
  const [refreshKey, setRefreshKey] = useState(0);
  
  // Budget change reason dialog state
  const [showReasonDialog, setShowReasonDialog] = useState(false);
  const [pendingSubmitData, setPendingSubmitData] = useState<Partial<CostCenterDTO> | null>(null);
  
  // Delete dialog state
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteDialogMessage, setDeleteDialogMessage] = useState<string>("");
  const [deleteDialogTitle, setDeleteDialogTitle] = useState<string>("");
  const [deleteDialogIsError, setDeleteDialogIsError] = useState(false);
  const [costCenterToDelete, setCostCenterToDelete] = useState<CostCenterDTO | null>(null);

  // Zentriertes Info-/Hinweis-Modal (z.B. für die Ist-Daten-Prüfung bei der
  // Projektumstellung).
  const { confirm: confirmInfo, dialog: infoDialog } = useConfirmDelete();
  
  // Infinite scrolling state
  const [displayedItems, setDisplayedItems] = useState(50);
  const tableContainerRef = useRef<HTMLDivElement>(null);
  
  // Sorting state
  type SortField = "name" | "type" | "project" | "budget" | "epicCount" | "budgetDistributionCHF" | "budgetDistributionPercent" | "status" | "start" | "end" | "owner";
  type SortDirection = "asc" | "desc" | null;
  const [sortField, setSortField] = useState<SortField | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>(null);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      // Cycle through: asc -> desc -> null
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

  // Form state - Updated field order as requested
  const [formData, setFormData] = useState<Partial<CostCenterDTO>>({
    name: "",
    type: "LBC",
    project_id: null,
    budget: 0,
    approval_status: "offen",
    start_date: null,
    end_date: null,
    owner_id: null,
    url_link: "",
    dlv: "",
    description: "",
    currency: "CHF",
    program_id: programId,
    is_active: true,
  });

  // Load cost centers, epics, and mitarbeiter
  const loadData = useCallback(async () => {
    setIsLoading(true);
    
    try {
      // Load cost centers
      console.log('[Load Data] Fetching cost centers...');
      const ccResponse = await fetch(`/api/cost-centers?program_id=${programId}`);
      
      if (!ccResponse.ok) {
        const errorText = await ccResponse.text();
        console.error('[Load Data] Cost Centers error response:', errorText);
        throw new Error(`Cost Centers API error: ${ccResponse.status}`);
      }
      
      const ccJson = await ccResponse.json();
      console.log('[Load Data] Cost centers raw data:', ccJson.length);
      
      const costCentersData = CostCenterDTOArraySchema.parse(ccJson);
      console.log('[Load Data] Cost centers validated:', costCentersData.length);
      
      setCostCenters(costCentersData);

      // Load epics
      try {
        console.log('[Load Data] Fetching epics...');
        const epicsData = await fetchAPI<EpicDTO[]>(
          `/api/epics?program_id=${programId}`,
          EpicDTOArraySchema
        );
        console.log('[Load Data] Epics loaded:', epicsData.length);
        setEpics(epicsData);
      } catch (error: any) {
        console.error("Error loading epics:", error);
        toast.error("Fehler beim Laden der Epics", {
          description: error.message,
        });
        setEpics([]);
      }

      // Load projects
      try {
        console.log('[Load Data] Fetching projects...');
        const projectsResponse = await fetch(`/api/projects?program_id=${programId}`);
        if (projectsResponse.ok) {
          const projectsData = await projectsResponse.json();
          console.log('[Load Data] Projects loaded:', projectsData.length);
          setProjects(projectsData);
        } else {
          setProjects([]);
        }
      } catch (error: any) {
        console.error("Error loading projects:", error);
        setProjects([]);
      }

      // Load mitarbeiter
      try {
        console.log('[Load Data] Fetching mitarbeiter...');
        const mitarbeiterData = await fetchAPI<MitarbeiterDTO[]>(
          `/api/mitarbeiter`,
          MitarbeiterDTOArraySchema
        );
        console.log('[Load Data] Mitarbeiter loaded:', mitarbeiterData.length);
        setMitarbeiter(mitarbeiterData);
      } catch (error: any) {
        console.error("Error loading mitarbeiter:", error);
        setMitarbeiter([]);
      }

      // Load per-cost-center project-edit status (Sachmittel- / Ist-Daten-Prüfung)
      try {
        console.log('[Load Data] Fetching cost-center project-edit status...');
        const statusData = await fetchAPI<CostCenterProjectEditStatus[]>(
          `/api/cost-centers/project-edit-status?program_id=${programId}`,
          CostCenterProjectEditStatusArraySchema
        );
        const statusMap: Record<string, CostCenterProjectEditStatus> = {};
        for (const status of statusData) {
          statusMap[status.cost_center_id] = status;
        }
        setProjectEditStatus(statusMap);
      } catch (error: any) {
        console.error("Error loading cost-center project-edit status:", error);
        setProjectEditStatus({});
      }
    } catch (error: any) {
      console.error("Error loading cost centers:", error);
      toast.error("Fehler beim Laden der Kostenträger", {
        description: error.message,
      });
      setCostCenters([]);
      setEpics([]);
      setProjects([]);
    } finally {
      setIsLoading(false);
    }
  }, [programId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Reset form when editing or creating new
  useEffect(() => {
    if (editingCostCenter) {
      setFormData({
        ...editingCostCenter,
        project_id: editingCostCenter.project_id || null,
        owner_id: editingCostCenter.owner_id || null,
      });
    } else {
      setFormData({
        name: "",
        type: "LBC",
        project_id: null,
        budget: 0,
        approval_status: "offen",
        start_date: null,
        end_date: null,
        owner_id: null,
        url_link: "",
        dlv: "",
        description: "",
        currency: "CHF",
        program_id: programId,
        is_active: true,
      });
    }
  }, [editingCostCenter, programId]);

  const handleEdit = (costCenter: CostCenterDTO) => {
    const editFormData = {
      ...costCenter,
      project_id: costCenter.project_id || null,
      owner_id: costCenter.owner_id || null,
    };
    
    console.log('[handleEdit] Cost Center:', costCenter.name);
    console.log('[handleEdit] project_id:', costCenter.project_id);
    console.log('[handleEdit] owner_id:', costCenter.owner_id);
    
    setFormData(editFormData);
    setEditingCostCenter(costCenter);
    setShowForm(true);
  };

  const handleToggleActive = async (costCenter: CostCenterDTO) => {
    try {
      await mutateAPI(
        `/api/cost-centers/${costCenter.id}`,
        "PATCH",
        CostCenterDTOSchema,
        { is_active: !costCenter.is_active } as CostCenterDTO
      );

      toast.success(
        costCenter.is_active ? "Kostenträger deaktiviert" : "Kostenträger aktiviert",
        {
          description: `${costCenter.name} wurde ${costCenter.is_active ? "deaktiviert" : "aktiviert"}.`,
        }
      );

      await loadData();
      setRefreshKey((prev) => prev + 1);
    } catch (error: any) {
      console.error("Fehler beim Aktivieren/Deaktivieren:", error);
      toast.error("Fehler", {
        description:
          error.message || "Kostenträger konnte nicht aktualisiert werden",
      });
    }
  };

  const handleDuplicate = async (costCenter: CostCenterDTO) => {
    try {
      const duplicateData: Partial<CostCenterDTO> = {
        name: `${costCenter.name} (Kopie)`,
        description: costCenter.description,
        type: costCenter.type,
        dlv: costCenter.dlv,
        budget: costCenter.budget,
        currency: costCenter.currency,
        approval_status: "offen", // Reset to offen for the copy
        url_link: costCenter.url_link,
        start_date: costCenter.start_date,
        end_date: costCenter.end_date,
        owner_id: costCenter.owner_id,
        program_id: costCenter.program_id,
        project_id: costCenter.project_id,
        is_active: true,
      };

      await mutateAPI(
        "/api/cost-centers",
        "POST",
        CostCenterDTOSchema,
        duplicateData as CostCenterDTO
      );

      toast.success("Kostenträger dupliziert", {
        description: `${duplicateData.name} wurde erfolgreich erstellt.`,
      });

      await loadData();
      setRefreshKey((prev) => prev + 1);
    } catch (error: any) {
      console.error("Fehler beim Duplizieren:", error);
      toast.error("Fehler beim Duplizieren", {
        description: error.message || "Kostenträger konnte nicht dupliziert werden",
      });
    }
  };

  const handleDelete = async (costCenter: CostCenterDTO) => {
    // Check if there are linked epics
    const linkedEpics = epics.filter(
      (epic) => epic.cost_center_id === costCenter.id
    );

    if (linkedEpics.length > 0) {
      // Show error dialog (not deletable)
      setDeleteDialogTitle("Löschen nicht möglich");
      setDeleteDialogMessage(`Dieser Kostenträger hat ${linkedEpics.length} verknüpfte Epic(s). Bitte entfernen Sie zuerst die Verknüpfungen.`);
      setDeleteDialogIsError(true);
      setCostCenterToDelete(null);
      setDeleteDialogOpen(true);
      return;
    }

    // Show confirmation dialog (deletable)
    setDeleteDialogTitle("Kostenträger löschen");
    setDeleteDialogMessage(`Möchten Sie den Kostenträger "${costCenter.name}" wirklich löschen? Diese Aktion kann nicht rückgängig gemacht werden.`);
    setDeleteDialogIsError(false);
    setCostCenterToDelete(costCenter);
    setDeleteDialogOpen(true);
  };

  const confirmDelete = async () => {
    if (!costCenterToDelete) return;

    try {
      const response = await fetch(`/api/cost-centers/${costCenterToDelete.id}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `Fehler beim Löschen: ${response.status}`);
      }

      toast.success("Kostenträger gelöscht", {
        description: `${costCenterToDelete.name} wurde erfolgreich gelöscht.`,
      });

      await loadData();
      setRefreshKey((prev) => prev + 1);
    } catch (error: any) {
      console.error("Fehler beim Löschen:", error);
      toast.error("Fehler beim Löschen", {
        description: error.message || "Kostenträger konnte nicht gelöscht werden",
      });
    } finally {
      setDeleteDialogOpen(false);
      setCostCenterToDelete(null);
    }
  };

  // Check if budget-related fields have changed
  const hasBudgetFieldsChanged = useCallback((newData: Partial<CostCenterDTO>): boolean => {
    if (!editingCostCenter) return false;
    
    const budgetChanged = (newData.budget ?? 0) !== (editingCostCenter.budget ?? 0);
    const startDateChanged = (newData.start_date ?? null) !== (editingCostCenter.start_date ?? null);
    const endDateChanged = (newData.end_date ?? null) !== (editingCostCenter.end_date ?? null);
    
    return budgetChanged || startDateChanged || endDateChanged;
  }, [editingCostCenter]);

  // Save budget change history
  const saveBudgetChangeHistory = useCallback(async (
    costCenterId: string,
    costCenterName: string,
    submitData: Partial<CostCenterDTO>,
    reason: string
  ) => {
    const historyData: BudgetChangeHistoryDTO = {
      entity_type: 'cost_center',
      entity_id: costCenterId,
      entity_name: costCenterName,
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
  const hasBudgetFieldsWithValue = useCallback((data: Partial<CostCenterDTO>): boolean => {
    const hasBudget = (data.budget ?? 0) > 0;
    const hasStartDate = !!data.start_date;
    const hasEndDate = !!data.end_date;
    
    return hasBudget || hasStartDate || hasEndDate;
  }, []);

  // Perform the actual save
  const performSave = useCallback(async (submitData: Partial<CostCenterDTO>, reason?: string) => {
    setIsSubmitting(true);

    try {
      console.log('[performSave] Submit data:', submitData);

      if (editingCostCenter?.id) {
        // Update existing cost center
        const response = await fetch(`/api/cost-centers/${editingCostCenter.id}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(submitData),
        });
        
        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          // Projektumstellung blockiert, weil Ist-Daten vorhanden sind.
          if (response.status === 409 && errorData?.code === "ISTDATEN_PRESENT") {
            confirmInfo({
              title: "Umstellung nicht möglich",
              description:
                errorData.error ||
                "Es sind Ist-Kosten diesem Kostenträger zugewiesen, weshalb die Umstellung nicht vorgenommen werden kann.",
              confirmText: "Verstanden",
              variant: "warning",
              hideCancel: true,
              onConfirm: () => {
                // No-op: Dialog dient nur der Bestätigung der Meldung.
              },
            });
            return;
          }
          console.error('[performSave] Error response:', errorData);
          throw new Error(
            errorData?.error || `Failed to update cost center: ${response.status}`
          );
        }

        const updated = await response.json().catch(() => ({}));
        
        // Save change history if reason provided
        if (reason) {
          await saveBudgetChangeHistory(
            editingCostCenter.id,
            submitData.name || editingCostCenter.name,
            submitData,
            reason
          );
        }
        
        toast.success("Kostenträger aktualisiert", {
          description: `${submitData.name} wurde erfolgreich aktualisiert.`,
        });

        // Infomeldung bei erlaubter Projektumstellung (keine Ist-Daten).
        if (updated?.info) {
          confirmInfo({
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
        // Create new cost center
        const createdCostCenter = await mutateAPI(
          "/api/cost-centers",
          "POST",
          CostCenterDTOSchema,
          submitData as CostCenterDTO
        );
        
        // Save initial history entry if budget-related fields have values
        if (createdCostCenter?.id && hasBudgetFieldsWithValue(submitData)) {
          await saveBudgetChangeHistory(
            createdCostCenter.id,
            submitData.name || 'Neuer Kostenträger',
            submitData,
            'Initialer Wert'
          );
        }
        
        toast.success("Kostenträger erstellt", {
          description: `${submitData.name} wurde erfolgreich erstellt.`,
        });
      }

      setShowForm(false);
      setEditingCostCenter(null);
      setPendingSubmitData(null);
      setFormData({
        name: "",
        type: "LBC",
        project_id: null,
        budget: 0,
        approval_status: "offen",
        start_date: null,
        end_date: null,
        owner_id: null,
        url_link: "",
        dlv: "",
        description: "",
        currency: "CHF",
        program_id: programId,
        is_active: true,
      });
      
      await loadData();
      setRefreshKey((prev) => prev + 1);
    } catch (error: any) {
      console.error("Fehler beim Speichern:", error);
      toast.error("Fehler beim Speichern", {
        description: error.message || "Kostenträger konnte nicht gespeichert werden",
      });
    } finally {
      setIsSubmitting(false);
    }
  }, [editingCostCenter, programId, loadData, saveBudgetChangeHistory, hasBudgetFieldsWithValue, confirmInfo]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Prepare data
    const submitData: Partial<CostCenterDTO> = {
      name: formData.name,
      description: formData.description,
      type: formData.type,
      dlv: formData.dlv,
      budget: formData.budget,
      currency: formData.currency,
      approval_status: formData.approval_status,
      url_link: formData.url_link,
      start_date: formData.start_date || null,
      end_date: formData.end_date || null,
      owner_id: formData.owner_id === "none" ? null : formData.owner_id,
      program_id: formData.program_id,
      project_id: formData.project_id === "none" ? null : formData.project_id,
      is_active: formData.is_active,
    };

    console.log('[handleSubmit] Submit data:', submitData);

    // Check if this is an update and if budget-related fields changed
    if (editingCostCenter?.id && hasBudgetFieldsChanged(submitData)) {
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
    setEditingCostCenter(null);
  };

  const handleFormChange = (field: keyof CostCenterDTO, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  // Badge color helpers
  const getTypeColor = (type: CostCenterType) => {
    switch (type) {
      case "LBC":
        return "bg-blue-100 text-blue-800 border-blue-200";
      case "SLA":
        return "bg-green-100 text-green-800 border-green-200";
      case "Sonstiges":
        return "bg-gray-100 text-gray-800 border-gray-200";
      default:
        return "bg-gray-100 text-gray-800 border-gray-200";
    }
  };

  const getApprovalColor = (status: ApprovalStatus) => {
    switch (status) {
      case "freigegeben":
        return "bg-green-100 text-green-800 border-green-200";
      case "offen":
        return "bg-yellow-100 text-yellow-800 border-yellow-200";
      case "abgeschlossen":
        return "bg-gray-100 text-gray-600 border-gray-200";
      default:
        return "bg-gray-100 text-gray-800 border-gray-200";
    }
  };

  const getApprovalText = (status: ApprovalStatus) => {
    switch (status) {
      case "freigegeben":
        return "Freigegeben";
      case "offen":
        return "Offen";
      case "abgeschlossen":
        return "Abgeschlossen";
      default:
        return status;
    }
  };

  // Calculate # Epics count - now includes inactive epics
  const getEpicCount = (costCenter: CostCenterDTO) => {
    return epics.filter(
      (epic) => epic.cost_center_id === costCenter.id
    ).length;
  };

  // Calculate budget distribution (sum of epic budgets) - includes inactive epics
  const calculateBudgetDistribution = (costCenter: CostCenterDTO) => {
    const epicBudgetSum = epics
      .filter(
        (epic) => epic.cost_center_id === costCenter.id
      )
      .reduce((sum, epic) => sum + (epic.budget || 0), 0);
    return epicBudgetSum;
  };

  // Calculate budget distribution percentage
  const calculateBudgetPercentage = (costCenter: CostCenterDTO) => {
    const epicBudgetSum = calculateBudgetDistribution(costCenter);
    const costCenterBudget = costCenter.budget || 0;
    if (costCenterBudget === 0) return 0;
    return (epicBudgetSum / costCenterBudget) * 100;
  };

  // Format date for display
  const formatDate = (dateString: string | null | undefined) => {
    if (!dateString) return "-";
    const date = new Date(dateString);
    return date.toLocaleDateString("de-CH", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  };

  // Filter cost centers
  const filteredCostCenters = useMemo(() => {
    // Check if we should filter by years - if activeYears is empty, exclude everything
    const hasYearFilter = activeYears && activeYears.length > 0;
    
    // If no years are selected and we are not showing all, return empty array
    if (!hasYearFilter && !showAll) {
      return [];
    }
    
    let filtered = costCenters.filter((cc) => {
      const activeFilter = showInactive ? true : cc.is_active;
      const typeFilter = selectedTypeFilter === "all" || cc.type === selectedTypeFilter;
      const statusFilter = selectedStatusFilter === "all" || cc.approval_status === selectedStatusFilter;
      
      // Project filter - if a project is selected, only show cost centers for that project
      const projectMatch = !selectedProjectId || selectedProjectId === "__all__" || cc.project_id === selectedProjectId;
      
      // Year filter - filter by cost center date range (skipped when "show all" is active)
      let yearMatch = true;
      if (!showAll && cc.start_date && cc.end_date) {
        const ccStartYear = new Date(cc.start_date).getFullYear();
        const ccEndYear = new Date(cc.end_date).getFullYear();
        // Check if any active year overlaps with cost center date range
        yearMatch = activeYears.some(year => year >= ccStartYear && year <= ccEndYear);
      }
      
      // Search across all attributes
      let searchMatch = true;
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const ownerName = cc.owner 
          ? `${cc.owner.first_name} ${cc.owner.last_name}`.toLowerCase() 
          : "";
        const searchableFields = [
          cc.name,
          cc.description,
          cc.type,
          cc.dlv,
          cc.url_link,
          cc.approval_status,
          cc.project?.name,
          cc.project?.internal_id,
          cc.budget?.toString(),
          cc.is_active ? "aktiv" : "inaktiv",
          ownerName,
        ];
        searchMatch = searchableFields.some(field => 
          field?.toLowerCase().includes(query)
        );
      }
      
      return activeFilter && typeFilter && statusFilter && projectMatch && searchMatch && yearMatch;
    });

    // Apply sorting
    if (sortField && sortDirection) {
      filtered = [...filtered].sort((a, b) => {
        let aValue: any;
        let bValue: any;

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
          case "budget":
            aValue = a.budget || 0;
            bValue = b.budget || 0;
            break;
          case "epicCount":
            aValue = getEpicCount(a);
            bValue = getEpicCount(b);
            break;
          case "budgetDistributionCHF":
            aValue = calculateBudgetDistribution(a);
            bValue = calculateBudgetDistribution(b);
            break;
          case "budgetDistributionPercent":
            aValue = calculateBudgetPercentage(a);
            bValue = calculateBudgetPercentage(b);
            break;
          case "status":
            aValue = a.approval_status || "";
            bValue = b.approval_status || "";
            break;
          case "start":
            aValue = a.start_date || "";
            bValue = b.start_date || "";
            break;
          case "end":
            aValue = a.end_date || "";
            bValue = b.end_date || "";
            break;
          case "owner":
            aValue = a.owner ? `${a.owner.last_name} ${a.owner.first_name}`.toLowerCase() : "";
            bValue = b.owner ? `${b.owner.last_name} ${b.owner.first_name}`.toLowerCase() : "";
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
  }, [costCenters, showInactive, showAll, selectedTypeFilter, selectedStatusFilter, selectedProjectId, searchQuery, sortField, sortDirection, epics, activeYears]);

  // Infinite scrolling - load more items when scrolling
  const handleScroll = useCallback(() => {
    if (!tableContainerRef.current) return;
    
    const { scrollTop, scrollHeight, clientHeight } = tableContainerRef.current;
    const scrolledToBottom = scrollTop + clientHeight >= scrollHeight - 100;
    
    if (scrolledToBottom && displayedItems < filteredCostCenters.length) {
      setDisplayedItems((prev) => Math.min(prev + 30, filteredCostCenters.length));
    }
  }, [displayedItems, filteredCostCenters.length]);

  // Reset displayed items when filters change
  useEffect(() => {
    setDisplayedItems(50);
  }, [showInactive, showAll, selectedTypeFilter, selectedStatusFilter, selectedProjectId, searchQuery, activeYears]);

  // Get the items to display based on infinite scrolling
  const displayedCostCenters = useMemo(() => {
    return filteredCostCenters.slice(0, displayedItems);
  }, [filteredCostCenters, displayedItems]);

  // Format budget with thousand separators for display
  const formatBudgetDisplay = (value: number | undefined | null): string => {
    if (value === undefined || value === null) return "0";
    return value.toLocaleString('de-CH');
  };

  // Status des aktuell bearbeiteten Kostenträgers: ist das Feld „Projekt *"
  // editierbar? Nur relevant beim Bearbeiten eines bestehenden Kostenträgers –
  // für neue Kostenträger gibt es naturgemäss weder Sachmittel noch Ist-Daten.
  const editingProjectStatus = useMemo<CostCenterProjectEditStatus | null>(() => {
    if (!editingCostCenter?.id) return null;
    return projectEditStatus[editingCostCenter.id] ?? null;
  }, [editingCostCenter?.id, projectEditStatus]);

  const isProjectFieldLocked = Boolean(
    editingCostCenter?.id &&
      editingProjectStatus &&
      !editingProjectStatus.project_editable
  );
  const projectLockMessages = editingProjectStatus?.messages ?? [];

  return (
    <>
      {/* Delete Confirmation/Error Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className={deleteDialogIsError ? "text-red-600" : ""}>
              {deleteDialogTitle}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleteDialogMessage}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            {deleteDialogIsError ? (
              <AlertDialogAction onClick={() => setDeleteDialogOpen(false)}>
                OK
              </AlertDialogAction>
            ) : (
              <>
                <AlertDialogCancel>Abbrechen</AlertDialogCancel>
                <AlertDialogAction
                  onClick={confirmDelete}
                  className="bg-red-600 hover:bg-red-700"
                >
                  Löschen
                </AlertDialogAction>
              </>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Budget Change Reason Dialog */}
      <BudgetChangeReasonDialog
        open={showReasonDialog}
        onOpenChange={setShowReasonDialog}
        onConfirm={handleReasonConfirm}
        onCancel={handleReasonCancel}
        isSubmitting={isSubmitting}
      />

      {/* Zentriertes Info-/Hinweis-Modal (Ist-Daten-Prüfung etc.) */}
      {infoDialog}

      {/* Budget Planning Card */}
      <BudgetPlanningCostCentersCard
        programId={programId}
        selectedProjectId={selectedProjectId}
        typeFilter={selectedTypeFilter}
        statusFilter={selectedStatusFilter}
        refreshKey={refreshKey}
        activeYears={activeYears}
      />

      {/* Cost Center Management Card */}
      <Card className="glass-effect">
      <CardHeader>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <BarChart className="w-5 h-5"/>
              Kostenträgerverwaltung
            </CardTitle>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center space-x-2">
              <Label htmlFor="type-filter" className="text-sm whitespace-nowrap">
                Typ:
              </Label>
              <Select
                value={selectedTypeFilter}
                onValueChange={setSelectedTypeFilter}
              >
                <SelectTrigger className="w-[140px]">
                  <SelectValue placeholder="Alle Typen" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Alle Typen</SelectItem>
                  <SelectItem value="LBC">LBC</SelectItem>
                  <SelectItem value="SLA">SLA</SelectItem>
                  <SelectItem value="Sonstiges">Sonstiges</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center space-x-2">
              <Label htmlFor="status-filter" className="text-sm whitespace-nowrap">
                Status:
              </Label>
              <Select
                value={selectedStatusFilter}
                onValueChange={setSelectedStatusFilter}
              >
                <SelectTrigger className="w-[140px]">
                  <SelectValue placeholder="Alle Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Alle</SelectItem>
                  <SelectItem value="offen">Offen</SelectItem>
                  <SelectItem value="freigegeben">Freigegeben</SelectItem>
                  <SelectItem value="abgeschlossen">Abgeschlossen</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col justify-center gap-2">
              <div className="flex items-center space-x-2">
                <Switch
                  id="show-inactive-cc"
                  checked={showInactive}
                  onCheckedChange={setShowInactive}
                  className="scale-90"
                />
                <Label htmlFor="show-inactive-cc" className="text-sm whitespace-nowrap">
                  Inaktive anzeigen
                </Label>
              </div>
              <div className="flex items-center space-x-2">
                <Switch
                  id="show-all-cc"
                  checked={showAll}
                  onCheckedChange={setShowAll}
                  className="scale-90"
                />
                <Label htmlFor="show-all-cc" className="text-sm whitespace-nowrap">
                  Alle Kostenträger einblenden
                </Label>
              </div>
            </div>
            <Button
              onClick={() => {
                setEditingCostCenter(null);
                setShowForm(true);
              }}
              disabled={showForm || !canWriteCostCenter}
            >
              Kostenträger anlegen
            </Button>
          </div>
        </div>
        {/* Search Field */}
        <div className="mt-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
            <Input
              placeholder="Suche nach Name, Typ, Projekt, Budget, Status, Owner..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {showForm && (
          <div className="mb-8 p-6 border rounded-lg bg-slate-50">
            <h3 className="text-lg font-semibold mb-4">
              {editingCostCenter
                ? "Kostenträger bearbeiten"
                : "Neuen Kostenträger erstellen"}
            </h3>
            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Row 1: Name, Kostenträgertyp */}
              <div className="grid md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <div className="flex h-5 items-center gap-2">
                    <Label htmlFor="name">Name *</Label>
                  </div>
                  <Input
                    id="name"
                    value={formData.name}
                    onChange={(e) => handleFormChange("name", e.target.value)}
                    placeholder="z.B. SAP Lösung"
                    required
                    disabled={isSubmitting}
                  />
                </div>
                <div className="space-y-2">
                  <div className="flex h-5 items-center gap-2">
                    <Label htmlFor="type">Kostenträgertyp *</Label>
                  </div>
                  <Select
                    value={formData.type}
                    onValueChange={(value) =>
                      handleFormChange("type", value as CostCenterType)
                    }
                    disabled={isSubmitting}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Typ auswählen" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="LBC">LBC</SelectItem>
                      <SelectItem value="SLA">SLA</SelectItem>
                      <SelectItem value="Sonstiges">Sonstiges</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Row 2: Projekt, Budget */}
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
                            <Select value={formData.project_id || "none"} disabled>
                              <SelectTrigger className="pointer-events-none">
                                <SelectValue placeholder="Projekt auswählen" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="none">Kein Projekt</SelectItem>
                                {projects.map((project) => (
                                  <SelectItem key={project.id} value={project.id}>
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
                      value={formData.project_id || "none"}
                      onValueChange={(value) =>
                        handleFormChange("project_id", value === "none" ? null : value)
                      }
                      disabled={isSubmitting}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Projekt auswählen" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Kein Projekt</SelectItem>
                        {projects.map((project) => (
                          <SelectItem key={project.id} value={project.id}>
                            {project.name} ({project.internal_id})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
                <div className="space-y-2">
                  <div className="flex h-5 items-center gap-2">
                    <Label htmlFor="budget">Budget</Label>
                    {editingCostCenter?.id && (
                      <BudgetHistoryInfoIcon
                        entityType="cost_center"
                        entityId={editingCostCenter.id}
                        entityName={editingCostCenter.name}
                      />
                    )}
                  </div>
                  <Input
                    id="budget"
                    type="text"
                    value={formData.budget ? formatBudgetDisplay(formData.budget) : ""}
                    onChange={(e) => {
                      // Remove all non-numeric characters except decimal point
                      const rawValue = e.target.value.replace(/[^0-9.]/g, '');
                      handleFormChange("budget", parseFloat(rawValue) || 0);
                    }}
                    placeholder="z.B. 1'500'000"
                    disabled={isSubmitting}
                  />
                </div>
              </div>

              {/* Row 3: Status, Startdatum, Enddatum */}
              <div className="grid md:grid-cols-4 gap-6">
                <div className="md:col-span-2 space-y-2">
                  <div className="flex h-5 items-center gap-2">
                    <Label htmlFor="approval_status">Status</Label>
                  </div>
                  <Select
                    value={formData.approval_status}
                    onValueChange={(value) => {
                      if (value === "offen" || value === "freigegeben" || value === "abgeschlossen") {
                        handleFormChange("approval_status", value as ApprovalStatus);
                      }
                    }}
                    disabled={isSubmitting}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Status auswählen" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="offen">Offen</SelectItem>
                      <SelectItem value="freigegeben">Freigegeben</SelectItem>
                      <SelectItem value="abgeschlossen">Abgeschlossen</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <div className="flex h-5 items-center gap-2">
                    <Label htmlFor="start_date">Startdatum</Label>
                    {editingCostCenter?.id && (
                      <BudgetHistoryInfoIcon
                        entityType="cost_center"
                        entityId={editingCostCenter.id}
                        entityName={editingCostCenter.name}
                      />
                    )}
                  </div>
                  <Input
                    id="start_date"
                    type="date"
                    value={formData.start_date || ""}
                    onChange={(e) => handleFormChange("start_date", e.target.value || null)}
                    placeholder="tt.mm.jjjj"
                    disabled={isSubmitting}
                  />
                </div>
                <div className="space-y-2">
                  <div className="flex h-5 items-center gap-2">
                    <Label htmlFor="end_date">Enddatum</Label>
                    {editingCostCenter?.id && (
                      <BudgetHistoryInfoIcon
                        entityType="cost_center"
                        entityId={editingCostCenter.id}
                        entityName={editingCostCenter.name}
                      />
                    )}
                  </div>
                  <Input
                    id="end_date"
                    type="date"
                    value={formData.end_date || ""}
                    onChange={(e) => handleFormChange("end_date", e.target.value || null)}
                    placeholder="tt.mm.jjjj"
                    disabled={isSubmitting}
                  />
                </div>
              </div>

              {/* Row 3b: Owner (gleiche Breite wie Status / Projekt) */}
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

              {/* Row 4: Link auf Ablage, Dienstleistungsvereinbarung (DLV) */}
              <div className="grid md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <div className="flex h-5 items-center gap-2">
                    <Label htmlFor="url_link">Link auf Ablage</Label>
                  </div>
                  <Input
                    id="url_link"
                    type="url"
                    value={formData.url_link || ""}
                    onChange={(e) => handleFormChange("url_link", e.target.value)}
                    placeholder="https://confluence....."
                    disabled={isSubmitting}
                  />
                </div>
                <div className="space-y-2">
                  <div className="flex h-5 items-center gap-2">
                    <Label htmlFor="dlv">Dienstleistungsvereinbarung (DLV)</Label>
                  </div>
                  <Input
                    id="dlv"
                    value={formData.dlv || ""}
                    onChange={(e) => handleFormChange("dlv", e.target.value)}
                    disabled={isSubmitting}
                  />
                </div>
              </div>

              {/* Row 5: Beschreibung des Kostenträgers (volle Breite) */}
              <div className="space-y-2">
                <Label htmlFor="description">
                  Beschreibung des Kostenträgers ({formData.type || "LBC"})
                </Label>
                <Textarea
                  id="description"
                  value={formData.description || ""}
                  onChange={(e) => handleFormChange("description", e.target.value)}
                  placeholder="Beschreibung des Kostenträgers und dessen Ziele..."
                  rows={4}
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
                <Button type="submit" className="bg-gradient-to-r from-blue-600 to-blue-700" disabled={isSubmitting}>
                  <Save className="w-4 h-4 mr-2" />
                  {isSubmitting
                    ? "Wird gespeichert..."
                    : editingCostCenter
                    ? "Änderungen speichern"
                    : "Kostenträger erstellen"}
                </Button>
              </div>
            </form>
          </div>
        )}

        {/* Cost Centers Table - With sticky header, infinite scrolling, horizontal scroll, and fixed columns */}
        <div 
          ref={tableContainerRef}
          onScroll={handleScroll}
          className="border rounded-lg overflow-auto max-h-[600px]"
        >
          <table className="w-full caption-bottom text-sm border-separate border-spacing-0 min-w-[1400px]">
            <thead className="[&_tr]:border-b sticky top-0 z-30">
              <tr className="border-b">
                <th 
                  className="h-10 px-2 text-left align-middle font-medium text-muted-foreground w-[100px] min-w-[100px] sticky left-0 z-40 border-r border-b"
                  style={{ backgroundColor: '#f8fafc' }}
                >
                  Aktionen
                </th>
                <th 
                  className="h-10 px-2 text-left align-middle font-medium text-muted-foreground w-[200px] min-w-[200px] sticky left-[100px] z-40 border-r border-b"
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
                  className="h-10 px-2 text-left align-middle font-medium text-muted-foreground w-[80px] min-w-[80px] sticky left-[300px] z-40 border-r border-b shadow-[4px_0_8px_-4px_rgba(0,0,0,0.15)]"
                  style={{ backgroundColor: '#f8fafc' }}
                >
                  <button
                    className="flex items-center hover:text-blue-600 transition-colors"
                    onClick={() => handleSort("type")}
                  >
                    Typ {getSortIcon("type")}
                  </button>
                </th>
                <th className="h-10 px-2 text-left align-middle font-medium text-muted-foreground border-b min-w-[180px]" style={{ backgroundColor: '#f8fafc' }}>
                  <button
                    className="flex items-center hover:text-blue-600 transition-colors"
                    onClick={() => handleSort("project")}
                  >
                    Projekt {getSortIcon("project")}
                  </button>
                </th>
                <th className="h-10 px-2 text-left align-middle font-medium text-muted-foreground border-b min-w-[120px]" style={{ backgroundColor: '#f8fafc' }}>
                  <button
                    className="flex items-center hover:text-blue-600 transition-colors"
                    onClick={() => handleSort("budget")}
                  >
                    Budget {getSortIcon("budget")}
                  </button>
                </th>
                <th className="h-10 px-2 text-left align-middle font-medium text-muted-foreground border-b min-w-[80px]" style={{ backgroundColor: '#f8fafc' }}>
                  <button
                    className="flex items-center hover:text-blue-600 transition-colors"
                    onClick={() => handleSort("epicCount")}
                  >
                    # Epics {getSortIcon("epicCount")}
                  </button>
                </th>
                <th colSpan={2} className="h-10 px-2 text-center align-middle font-medium text-muted-foreground border-b min-w-[200px]" style={{ backgroundColor: '#f8fafc' }}>
                  <div className="pb-1">Budgetverteilung</div>
                  <div className="flex">
                    <button
                      className="flex-1 flex items-center justify-center text-xs font-normal hover:text-blue-600 transition-colors border-r border-slate-200 pr-2"
                      onClick={() => handleSort("budgetDistributionCHF")}
                    >
                      CHF {getSortIcon("budgetDistributionCHF")}
                    </button>
                    <button
                      className="flex-1 flex items-center justify-center text-xs font-normal hover:text-blue-600 transition-colors pl-2"
                      onClick={() => handleSort("budgetDistributionPercent")}
                    >
                      % {getSortIcon("budgetDistributionPercent")}
                    </button>
                  </div>
                </th>
                <th className="h-10 px-2 text-left align-middle font-medium text-muted-foreground border-b min-w-[120px]" style={{ backgroundColor: '#f8fafc' }}>
                  <button
                    className="flex items-center hover:text-blue-600 transition-colors"
                    onClick={() => handleSort("status")}
                  >
                    Status {getSortIcon("status")}
                  </button>
                </th>
                <th className="h-10 px-2 text-left align-middle font-medium text-muted-foreground border-b min-w-[100px]" style={{ backgroundColor: '#f8fafc' }}>
                  <button
                    className="flex items-center hover:text-blue-600 transition-colors"
                    onClick={() => handleSort("start")}
                  >
                    Start {getSortIcon("start")}
                  </button>
                </th>
                <th className="h-10 px-2 text-left align-middle font-medium text-muted-foreground border-b min-w-[100px]" style={{ backgroundColor: '#f8fafc' }}>
                  <button
                    className="flex items-center hover:text-blue-600 transition-colors"
                    onClick={() => handleSort("end")}
                  >
                    Ende {getSortIcon("end")}
                  </button>
                </th>
                <th className="h-10 px-2 text-left align-middle font-medium text-muted-foreground border-b min-w-[150px]" style={{ backgroundColor: '#f8fafc' }}>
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
                      <td className="p-2 align-middle w-[100px] min-w-[100px] sticky left-0 z-10 border-r" style={{ backgroundColor: '#ffffff' }}>
                        <Skeleton className="h-8 w-8" />
                      </td>
                      <td className="p-2 align-middle w-[200px] min-w-[200px] sticky left-[100px] z-10 border-r" style={{ backgroundColor: '#ffffff' }}>
                        <Skeleton className="h-4 w-32" />
                      </td>
                      <td className="p-2 align-middle w-[80px] min-w-[80px] sticky left-[300px] z-10 border-r shadow-[4px_0_8px_-4px_rgba(0,0,0,0.15)]" style={{ backgroundColor: '#ffffff' }}>
                        <Skeleton className="h-6 w-16 rounded-full" />
                      </td>
                      <td className="p-2 align-middle"><Skeleton className="h-4 w-32" /></td>
                      <td className="p-2 align-middle"><Skeleton className="h-4 w-24" /></td>
                      <td className="p-2 align-middle"><Skeleton className="h-4 w-10" /></td>
                      <td className="p-2 align-middle"><Skeleton className="h-4 w-24" /></td>
                      <td className="p-2 align-middle"><Skeleton className="h-4 w-12" /></td>
                      <td className="p-2 align-middle"><Skeleton className="h-6 w-20 rounded-full" /></td>
                      <td className="p-2 align-middle"><Skeleton className="h-4 w-20" /></td>
                      <td className="p-2 align-middle"><Skeleton className="h-4 w-20" /></td>
                      <td className="p-2 align-middle"><Skeleton className="h-4 w-28" /></td>
                    </tr>
                  ))
              ) : displayedCostCenters.length > 0 ? (
                <>
                  {displayedCostCenters.map((costCenter) => {
                    const epicCount = getEpicCount(costCenter);
                    const epicBudgetSum = calculateBudgetDistribution(costCenter);
                    const budgetPercentage = calculateBudgetPercentage(costCenter);
                    const isBudgetExceeded = epicBudgetSum > (costCenter.budget || 0);

                    return (
                      <tr
                        key={costCenter.id}
                        className={`border-b transition-colors hover:bg-muted/50 ${!costCenter.is_active ? "opacity-60" : ""}`}
                      >
                        {/* Aktionen - Fixed column */}
                        <td 
                          className="p-2 align-middle w-[100px] min-w-[100px] sticky left-0 z-10 border-r"
                          style={{ backgroundColor: !costCenter.is_active ? '#f9fafb' : '#ffffff' }}
                        >
                          <div className="flex items-center gap-1">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-8 w-8" disabled={!canWriteCostCenter}>
                                  <MoreVertical className="w-4 h-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="start">
                                <DropdownMenuItem onClick={() => handleDuplicate(costCenter)} disabled={!canWriteCostCenter}>
                                  <Copy className="w-4 h-4 mr-2 text-blue-600" />
                                  <span className="text-blue-600">Duplizieren</span>
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => handleToggleActive(costCenter)} disabled={!canWriteCostCenter}>
                                  {costCenter.is_active ? (
                                    <>
                                      <PowerOff className="w-4 h-4 mr-2 text-red-500" />
                                      <span className="text-red-600">Deaktivieren</span>
                                    </>
                                  ) : (
                                    <>
                                      <Power className="w-4 h-4 mr-2 text-green-500" />
                                      <span className="text-green-600">Aktivieren</span>
                                    </>
                                  )}
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => handleDelete(costCenter)} disabled={!canWriteCostCenter}>
                                  <Trash2 className="w-4 h-4 mr-2 text-red-600" />
                                  <span className="text-red-600">Löschen</span>
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              onClick={() => handleEdit(costCenter)}
                              disabled={!canWriteCostCenter}
                              title="Bearbeiten"
                            >
                              <Edit className="w-4 h-4 text-gray-500" />
                            </Button>
                          </div>
                        </td>
                        
                        {/* Name with URL link - Fixed column */}
                        <td 
                          className="p-2 align-middle w-[200px] min-w-[200px] sticky left-[100px] z-10 border-r"
                          style={{ backgroundColor: !costCenter.is_active ? '#f9fafb' : '#ffffff' }}
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{costCenter.name}</span>
                            {costCenter.url_link && (
                              <a
                                href={costCenter.url_link}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-blue-600 hover:text-blue-800"
                                title="Link auf Ablage"
                              >
                                <ExternalLink className="w-4 h-4" />
                              </a>
                            )}
                          </div>
                        </td>
                        
                        {/* Typ - Fixed column */}
                        <td 
                          className="p-2 align-middle w-[80px] min-w-[80px] sticky left-[300px] z-10 border-r shadow-[4px_0_8px_-4px_rgba(0,0,0,0.15)]"
                          style={{ backgroundColor: !costCenter.is_active ? '#f9fafb' : '#ffffff' }}
                        >
                          <Badge className={`${getTypeColor(costCenter.type)} border`}>
                            {costCenter.type}
                          </Badge>
                        </td>
                        
                        {/* Projekt */}
                        <td className="p-2 align-middle">
                          {costCenter.project ? (
                            <div>
                              <div className="font-medium text-sm">
                                {costCenter.project.name}
                              </div>
                              <div className="text-xs text-gray-500">
                                {costCenter.project.internal_id}
                              </div>
                            </div>
                          ) : (
                            <Badge variant="outline" className="text-gray-400">
                              Kein Projekt
                            </Badge>
                          )}
                        </td>
                        
                        {/* Budget */}
                        <td className="p-2 align-middle font-medium">
                          <span className={(costCenter.budget ?? 0) === 0 ? "text-red-600 font-medium" : ""}>
                            {formatCurrency(costCenter.budget)}
                          </span>
                        </td>
                        
                        {/* # Epics */}
                        <td className="p-2 align-middle">
                          <span className={epicCount === 0 ? "text-red-600 font-medium" : ""}>
                            {epicCount}
                          </span>
                        </td>
                        
                        {/* Budgetverteilung CHF - Red if exceeds budget */}
                        <td className="p-2 align-middle">
                          <span className={isBudgetExceeded ? "text-red-600 font-medium" : (epicBudgetSum === 0 ? "text-red-600 font-medium" : "")}>
                            {formatCurrency(epicBudgetSum)}
                          </span>
                        </td>
                        
                        {/* Budgetverteilung % */}
                        <td className="p-2 align-middle">
                          <span className={isBudgetExceeded ? "text-red-600 font-medium" : "text-gray-600"}>
                            {budgetPercentage.toFixed(0)}%
                          </span>
                        </td>
                        
                        {/* Status */}
                        <td className="p-2 align-middle">
                          <Badge
                            className={`${getApprovalColor(costCenter.approval_status)} border`}
                          >
                            {getApprovalText(costCenter.approval_status)}
                          </Badge>
                        </td>
                        
                        {/* Start */}
                        <td className="p-2 align-middle text-sm">
                          {formatDate(costCenter.start_date)}
                        </td>
                        
                        {/* Ende */}
                        <td className="p-2 align-middle text-sm">
                          {formatDate(costCenter.end_date)}
                        </td>
                        
                        {/* Owner */}
                        <td className="p-2 align-middle">
                          {costCenter.owner ? (
                            <span className="text-sm">
                              {costCenter.owner.first_name} {costCenter.owner.last_name}
                            </span>
                          ) : (
                            <span className="text-gray-400 text-sm">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {displayedItems < filteredCostCenters.length && (
                    <tr>
                      <td colSpan={12} className="p-4 text-center text-gray-500">
                        <div className="flex items-center justify-center gap-2">
                          <div className="animate-pulse">Weitere Einträge werden geladen...</div>
                        </div>
                      </td>
                    </tr>
                  )}
                </>
              ) : (
                <tr className="border-b">
                  <td colSpan={12} className="p-2 align-middle text-center py-8">
                    {showInactive
                      ? "Keine inaktiven Kostenträger gefunden."
                      : "Noch keine Kostenträger für dieses Programm angelegt."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
    </>
  );
}
