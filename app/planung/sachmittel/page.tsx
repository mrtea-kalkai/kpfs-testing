"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Calculator, Save, Plus, MoreVertical, Trash2, AlertCircle, Search, Copy, Edit, EyeOff, Eye, ChevronsUpDown, Check, AlertTriangle } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { ChfInput } from '@/components/ui/chf-input';
import { formatCHF } from '@/lib/formatters';
import { ProgramDTO, ProjectDTO, EpicDTO, CostPlanDTO, SupplierDTO, UserDTO } from "@/lib/types";
import { fetchAPI } from "@/lib/api";
import { ProgramDTOArraySchema, ProjectDTOArraySchema, EpicDTOArraySchema, CostPlanDTOArraySchema, SupplierDTOArraySchema, UserDTOSchema } from "@/lib/types";
import { useConfirmDelete } from "@/components/ui/confirm-delete-dialog";
import { SupplierCombobox } from "@/components/ui/supplier-combobox";
import { toast } from "sonner";
import { getSharedFilters, setSharedFilters, getKostenplanungFilters, setKostenplanungFilters } from "@/lib/session-filters";
import { useOptionalUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { usePermissions } from "@/hooks/use-permissions";

type CostPlanTabStatus = 'planned' | 'accrued' | 'invoiced';

// Hierarchical cost categories structure
interface CostCategoryNode {
  label: string;
  value?: string; // Only set for leaf nodes (selectable items)
  children?: CostCategoryNode[];
}

interface MonthlyValue {
  value: number;
  status: string;
  planned_value: number;
}

interface CostPlanRow {
  project_id: string;
  cost_category: string;
  epic_id: string | null;
  supplier: string | null;
  subject: string;
  comment: string;
  contract_value: number;
  is_investment_cost: boolean;
  monthly_values_planned: Record<string, MonthlyValue>;
  monthly_values_accrued: Record<string, MonthlyValue>;
  monthly_values_invoiced: Record<string, MonthlyValue>;
  is_active: boolean;
  isNew?: boolean;
  year: number; // Das Jahr zu dem diese Zeile gehört
}

// Hierarchical cost category tree definition
const costCategoryTree: CostCategoryNode[] = [
  {
    label: "Informatikkosten",
    children: [
      {
        label: "HW/SW/Wartung",
        children: [
          { label: "Hardware", value: "Hardware" },
          { label: "Software", value: "Software" },
          { label: "Software Lizenzen", value: "Software Lizenzen" },
          { label: "IT-Betrieb/Wartung", value: "IT-Betrieb/Wartung" },
          { label: "LV IT-Betrieb/Wartung", value: "LV IT-Betrieb/Wartung" },
        ]
      },
      {
        label: "Dienstleistungen",
        children: [
          { label: "IT-Dienstleistungen", value: "IT-Dienstleistungen" },
          { label: "LV IT-Dienstleistungen", value: "LV IT-Dienstleistungen" },
        ]
      },
      {
        label: "Kommunikation",
        children: [
          { label: "Kommunikationskosten", value: "Kommunikationskosten" },
        ]
      },
    ]
  },
  {
    label: "Sonstige Betriebskosten",
    children: [
      { label: "Non-IT-Dienstleister", value: "Non-IT-Dienstleister" },
      { label: "Spesen", value: "Spesen" },
      { label: "Sonstige Betriebskosten", value: "Sonstige Betriebskosten" },
      { label: "LV Sonstige Betriebskosten", value: "LV Sonstige Betriebskosten" },
    ]
  },
  {
    label: "Personalkosten",
    children: [
      { label: "Personalverleih", value: "Personalverleih" },
      { label: "Übriger Personalaufwand", value: "Übriger Personalaufwand" },
      { label: "Übriger Personalaufwand/Ausbildung", value: "Übriger Personalaufwand/Ausbildung" },
    ]
  },
  {
    label: "Sekundärkosten",
    children: [
      { label: "Infrastrukturservices", value: "Infrastrukturservices" },
      { label: "Teilfinanzierungen", value: "Teilfinanzierungen" },
    ]
  },
  {
    label: "Andere",
    children: [
      { label: "andere", value: "andere" },
    ]
  },
  {
    label: "Kreditveränderungen",
    children: [
      { label: "Kreditverschiebungen, -übertrag etc.", value: "Kreditverschiebungen, -übertrag etc." },
    ]
  },
];

// Flatten tree to get all leaf values for validation/display
const getLeafCategories = (nodes: CostCategoryNode[]): string[] => {
  const leaves: string[] = [];
  const traverse = (nodeList: CostCategoryNode[]) => {
    for (const node of nodeList) {
      if (node.value) {
        leaves.push(node.value);
      }
      if (node.children) {
        traverse(node.children);
      }
    }
  };
  traverse(nodes);
  return leaves;
};

const costCategories = getLeafCategories(costCategoryTree);

export default function KostenplanungPage() {
  const { confirm: confirmDelete, dialog: deleteDialog } = useConfirmDelete();
  const { setHasUnsavedChanges } = useOptionalUnsavedChanges();
  const { isProgramLocked, assignedProgramId, canRead, canWrite } = usePermissions();
  const canWriteSachmittel = canWrite("planung.sachmittel.planung");
  const canReadAbgrenzung = canRead("planung.sachmittel.abgrenzung");
  const canReadRechnung = canRead("planung.sachmittel.rechnung");
  const [programs, setPrograms] = useState<ProgramDTO[]>([]);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [epics, setEpics] = useState<EpicDTO[]>([]);
  const [costPlans, setCostPlans] = useState<CostPlanDTO[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierDTO[]>([]);
  // Explicit PSP-Element assignment per Sachmittel row (keyed by the stable row key).
  // Only relevant when the row's epic exposes more than one PSP element.
  const [pspAssignments, setPspAssignments] = useState<Record<string, string>>({});

  const [selectedProgram, setSelectedProgram] = useState<string>("");
  const [selectedProjects, setSelectedProjects] = useState<string[]>(() => {
    const shared = getSharedFilters();
    return shared.project && shared.project !== 'all' ? [shared.project] : [];
  });
  const [selectedYears, setSelectedYears] = useState<number[]>([]);
  const [yearsInitialized, setYearsInitialized] = useState(false);
  const [yearPopoverOpen, setYearPopoverOpen] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const local = getKostenplanungFilters();
    if (local.month !== undefined) return local.month;
    return "";
  });

  // Persist filter selections to sessionStorage
  useEffect(() => {
    if (!selectedProgram) return;
    setSharedFilters({
      program: selectedProgram,
      project: selectedProjects.length === 1 ? selectedProjects[0] : 'all',
    });
    setKostenplanungFilters({
      year: selectedYears.length === 1 ? selectedYears[0] : selectedYears[0],
      month: selectedMonth,
    });
  }, [selectedProgram, selectedProjects, selectedYears, selectedMonth]);
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [activeTab, setActiveTab] = useState<CostPlanTabStatus>("planned");
  const [isLoading, setIsLoading] = useState(true);
  // Warn dialog shown when an epic switch/assignment is blocked because the
  // selected epic has no PSP element but the row already has accrued/invoiced values.
  const [pspBlockDialogOpen, setPspBlockDialogOpen] = useState(false);
  const [costPlanData, setCostPlanData] = useState<Record<string, CostPlanRow>>({});
  const [deletedRows, setDeletedRows] = useState<Set<string>>(new Set());
  const [showNewRowForm, setShowNewRowForm] = useState(false);
  const [editingRowKey, setEditingRowKey] = useState<string | null>(null);
  const [showHiddenRows, setShowHiddenRows] = useState(false);

  // Track unsaved changes - only track actual user modifications, not filter changes
  // We use a simple flag approach: mark as dirty when user makes changes, clear on save/load
  const [hasUserModifications, setHasUserModifications] = useState(false);
  
  // Program change warning dialog state
  const [showProgramChangeWarning, setShowProgramChangeWarning] = useState(false);
  const [pendingProgramChange, setPendingProgramChange] = useState<string | null>(null);
  
  // Check if there are actual unsaved changes
  const hasActualChanges = useCallback(() => {
    const hasNewRows = Object.values(costPlanData).some(row => row.isNew);
    const hasEditingRow = editingRowKey !== null;
    const hasDeletedRows = deletedRows.size > 0;
    return hasNewRows || hasEditingRow || hasDeletedRows || hasUserModifications;
  }, [costPlanData, editingRowKey, deletedRows, hasUserModifications]);
  
  useEffect(() => {
    // Check for unsaved changes based on explicit user actions
    const hasChanges = hasActualChanges();
    setHasUnsavedChanges(hasChanges);
  }, [hasActualChanges, setHasUnsavedChanges]);

  // Reset user modifications flag when data is reloaded (filter change or after save)
  const resetUserModifications = useCallback(() => {
    setHasUserModifications(false);
  }, []);
  
  // Internal handler to actually perform the program change
  const performProgramChange = useCallback((programId: string) => {
    // Reset all modification tracking
    setHasUserModifications(false);
    setHasUnsavedChanges(false);
    // Clear editing state when changing programs
    setEditingRowKey(null);
    setShowNewRowForm(false);
    setDeletedRows(new Set());
    // Bei Programmwechsel: Jahre-Initialisierung zurücksetzen, damit alle Jahre ausgewählt werden
    setYearsInitialized(false);
    setSelectedProgram(programId);
  }, [setHasUnsavedChanges]);
  
  // Handle program change with unsaved changes check
  const handleProgramChange = useCallback((programId: string) => {
    if (programId === selectedProgram) return;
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
  }, [selectedProgram, hasActualChanges, performProgramChange, isProgramLocked]);
  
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

  // Calculate available years based on program runtime
  const getAvailableYears = useCallback((): number[] => {
    const programData = programs.find(p => p.id === selectedProgram);
    if (!programData) return [];
    
    const currentYear = new Date().getFullYear();
    let startYear: number;
    let endYear: number;
    
    // Use program start_date and end_date if available
    if (programData.start_date) {
      startYear = new Date(programData.start_date).getFullYear();
    } else if (programData.initialization_start_date) {
      startYear = new Date(programData.initialization_start_date).getFullYear();
    } else {
      startYear = currentYear - 2;
    }
    
    if (programData.end_date) {
      endYear = new Date(programData.end_date).getFullYear();
    } else if (programData.closure_end_date) {
      endYear = new Date(programData.closure_end_date).getFullYear();
    } else {
      endYear = currentYear + 5;
    }
    
    // Ensure we have at least current year in range
    startYear = Math.min(startYear, currentYear);
    endYear = Math.max(endYear, currentYear);
    
    const years: number[] = [];
    for (let year = startYear; year <= endYear; year++) {
      years.push(year);
    }
    return years;
  }, [programs, selectedProgram]);

  const loadSuppliers = useCallback(async () => {
    try {
      const data = await fetchAPI<SupplierDTO[]>("/api/suppliers", SupplierDTOArraySchema);
      setSuppliers(data);
    } catch (error) {
      console.error("Error loading suppliers:", error);
      toast.error("Fehler beim Laden der Lieferanten");
    }
  }, []);

  const loadPrograms = useCallback(async () => {
    try {
      const [data, currentUser] = await Promise.all([
        fetchAPI<ProgramDTO[]>("/api/programs?is_active=true", ProgramDTOArraySchema),
        fetchAPI<UserDTO>("/api/user/me", UserDTOSchema),
      ]);
      setPrograms(data);
      if (data.length > 0 && !selectedProgram) {
        const shared = getSharedFilters();
        // Priority: locked program (programmleiter) > shared session > user default > first program
        if (isProgramLocked && assignedProgramId && data.find(p => p.id === assignedProgramId)) {
          setSelectedProgram(assignedProgramId);
        } else if (shared.program && data.find(p => p.id === shared.program)) {
          setSelectedProgram(shared.program);
        } else if (currentUser?.default_program_id) {
          const defaultProgram = data.find(p => p.id === currentUser.default_program_id);
          setSelectedProgram(defaultProgram ? defaultProgram.id! : data[0].id!);
        } else {
          setSelectedProgram(data[0].id!);
        }
      }
    } catch (error) {
      console.error("Error loading programs:", error);
    }
    setIsLoading(false);
  }, [selectedProgram, isProgramLocked, assignedProgramId]);

  const processCostPlanData = useCallback((allCostPlans: CostPlanDTO[]) => {
    const processedData: Record<string, CostPlanRow> = {};

    allCostPlans.forEach(plan => {
      // Skip plans without a valid year or if year is not in selected years
      if (plan.year == null || !selectedYears.includes(plan.year)) return;

      // Key ohne Jahr - ermöglicht das Zusammenführen von Einträgen über mehrere Jahre
      const key = `${plan.project_id}-${plan.cost_category}-${plan.epic_id || 'none'}-${plan.supplier || 'none'}-${plan.subject || 'none'}`;
      if (!processedData[key]) {
        processedData[key] = {
          project_id: plan.project_id!,
          cost_category: plan.cost_category || "",
          epic_id: plan.epic_id || null,
          supplier: plan.supplier || null,
          subject: plan.subject || "",
          comment: plan.comment || "",
          contract_value: plan.contract_value || 0,
          is_investment_cost: plan.is_investment_cost ?? false,
          monthly_values_planned: {},
          monthly_values_accrued: {},
          monthly_values_invoiced: {},
          is_active: plan.is_active !== false,
          isNew: false,
          year: plan.year, // Speichere das erste gefundene Jahr (für neue Einträge relevant)
        };
      }

      const monthKey = `${plan.year}-${plan.month}`;
      const status = plan.status || 'planned';
      const targetMap = status === 'accrued'
        ? processedData[key].monthly_values_accrued
        : status === 'invoiced'
          ? processedData[key].monthly_values_invoiced
          : processedData[key].monthly_values_planned;

      targetMap[monthKey] = {
        value: plan.amount || 0,
        status: status,
        planned_value: plan.amount || 0,
      };

      // Update shared fields from latest entry
      if (plan.subject) processedData[key].subject = plan.subject;
      if (plan.comment) processedData[key].comment = plan.comment;
      if (plan.contract_value) processedData[key].contract_value = plan.contract_value;
      // is_investment_cost wird aus dem letzten Eintrag übernommen (falls vorhanden)
      if (plan.is_investment_cost !== undefined) {
        processedData[key].is_investment_cost = plan.is_investment_cost;
      }
    });

    return processedData;
  }, [selectedYears]);

  const loadProgramData = useCallback(async () => {
    if (!selectedProgram || selectedYears.length === 0) return;

    try {
      // Build year parameter for API call
      const yearParam = selectedYears.length > 0 ? selectedYears.join(',') : String(new Date().getFullYear());
      
      const [projectsData, epicsData, costPlansData] = await Promise.all([
        // Fetch ALL projects (including deactivated ones) so that existing
        // assignments always resolve to their real project name. Deactivating
        // a project must not affect already-assigned Sachmittel rows. The
        // dropdown / new-row form filters down to active projects separately.
        fetchAPI<ProjectDTO[]>(`/api/projects?program_id=${selectedProgram}`, ProjectDTOArraySchema),
        fetchAPI<EpicDTO[]>(`/api/epics?program_id=${selectedProgram}&is_active=true`, EpicDTOArraySchema),
        fetchAPI<CostPlanDTO[]>(`/api/cost-plans?program_id=${selectedProgram}&year=${yearParam}`, CostPlanDTOArraySchema),
      ]);

      setProjects(projectsData);
      setEpics(epicsData);
      setCostPlans(costPlansData);

      // Load explicit PSP-Element assignments for this program (best effort;
      // absence of assignments simply means everything auto-prefills / is empty).
      try {
        const pspRes = await fetch(`/api/sachmittel-psp-assignments?program_id=${selectedProgram}`);
        if (pspRes.ok) {
          const pspData: { row_key: string; psp_element: string }[] = await pspRes.json();
          const map: Record<string, string> = {};
          for (const a of pspData) {
            map[a.row_key] = a.psp_element;
          }
          setPspAssignments(map);
        }
      } catch (pspError) {
        console.warn("PSP assignments endpoint not available yet:", pspError);
      }

      // Validate that current project filter still belongs to this program
      setSelectedProjects(prev => {
        if (prev.length === 0) return prev;
        const stillValid = prev.filter(id => projectsData.some(p => p.id === id));
        return stillValid.length > 0 ? stillValid : [];
      });

      const processed = processCostPlanData(costPlansData);
      setCostPlanData(processed);
      
      // Clear deleted rows after reload
      setDeletedRows(new Set());
      
      // Reset user modifications flag after loading fresh data
      resetUserModifications();
    } catch (error) {
      console.error("Error loading program data:", error);
    }
  }, [selectedProgram, selectedYears, processCostPlanData, resetUserModifications]);

  useEffect(() => {
    loadPrograms();
    loadSuppliers();
  }, [loadPrograms, loadSuppliers]);

  // Initialize selectedYears with all available years once program is loaded
  useEffect(() => {
    if (selectedProgram && programs.length > 0 && !yearsInitialized) {
      const availableYears = getAvailableYears();
      if (availableYears.length > 0) {
        setSelectedYears(availableYears);
        setYearsInitialized(true);
      }
    }
  }, [selectedProgram, programs, yearsInitialized, getAvailableYears]);

  useEffect(() => {
    if (selectedProgram && yearsInitialized && selectedYears.length > 0) {
      loadProgramData();
    }
  }, [selectedProgram, loadProgramData, yearsInitialized, selectedYears.length]);

  // Only active projects are selectable for new assignments / filtering.
  // The full `projects` list (incl. deactivated ones) is used for name lookups
  // so existing Sachmittel assignments keep displaying their project name.
  const activeProjects = useMemo(
    () => projects.filter(p => p.is_active !== false),
    [projects]
  );

  const filteredCostPlanData = useMemo(() => {
    let data = costPlanData;
    // Projekt-Filter
    if (selectedProjects.length > 0) {
      const filtered: Record<string, CostPlanRow> = {};
      Object.entries(data).forEach(([key, row]) => {
        if (selectedProjects.includes(row.project_id)) {
          filtered[key] = row;
        }
      });
      data = filtered;
    }

    // Textsuche über alle Felder
    if (searchTerm.trim()) {
      const term = searchTerm.trim().toLowerCase();
      const filtered: Record<string, CostPlanRow> = {};
      Object.entries(data).forEach(([key, row]) => {
        const project = projects.find(p => p.id === row.project_id);
        const epic = epics.find(e => e.id === row.epic_id);

        // Total Forecast berechnen über alle 3 Tabs
        const allMonthlyMaps = [row.monthly_values_planned, row.monthly_values_accrued, row.monthly_values_invoiced];
        let rowTotal = 0;
        allMonthlyMaps.forEach(monthly => {
          if (monthly) {
            if (selectedMonth) {
              // Sum across all selected years for this month
              selectedYears.forEach(year => {
                const monthKey = `${year}-${parseInt(selectedMonth)}`;
                rowTotal += monthly[monthKey]?.value || 0;
              });
            } else {
              rowTotal += Object.values(monthly).reduce((sum, md) => sum + (md.value || 0), 0);
            }
          }
        });

        const searchableFields = [
          project?.internal_id,
          project?.name,
          row.cost_category,
          epic?.name,
          row.supplier,
          row.subject,
          row.comment,
          row.contract_value?.toString(),
          rowTotal.toString(),
          rowTotal.toLocaleString('de-CH'),
        ];

        // Auch Monatswerte aller Tabs durchsuchen
        allMonthlyMaps.forEach(monthly => {
          Object.values(monthly || {}).forEach(md => {
            if (md.value) {
              searchableFields.push(md.value.toString());
              searchableFields.push(md.value.toLocaleString('de-CH'));
            }
          });
        });

        const matches = searchableFields.some(
          field => field && field.toLowerCase().includes(term)
        );

        if (matches) {
          filtered[key] = row;
        }
      });
      data = filtered;
    }

    return data;
  }, [costPlanData, selectedProjects, searchTerm, projects, epics, selectedYears, selectedMonth]);

  /** Sortierte Einträge: Immer stabil nach Projektname sortiert, dann nach Kategorie, Betreff und Key. */
  const sortedCostPlanEntries = useMemo(() => {
    let entries = Object.entries(filteredCostPlanData);

    // Ausgeblendete Zeilen nur anzeigen, wenn Switch aktiv
    if (!showHiddenRows) {
      entries = entries.filter(([, row]) => row.is_active);
    }

    entries.sort(([keyA, a], [keyB, b]) => {
      // Primär: Projektname (alphabetisch)
      const projectA = projects.find(p => p.id === a.project_id);
      const projectB = projects.find(p => p.id === b.project_id);
      const nameA = (projectA?.name || '').toLowerCase();
      const nameB = (projectB?.name || '').toLowerCase();
      if (nameA !== nameB) return nameA.localeCompare(nameB, 'de');

      // Sekundär: Kostenkategorie
      const catCmp = (a.cost_category || '').localeCompare(b.cost_category || '', 'de');
      if (catCmp !== 0) return catCmp;

      // Tertiär: Betreff
      const subCmp = (a.subject || '').localeCompare(b.subject || '', 'de');
      if (subCmp !== 0) return subCmp;

      // Letzter Fallback: Key für absolute Stabilität
      return keyA.localeCompare(keyB);
    });

    return entries;
  }, [filteredCostPlanData, projects, showHiddenRows]);

  const handleValueChange = useCallback((rowKey: string, fieldName: string, newValue: string | number | boolean) => {
    setCostPlanData(prev => {
      const updatedPrev = { ...prev };
      const updatedRow = { ...updatedPrev[rowKey] };
      (updatedRow as any)[fieldName] = newValue;
      updatedPrev[rowKey] = updatedRow;
      return updatedPrev;
    });
    setHasUserModifications(true);
  }, []);

  const updateMonthlyCell = useCallback((rowKey: string, year: number, monthNum: number, newValue: number) => {
    setCostPlanData(prev => {
      const updatedPrev = { ...prev };
      const row = { ...prev[rowKey] };
      const monthKey = `${year}-${monthNum}`;

      const fieldKey = activeTab === 'accrued'
        ? 'monthly_values_accrued'
        : activeTab === 'invoiced'
          ? 'monthly_values_invoiced'
          : 'monthly_values_planned';

      row[fieldKey] = {
        ...row[fieldKey],
        [monthKey]: {
          value: parseFloat(newValue.toString()) || 0,
          status: activeTab,
          planned_value: parseFloat(newValue.toString()) || 0
        }
      };
      updatedPrev[rowKey] = row;
      return updatedPrev;
    });
    setHasUserModifications(true);
  }, [activeTab]);

  const handleDeleteRow = useCallback(async (rowKey: string) => {
    const rowToDelete = costPlanData[rowKey];
    if (!rowToDelete) return;

    // Check for accrued/invoiced values in the FILTERED years (visible in the UI)
    const hasAccrued = Object.values(rowToDelete.monthly_values_accrued || {}).some(md => md.value > 0);
    const hasInvoiced = Object.values(rowToDelete.monthly_values_invoiced || {}).some(md => md.value > 0);
    const hasNonPlannedValues = hasAccrued || hasInvoiced;

    if (hasNonPlannedValues) {
      // Cannot delete - show info popup
      confirmDelete({
        title: "Löschen nicht möglich",
        description: "Diese Position kann nicht gelöscht werden, da bereits Abgrenzungs- oder Rechnungsbeträge hinterlegt sind.",
        variant: "default",
        confirmText: "Verstanden",
        hideCancel: true,
        onConfirm: () => {
          // no-op
        },
      });
      return;
    }

    // Check if there are entries in OTHER years (outside the filtered years)
    // by querying the API for all years of this row
    const availableYears = getAvailableYears();
    const isFiltered = selectedYears.length < availableYears.length;
    
    if (isFiltered) {
      try {
        // Fetch all cost plans for this row across ALL years
        const allYearsParam = availableYears.join(',');
        const allPlansResponse = await fetch(
          `/api/cost-plans?program_id=${selectedProgram}&year=${allYearsParam}`
        );
        
        if (allPlansResponse.ok) {
          const allPlans: CostPlanDTO[] = await allPlansResponse.json();
          
          // Filter to find matching entries for this specific row
          const matchingPlans = allPlans.filter(plan => 
            plan.project_id === rowToDelete.project_id &&
            plan.cost_category === rowToDelete.cost_category &&
            (plan.epic_id || null) === (rowToDelete.epic_id || null) &&
            (plan.supplier || null) === (rowToDelete.supplier || null) &&
            (plan.subject || null) === (rowToDelete.subject || null)
          );
          
          // Check if there are entries outside the filtered years with values
          const entriesOutsideFilter = matchingPlans.filter(plan => {
            if (!plan.year || !selectedYears.includes(plan.year)) {
              // Check if this entry has any value (plan, accrued, or invoiced)
              return (plan.amount && plan.amount > 0);
            }
            return false;
          });
          
          if (entriesOutsideFilter.length > 0) {
            // Block deletion and show warning
            confirmDelete({
              title: "Löschen nicht möglich",
              description: "Es existieren Einträge ausserhalb der gefilterten Jahre.",
              variant: "default",
              confirmText: "Verstanden",
              hideCancel: true,
              onConfirm: () => {
                // no-op
              },
            });
            return;
          }
        }
      } catch (error) {
        console.error("Error checking entries in other years:", error);
        // In case of error, proceed with caution - show a warning
        toast.error("Fehler beim Prüfen der Einträge in anderen Jahren");
        return;
      }
    }

    // No blocking conditions - proceed with delete confirmation
    confirmDelete({
      title: "Position löschen?",
      description: "Möchten Sie diese Position wirklich löschen? Diese Aktion kann nicht rückgängig gemacht werden.",
      variant: "danger",
      confirmText: "Löschen",
      onConfirm: async () => {
        try {
          // Delete from database immediately
          // Include subject in the delete criteria to ensure only this specific row is deleted
          const response = await fetch("/api/cost-plans", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              program_id: selectedProgram,
              project_id: rowToDelete.project_id,
              cost_category: rowToDelete.cost_category,
              epic_id: rowToDelete.epic_id,
              supplier: rowToDelete.supplier,
              subject: rowToDelete.subject,
            }),
          });

          if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.error || response.statusText);
          }

          // Update local state
          setDeletedRows(prev => new Set(prev).add(rowKey));
          setCostPlanData(prev => {
            const updatedData = { ...prev };
            delete updatedData[rowKey];
            return updatedData;
          });

          toast.success("Position wurde gelöscht");
        } catch (error) {
          console.error("Failed to delete cost plan:", error);
          const errorMessage = error instanceof Error ? error.message : "Unknown error";
          toast.error(`Fehler beim Löschen: ${errorMessage}`);
        }
      },
    });
  }, [costPlanData, confirmDelete, selectedProgram, selectedYears, getAvailableYears]);

  const handleToggleRowActive = useCallback((rowKey: string) => {
    setCostPlanData(prev => {
      const updatedData = { ...prev };
      const row = { ...updatedData[rowKey] };
      row.is_active = !row.is_active;
      updatedData[rowKey] = row;
      return updatedData;
    });
    setHasUserModifications(true);
  }, []);

  const getMonthColumns = () => {
    const columns: { month: number; name: string; year: number }[] = [];
    
    // Sort selected years
    const sortedYears = [...selectedYears].sort((a, b) => a - b);
    
    sortedYears.forEach(year => {
      if (selectedMonth) {
        const monthIndex = parseInt(selectedMonth) - 1;
        columns.push({
          month: parseInt(selectedMonth),
          name: new Date(year, monthIndex, 1).toLocaleDateString('de-DE', { month: 'short' }),
          year: year
        });
      } else {
        for (let i = 0; i < 12; i++) {
          columns.push({
            month: i + 1,
            name: new Date(year, i, 1).toLocaleDateString('de-DE', { month: 'short' }),
            year: year
          });
        }
      }
    });
    
    return columns;
  };

  /** Berechnet den Forecast-Wert für einen bestimmten Monat einer Zeile.
   *  Priorität: Rechnung > Abgrenzung > Planung */
  const getForecastValueForMonth = (row: CostPlanRow, monthKey: string): number => {
    const invoicedVal = row.monthly_values_invoiced[monthKey]?.value;
    if (invoicedVal !== undefined && invoicedVal > 0) return invoicedVal;
    const accruedVal = row.monthly_values_accrued[monthKey]?.value;
    if (accruedVal !== undefined && accruedVal > 0) return accruedVal;
    return row.monthly_values_planned[monthKey]?.value || 0;
  };

  /** Bestimmt, welcher Wert in einer Monatszelle angezeigt wird und ob sie editierbar/farbig ist. */
  const getCellDisplayInfo = (row: CostPlanRow, monthKey: string): {
    displayValue: number;
    isLocked: boolean;
    bgClass: string;
    placeholder: string;
  } => {
    if (activeTab === 'planned') {
      const invoicedVal = row.monthly_values_invoiced[monthKey]?.value;
      if (invoicedVal !== undefined && invoicedVal > 0) {
        return { displayValue: invoicedVal, isLocked: true, bgClass: 'bg-blue-200', placeholder: '0' };
      }
      const accruedVal = row.monthly_values_accrued[monthKey]?.value;
      if (accruedVal !== undefined && accruedVal > 0) {
        return { displayValue: accruedVal, isLocked: true, bgClass: 'bg-yellow-200', placeholder: '0' };
      }
      return { displayValue: row.monthly_values_planned[monthKey]?.value || 0, isLocked: false, bgClass: 'bg-white', placeholder: '0' };
    }

    if (activeTab === 'accrued') {
      const invoicedVal = row.monthly_values_invoiced[monthKey]?.value;
      if (invoicedVal !== undefined && invoicedVal > 0) {
        return { displayValue: invoicedVal, isLocked: true, bgClass: 'bg-blue-200', placeholder: '0' };
      }
      const ownVal = row.monthly_values_accrued[monthKey]?.value || 0;
      if (ownVal > 0) {
        return { displayValue: ownVal, isLocked: false, bgClass: 'bg-yellow-200', placeholder: '0' };
      }
      // Kein Abgrenzungswert → Planwert als Placeholder
      const plannedVal = row.monthly_values_planned[monthKey]?.value || 0;
      const placeholderText = plannedVal > 0 ? formatCHF(plannedVal) : '0';
      return { displayValue: 0, isLocked: false, bgClass: 'bg-white', placeholder: placeholderText };
    }

    // Tab Rechnung
    const ownVal = row.monthly_values_invoiced[monthKey]?.value || 0;
    if (ownVal > 0) {
      return { displayValue: ownVal, isLocked: false, bgClass: 'bg-blue-200', placeholder: '0' };
    }
    // Kein Rechnungswert → Abgrenzung als Placeholder (gelb), sonst Planung
    const accruedVal = row.monthly_values_accrued[monthKey]?.value || 0;
    if (accruedVal > 0) {
      return { displayValue: 0, isLocked: false, bgClass: 'bg-yellow-200', placeholder: formatCHF(accruedVal) };
    }
    const plannedVal = row.monthly_values_planned[monthKey]?.value || 0;
    const placeholderText = plannedVal > 0 ? formatCHF(plannedVal) : '0';
    return { displayValue: 0, isLocked: false, bgClass: 'bg-white', placeholder: placeholderText };
  };

  // Returns true if the given epic id references an epic that has at least one
  // PSP element defined. Epics with no epic_id (null) are not affected by the
  // PSP requirement.
  const epicHasPspElement = useCallback((epicId: string | null | undefined): boolean => {
    if (!epicId) return true; // No epic defined → no PSP requirement
    const epic = epics.find(e => e.id === epicId);
    if (!epic) return true; // Unknown epic → don't block
    return Array.isArray(epic.psp_elements) && epic.psp_elements.length > 0;
  }, [epics]);

  // Returns the list of PSP elements defined for the given epic (empty when none
  // or when the epic is unknown / not set).
  const getEpicPspElements = useCallback((epicId: string | null | undefined): string[] => {
    if (!epicId) return [];
    const epic = epics.find(e => e.id === epicId);
    if (!epic || !Array.isArray(epic.psp_elements)) return [];
    return epic.psp_elements;
  }, [epics]);

  // Stable key identifying a Sachmittel row across years. Must match the key used
  // in processCostPlanData so that saved PSP assignments line up with rows.
  const getRowKey = useCallback((row: {
    project_id: string;
    cost_category: string;
    epic_id: string | null;
    supplier: string | null;
    subject: string;
  }): string => {
    return `${row.project_id}-${row.cost_category}-${row.epic_id || 'none'}-${row.supplier || 'none'}-${row.subject || 'none'}`;
  }, []);

  // Describes how the PSP cell of a given row should behave/render.
  //   visible:   the PSP field should be shown at all (epic has >= 1 PSP element)
  //   value:     the currently effective PSP element for the row ('' when none)
  //   options:   the selectable PSP elements
  //   needsChoice: true when the epic exposes multiple PSP elements but none is
  //               explicitly chosen yet → cell must be highlighted red.
  const getRowPspState = useCallback((row: {
    project_id: string;
    cost_category: string;
    epic_id: string | null;
    supplier: string | null;
    subject: string;
  }): { visible: boolean; value: string; options: string[]; needsChoice: boolean } => {
    const options = getEpicPspElements(row.epic_id);
    if (options.length === 0) {
      // No PSP element on the epic → field not shown at all.
      return { visible: false, value: "", options, needsChoice: false };
    }
    const rowKey = getRowKey(row);
    const stored = pspAssignments[rowKey];
    if (options.length === 1) {
      // Exactly one PSP → auto-prefill with that element.
      return { visible: true, value: options[0], options, needsChoice: false };
    }
    // Multiple PSPs → require an explicit, valid choice.
    const effective = stored && options.includes(stored) ? stored : "";
    return {
      visible: true,
      value: effective,
      options,
      needsChoice: effective === "",
    };
  }, [getEpicPspElements, getRowKey, pspAssignments]);

  // Persists (or clears) the PSP assignment for a row and updates local state.
  const savePspAssignment = useCallback(async (rowKey: string, pspElement: string | null) => {
    // Optimistic local update
    setPspAssignments(prev => {
      const next = { ...prev };
      if (pspElement && pspElement.trim().length > 0) {
        next[rowKey] = pspElement;
      } else {
        delete next[rowKey];
      }
      return next;
    });
    try {
      await fetch("/api/sachmittel-psp-assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          row_key: rowKey,
          program_id: selectedProgram || null,
          psp_element: pspElement,
        }),
      });
    } catch (error) {
      console.error("Failed to save PSP assignment:", error);
      toast.error("PSP-Zuordnung konnte nicht gespeichert werden");
    }
  }, [selectedProgram]);

  // Returns true if the row already has at least one accrued or invoiced value > 0.
  const rowHasAccruedOrInvoiced = useCallback((row: CostPlanRow): boolean => {
    const hasAccrued = Object.values(row.monthly_values_accrued || {}).some(md => md.value > 0);
    const hasInvoiced = Object.values(row.monthly_values_invoiced || {}).some(md => md.value > 0);
    return hasAccrued || hasInvoiced;
  }, []);

  // For the Abgrenzung/Rechnung tabs: monthly CHF input fields must be blocked
  // when the row's epic has no PSP element. Planung remains editable.
  const isRowPspBlocked = useCallback((row: CostPlanRow): boolean => {
    if (activeTab === 'planned') return false;
    return !!row.epic_id && !epicHasPspElement(row.epic_id);
  }, [activeTab, epicHasPspElement]);

  const getRowTotal = (row: CostPlanRow) => {
    if (selectedMonth) {
      // Sum across all selected years for the selected month
      let total = 0;
      selectedYears.forEach(year => {
        const monthKey = `${year}-${parseInt(selectedMonth)}`;
        total += getForecastValueForMonth(row, monthKey);
      });
      return total;
    }
    // Alle Monate: Forecast pro Monat aufsummieren
    const allMonthKeys = new Set<string>();
    Object.keys(row.monthly_values_planned).forEach(k => allMonthKeys.add(k));
    Object.keys(row.monthly_values_accrued).forEach(k => allMonthKeys.add(k));
    Object.keys(row.monthly_values_invoiced).forEach(k => allMonthKeys.add(k));
    let total = 0;
    allMonthKeys.forEach(monthKey => {
      // Only include months from selected years
      const [yearStr] = monthKey.split('-');
      const year = parseInt(yearStr);
      if (selectedYears.includes(year)) {
        total += getForecastValueForMonth(row, monthKey);
      }
    });
    return total;
  };

  const getRowTotalClass = (total: number, contractValue: number) => {
    if (!contractValue || contractValue === 0 || total === contractValue) return "";
    return total > contractValue ? "text-red-600 font-bold" : "text-green-600 font-bold";
  };

  const handleAddNewRow = async (newRowData: Omit<CostPlanRow, "monthly_values_planned" | "monthly_values_accrued" | "monthly_values_invoiced" | "isNew" | "is_active" | "year">) => {
    try {
      // If supplier is provided and it's a new supplier (not in the list), create it
      if (newRowData.supplier && newRowData.supplier.trim()) {
        const supplierExists = suppliers.some(
          (s) => s.name.toLowerCase() === newRowData.supplier!.toLowerCase().trim()
        );

        if (!supplierExists) {
          // Create new supplier
          try {
            const newSupplier = await fetchAPI<SupplierDTO>(
              "/api/suppliers",
              SupplierDTOArraySchema.element,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: newRowData.supplier.trim() }),
              }
            );

            // Add to local suppliers list
            setSuppliers((prev) => [...prev, newSupplier]);
            toast.success(`Neuer Lieferant "${newSupplier.name}" wurde erstellt`);
          } catch (error) {
            console.error("Error creating supplier:", error);
            toast.error("Fehler beim Erstellen des Lieferanten");
            // Continue anyway - we'll store the supplier name as a string
          }
        }
      }

      // Neue Zeile wird erstellt - das erste ausgewählte Jahr wird als Default verwendet
      const targetYear = selectedYears.length > 0 ? selectedYears[0] : new Date().getFullYear();
      const tempKey = `${newRowData.project_id}-${newRowData.cost_category}-${newRowData.epic_id || 'none'}-${newRowData.supplier || 'none'}-${newRowData.subject || 'none'}-${Date.now()}`;
      setCostPlanData(prev => ({
        ...prev,
        [tempKey]: {
          ...newRowData,
          monthly_values_planned: {},
          monthly_values_accrued: {},
          monthly_values_invoiced: {},
          is_active: true,
          isNew: true,
          year: targetYear,
        }
      }));
      setHasUserModifications(true);
      setShowNewRowForm(false);
      toast.success("Neue Sachkostenposition hinzugefügt");
    } catch (error) {
      console.error("Error adding new row:", error);
      toast.error("Fehler beim Hinzufügen der Position");
    }
  };

  const handleCopyRow = async (key: string) => {
    const row = costPlanData[key];
    if (!row) return;
    
    // Add "(Kopie)" suffix to subject for the duplicated row
    const copiedSubject = row.subject 
      ? `${row.subject} (Kopie)` 
      : "(Kopie)";
    
    // Deep-copy planned values only, no accrued/invoiced
    const copiedPlanned: Record<string, MonthlyValue> = {};
    Object.entries(row.monthly_values_planned).forEach(([mk, mv]) => {
      copiedPlanned[mk] = { ...mv };
    });

    // Prepare data for database save
    const plansToSave: Partial<CostPlanDTO>[] = [];
    
    // Add all planned values (including those with value = 0, to preserve structure)
    for (const [monthKey, monthValueData] of Object.entries(copiedPlanned)) {
      const [year, month] = monthKey.split('-').map(Number);
      plansToSave.push({
        program_id: selectedProgram,
        project_id: row.project_id,
        cost_category: row.cost_category,
        epic_id: row.epic_id === 'none' ? null : row.epic_id,
        supplier: row.supplier === 'none' ? null : row.supplier,
        subject: copiedSubject,
        comment: row.comment,
        contract_value: row.contract_value,
        amount: monthValueData.value,
        period_type: 'month',
        month: month,
        year: year,
        status: 'planned',
        is_investment_cost: row.is_investment_cost,
        is_active: true,
      });
    }
    
    // If no planned values at all, create a placeholder entry with amount 0
    // This ensures the row persists even without monthly values
    if (plansToSave.length === 0) {
      const defaultYear = row.year || (selectedYears.length > 0 ? selectedYears[0] : new Date().getFullYear());
      plansToSave.push({
        program_id: selectedProgram,
        project_id: row.project_id,
        cost_category: row.cost_category,
        epic_id: row.epic_id === 'none' ? null : row.epic_id,
        supplier: row.supplier === 'none' ? null : row.supplier,
        subject: copiedSubject,
        comment: row.comment,
        contract_value: row.contract_value,
        amount: 0,
        period_type: 'month',
        month: 1,
        year: defaultYear,
        status: 'planned',
        is_investment_cost: row.is_investment_cost,
        is_active: true,
      });
    }

    try {
      // Use append_only mode to prevent deletion of existing entries
      const response = await fetch("/api/cost-plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plans: plansToSave, append_only: true }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || response.statusText);
      }

      toast.success("Zeile wurde dupliziert (nur Planwerte)");
      
      // Reload data to ensure consistency
      await loadProgramData();
    } catch (error) {
      console.error("Failed to save duplicated row:", error);
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      toast.error(`Fehler beim Duplizieren: ${errorMessage}`);
    }
  };

  const handleEditRow = (key: string) => {
    setEditingRowKey(key);
    setShowNewRowForm(false);
  };

  const handleEditRowSubmit = async (data: {
    project_id: string;
    cost_category: string;
    epic_id: string | null;
    supplier: string | null;
    subject: string;
    comment: string;
    contract_value: number;
    is_investment_cost: boolean;
  }) => {
    if (!editingRowKey) return;

    // Block epic assignment/switch when the selected epic has no PSP element
    // but the row already has accrued or invoiced values. Only relevant when the
    // epic is actually being assigned or changed.
    const existingRowForCheck = costPlanData[editingRowKey];
    const newEpicId = data.epic_id || null;
    const epicChanged = !!existingRowForCheck && (existingRowForCheck.epic_id || null) !== newEpicId;
    if (
      existingRowForCheck &&
      epicChanged &&
      newEpicId &&
      !epicHasPspElement(newEpicId) &&
      rowHasAccruedOrInvoiced(existingRowForCheck)
    ) {
      setPspBlockDialogOpen(true);
      return;
    }

    // Handle new supplier creation same as in handleAddNewRow
    if (data.supplier && data.supplier.trim()) {
      const supplierExists = suppliers.some(
        (s) => s.name.toLowerCase() === data.supplier!.toLowerCase().trim()
      );
      if (!supplierExists) {
        try {
          const newSupplier = await fetchAPI<SupplierDTO>(
            "/api/suppliers",
            SupplierDTOArraySchema.element,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ name: data.supplier.trim() }),
            }
          );
          setSuppliers((prev) => [...prev, newSupplier]);
          toast.success(`Neuer Lieferant "${newSupplier.name}" wurde erstellt`);
        } catch (error) {
          console.error("Error creating supplier:", error);
        }
      }
    }

    // Get existing row data
    const existing = costPlanData[editingRowKey];
    if (!existing) {
      setEditingRowKey(null);
      return;
    }

    // Update local state first
    const updatedRow: CostPlanRow = {
      ...existing,
      project_id: data.project_id,
      cost_category: data.cost_category,
      epic_id: data.epic_id || null,
      supplier: data.supplier || null,
      subject: data.subject,
      comment: data.comment,
      contract_value: data.contract_value,
      is_investment_cost: data.is_investment_cost,
    };

    setCostPlanData(prev => ({
      ...prev,
      [editingRowKey]: updatedRow
    }));
    setHasUserModifications(true);

    // Migrate the PSP-Element assignment when the row identity changes. The row
    // key is derived from project / cost_category / epic / supplier / subject, so
    // editing any of those produces a new key. We carry over the previously
    // stored PSP element only when it is still valid for the (possibly changed)
    // epic and the epic actually exposes multiple PSP elements.
    const oldRowKey = editingRowKey;
    const newRowKey = getRowKey({
      project_id: updatedRow.project_id,
      cost_category: updatedRow.cost_category,
      epic_id: updatedRow.epic_id,
      supplier: updatedRow.supplier,
      subject: updatedRow.subject,
    });
    if (oldRowKey !== newRowKey) {
      const previousPsp = pspAssignments[oldRowKey];
      const newEpicPspElements = getEpicPspElements(updatedRow.epic_id);
      // Remove the stale assignment under the old key.
      await savePspAssignment(oldRowKey, null);
      // Re-attach under the new key only when meaningful (multiple options and
      // the old value is still valid).
      if (
        previousPsp &&
        newEpicPspElements.length > 1 &&
        newEpicPspElements.includes(previousPsp)
      ) {
        await savePspAssignment(newRowKey, previousPsp);
      }
    }

    // Save to database immediately
    try {
      const plansToSave: Partial<CostPlanDTO>[] = [];
      let hasAnyEntries = false;
      
      // Add all monthly entries (including those with value = 0 to preserve structure)
      const addMonthlyEntries = (
        monthlyValues: Record<string, MonthlyValue>,
        status: CostPlanTabStatus
      ) => {
        for (const [monthKey, monthValueData] of Object.entries(monthlyValues)) {
          const [year, month] = monthKey.split('-').map(Number);
          hasAnyEntries = true;
          plansToSave.push({
            program_id: selectedProgram,
            project_id: updatedRow.project_id,
            cost_category: updatedRow.cost_category,
            epic_id: updatedRow.epic_id === 'none' ? null : updatedRow.epic_id,
            supplier: updatedRow.supplier === 'none' ? null : updatedRow.supplier,
            subject: updatedRow.subject,
            comment: updatedRow.comment,
            contract_value: updatedRow.contract_value,
            amount: monthValueData.value,
            period_type: 'month',
            month: month,
            year: year,
            status: status,
            is_investment_cost: updatedRow.is_investment_cost,
            is_active: updatedRow.is_active,
          });
        }
      };

      addMonthlyEntries(updatedRow.monthly_values_planned, 'planned');
      addMonthlyEntries(updatedRow.monthly_values_accrued, 'accrued');
      addMonthlyEntries(updatedRow.monthly_values_invoiced, 'invoiced');
      
      // If row has no monthly values at all, create a placeholder entry with amount 0
      // This ensures the row persists even without monthly values
      if (!hasAnyEntries) {
        const defaultYear = updatedRow.year || (selectedYears.length > 0 ? selectedYears[0] : new Date().getFullYear());
        plansToSave.push({
          program_id: selectedProgram,
          project_id: updatedRow.project_id,
          cost_category: updatedRow.cost_category,
          epic_id: updatedRow.epic_id === 'none' ? null : updatedRow.epic_id,
          supplier: updatedRow.supplier === 'none' ? null : updatedRow.supplier,
          subject: updatedRow.subject,
          comment: updatedRow.comment,
          contract_value: updatedRow.contract_value,
          amount: 0,
          period_type: 'month',
          month: 1,
          year: defaultYear,
          status: 'planned',
          is_investment_cost: updatedRow.is_investment_cost,
          is_active: updatedRow.is_active,
        });
      }

      // First, delete existing entries for this specific row (based on original values)
      // to avoid duplicates when updating
      // Include subject to ensure only this specific row is deleted
      await fetch("/api/cost-plans", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          program_id: selectedProgram,
          project_id: existing.project_id,
          cost_category: existing.cost_category,
          epic_id: existing.epic_id,
          supplier: existing.supplier,
          subject: existing.subject,
        }),
      });

      // Use append_only mode to prevent deletion of other entries
      const response = await fetch("/api/cost-plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plans: plansToSave, append_only: true }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || response.statusText);
      }

      setEditingRowKey(null);
      toast.success("Position wurde gespeichert");
      
      // Reload data to ensure consistency
      await loadProgramData();
    } catch (error) {
      console.error("Failed to save cost plan:", error);
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      toast.error(`Fehler beim Speichern: ${errorMessage}`);
    }
  };

  /**
   * Speichert alle Änderungen in der Tabelle (Tabellenebene).
   * Wichtig: Filter dienen nur der Ansicht - gespeichert werden ALLE Tabellenzeilen,
   * unabhängig davon, ob sie aktuell durch Filter sichtbar sind oder nicht.
   * 
   * Speichert alle drei Status-Typen (planned, accrued, invoiced) separat.
   * 
   * Bei mehreren ausgewählten Jahren: Jedes Jahr wird separat gespeichert,
   * damit die API korrekt die bestehenden Einträge pro Jahr löschen kann.
   * 
   * WICHTIG: Zeilen ohne Monatswerte werden mit einem Placeholder-Eintrag (amount=0) gespeichert,
   * damit sie nicht verschwinden.
   */
  const handleSave = async () => {
    // Sammle alle Pläne, gruppiert nach Jahr
    const plansByYear: Record<number, Partial<CostPlanDTO>[]> = {};
    
    // Track which rows have entries (to add placeholders for rows without entries)
    const rowsWithEntries: Set<string> = new Set();
    
    const addMonthlyEntries = (
      rowKey: string,
      planData: CostPlanRow,
      monthlyValues: Record<string, MonthlyValue>,
      status: CostPlanTabStatus
    ) => {
      for (const [monthKey, monthValueData] of Object.entries(monthlyValues)) {
        const [year, month] = monthKey.split('-').map(Number);
        // Include all entries (even with value = 0) to preserve structure
        if (!plansByYear[year]) {
          plansByYear[year] = [];
        }
        plansByYear[year].push({
          program_id: selectedProgram,
          project_id: planData.project_id,
          cost_category: planData.cost_category,
          epic_id: planData.epic_id === 'none' ? null : planData.epic_id,
          supplier: planData.supplier === 'none' ? null : planData.supplier,
          subject: planData.subject,
          comment: planData.comment,
          contract_value: planData.contract_value,
          amount: monthValueData.value,
          period_type: 'month',
          month: month,
          year: year,
          status: status,
          is_investment_cost: planData.is_investment_cost,
          is_active: planData.is_active,
        });
        rowsWithEntries.add(rowKey);
      }
    };

    for (const [rowKey, planData] of Object.entries(costPlanData)) {
      // Add all monthly entries from all three maps
      addMonthlyEntries(rowKey, planData, planData.monthly_values_planned, 'planned');
      addMonthlyEntries(rowKey, planData, planData.monthly_values_accrued, 'accrued');
      addMonthlyEntries(rowKey, planData, planData.monthly_values_invoiced, 'invoiced');
      
      // If this row has no monthly entries at all, create a placeholder
      // This ensures rows without monthly values don't disappear
      if (!rowsWithEntries.has(rowKey)) {
        const defaultYear = planData.year || (selectedYears.length > 0 ? selectedYears[0] : new Date().getFullYear());
        
        if (!plansByYear[defaultYear]) {
          plansByYear[defaultYear] = [];
        }
        plansByYear[defaultYear].push({
          program_id: selectedProgram,
          project_id: planData.project_id,
          cost_category: planData.cost_category,
          epic_id: planData.epic_id === 'none' ? null : planData.epic_id,
          supplier: planData.supplier === 'none' ? null : planData.supplier,
          subject: planData.subject,
          comment: planData.comment,
          contract_value: planData.contract_value,
          amount: 0,
          period_type: 'month',
          month: 1,
          year: defaultYear,
          status: 'planned',
          is_investment_cost: planData.is_investment_cost,
          is_active: planData.is_active,
        });
      }
    }

    const years = Object.keys(plansByYear).map(Number);
    
    if (years.length === 0) {
      toast.info("Keine Änderungen in der Tabelle zum Speichern gefunden.");
      return;
    }

    try {
      // Speichere jedes Jahr separat, damit die API korrekt die bestehenden
      // Einträge pro Jahr löschen und ersetzen kann
      for (const year of years) {
        const plansForYear = plansByYear[year];
        if (plansForYear.length === 0) continue;

        const response = await fetch("/api/cost-plans", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(plansForYear),
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(`Failed to save cost plans for year ${year}: ${errorData.error || response.statusText}`);
        }
      }

      toast.success(`Alle Tabellenänderungen wurden erfolgreich gespeichert! (${years.length} Jahr${years.length > 1 ? 'e' : ''})`);
      setDeletedRows(new Set());
      await loadProgramData();
    } catch (error) {
      console.error("Failed to save cost plans:", error);
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      toast.error(`Fehler beim Speichern: ${errorMessage}`);
    }
  };

  if (isLoading) {
    return (
      
        <div className="min-h-screen gradient-bg p-6">
          <div className="max-w-7xl mx-auto">
            <Skeleton className="h-12 w-64 mb-8" />
            <Skeleton className="h-96 w-full" />
          </div>
        </div>
      
    );
  }

  const selectedProgramData = programs.find(p => p.id === selectedProgram);
  const monthColumns = getMonthColumns();

  let totalForecastProgram = 0;
  let totalIstProgram = 0;
  let totalPlanProgram = 0;

  Object.values(filteredCostPlanData).forEach(row => {
    // Alle Monat-Keys sammeln
    const allMonthKeys = new Set<string>();
    Object.keys(row.monthly_values_planned).forEach(k => allMonthKeys.add(k));
    Object.keys(row.monthly_values_accrued).forEach(k => allMonthKeys.add(k));
    Object.keys(row.monthly_values_invoiced).forEach(k => allMonthKeys.add(k));

    allMonthKeys.forEach(monthKey => {
      if (selectedMonth) {
        const [, monthStr] = monthKey.split('-');
        if (monthStr !== selectedMonth) return;
      }

      const plannedVal = row.monthly_values_planned[monthKey]?.value || 0;
      const accruedVal = row.monthly_values_accrued[monthKey]?.value || 0;
      const invoicedVal = row.monthly_values_invoiced[monthKey]?.value || 0;

      // Total Plan: Nur Planwerte, die NICHT durch Abgrenzung oder Rechnung überschrieben sind
      if (invoicedVal <= 0 && accruedVal <= 0) {
        totalPlanProgram += plannedVal;
      }

      // Total Ist: Rechnung hat Vorrang vor Abgrenzung; Planwert wird nicht einbezogen
      if (invoicedVal > 0) {
        totalIstProgram += invoicedVal;
      } else if (accruedVal > 0) {
        totalIstProgram += accruedVal;
      }

      // Total Forecast: Total Plan + Total Ist (Summe beider obigen Werte)
      if (invoicedVal > 0) {
        totalForecastProgram += invoicedVal;
      } else if (accruedVal > 0) {
        totalForecastProgram += accruedVal;
      } else {
        totalForecastProgram += plannedVal;
      }
    });
  });

  return (
    <TooltipProvider delayDuration={300}>
      <div className="min-h-screen gradient-bg p-6">
        <div className="max-w-screen-2xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 mb-2">Sachmittelplanung</h1>
          </div>
          {/* Buttons in Tabellen-Header verschoben */}
        </div>

        {/* Filter Section */}
        <Card className="glass-effect mb-6">
          <CardHeader>
            {/* Titel entfernt */}
          </CardHeader>
          <CardContent>
            <div className="grid md:grid-cols-4 gap-4">
              <div className="space-y-2">
                <Label htmlFor="program-select">Programm *</Label>
                <Select 
                  value={selectedProgram} 
                  onValueChange={handleProgramChange}
                  disabled={isProgramLocked}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Programm auswählen" />
                  </SelectTrigger>
                  <SelectContent>
                    {programs.map(program => (
                      <SelectItem key={program.id} value={program.id!}>
                        {program.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="project-filter">Projekt</Label>
                <Select
                  value={selectedProjects.length === 1 ? selectedProjects[0] : "__all__"}
                  onValueChange={(value) => setSelectedProjects(value === "__all__" ? [] : [value])}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Alle Projekte" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">Alle Projekte</SelectItem>
                    {activeProjects.map(project => (
                      <SelectItem key={project.id} value={project.id!}>
                        {project.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selectedProjects.length > 0 && (
                  <p className="text-xs text-blue-600">
                    Gefiltert nach: {projects.find(p => p.id === selectedProjects[0])?.name}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="year-filter">
                  Jahr{" "}
                  <span className="text-xs text-gray-500">
                    ({selectedYears.length}/{getAvailableYears().length})
                  </span>
                </Label>
                <Popover open={yearPopoverOpen} onOpenChange={setYearPopoverOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      aria-expanded={yearPopoverOpen}
                      className="w-full justify-between text-left font-normal h-9"
                    >
                      <span className="truncate">
                        {(() => {
                          const availableYears = getAvailableYears();
                          if (selectedYears.length === 0) return "Keine Auswahl";
                          if (selectedYears.length === availableYears.length) return "Alle Jahre";
                          if (selectedYears.length === 1) return String(selectedYears[0]);
                          return `${selectedYears.length} Jahre`;
                        })()}
                      </span>
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[200px] p-0" align="start">
                    <div className="p-2 border-b">
                      <button
                        type="button"
                        className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-gray-100 transition-colors"
                        onClick={() => {
                          const availableYears = getAvailableYears();
                          if (selectedYears.length === availableYears.length) {
                            // Wenn alle ausgewählt sind, nur das aktuelle Jahr behalten
                            setSelectedYears([new Date().getFullYear()]);
                          } else {
                            setSelectedYears(availableYears);
                          }
                        }}
                      >
                        <Checkbox
                          checked={selectedYears.length === getAvailableYears().length}
                          className="pointer-events-none"
                        />
                        <span className="font-medium">Alle Jahre auswählen</span>
                        {selectedYears.length === getAvailableYears().length && (
                          <Check className="ml-auto h-4 w-4 text-primary" />
                        )}
                      </button>
                    </div>
                    <div className="max-h-[300px] overflow-y-auto p-1">
                      {getAvailableYears().map((year) => {
                        const isSelected = selectedYears.includes(year);
                        const isCurrentYear = year === new Date().getFullYear();
                        return (
                          <button
                            type="button"
                            key={year}
                            className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-gray-100 transition-colors"
                            onClick={() => {
                              setSelectedYears(prev => {
                                if (prev.includes(year)) {
                                  // Mindestens ein Jahr muss ausgewählt bleiben
                                  if (prev.length === 1) return prev;
                                  return prev.filter(y => y !== year);
                                }
                                return [...prev, year].sort((a, b) => a - b);
                              });
                            }}
                          >
                            <Checkbox
                              checked={isSelected}
                              className="pointer-events-none"
                            />
                            <span className="truncate">
                              {year}
                              {isCurrentYear && (
                                <span className="text-xs text-gray-500 ml-1">(aktuell)</span>
                              )}
                            </span>
                            {isSelected && (
                              <Check className="ml-auto h-4 w-4 text-primary" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                    {selectedYears.length > 0 && (
                      <div className="p-2 border-t text-xs text-gray-500 text-center">
                        {selectedYears.length} von {getAvailableYears().length} ausgewählt
                      </div>
                    )}
                  </PopoverContent>
                </Popover>
              </div>

              <div className="space-y-2">
                <Label htmlFor="month-filter">Monat</Label>
                <Select value={selectedMonth || "__all__"} onValueChange={(value) => setSelectedMonth(value === "__all__" ? "" : value)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Ganzes Jahr" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">Ganzes Jahr</SelectItem>
                    {Array.from({ length: 12 }, (_, i) => i + 1).map(month => (
                      <SelectItem key={month} value={String(month)}>
                        {new Date(2024, month - 1, 1).toLocaleDateString('de-DE', { month: 'long' })}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Summary Dashboard */}
        {selectedProgramData && (
          <Card className="glass-effect mb-6">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calculator className="w-5 h-5" />
                Kostenübersicht ({selectedYears.length === 1 ? selectedYears[0] : `${selectedYears.length} Jahre`})
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="flex flex-col p-4 border rounded-lg bg-gray-50">
                  <span className="text-sm text-gray-500 whitespace-nowrap">Total Forecast (Ist- und Planwerte)</span>
                  <span className="text-2xl font-bold text-blue-600 whitespace-nowrap">{`CHF ${totalForecastProgram.toLocaleString('de-CH')}`}</span>
                </div>
                <div className="flex flex-col p-4 border rounded-lg bg-gray-50">
                  <span className="text-sm text-gray-500 whitespace-nowrap">Total Ist (Abgrenzungen und Rechnungsbeträge)</span>
                  <span className="text-2xl font-bold text-green-600 whitespace-nowrap">{`CHF ${totalIstProgram.toLocaleString('de-CH')}`}</span>
                </div>
                <div className="flex flex-col p-4 border rounded-lg bg-gray-50">
                  <span className="text-sm text-gray-500 whitespace-nowrap">Total Plan</span>
                  <span className="text-2xl font-bold text-gray-800 whitespace-nowrap">{`CHF ${totalPlanProgram.toLocaleString('de-CH')}`}</span>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* New Row Form */}
        {showNewRowForm && (
          <Card className="glass-effect mb-6">
            <CardHeader>
              <CardTitle>Neue Sachkostenposition erfassen</CardTitle>
            </CardHeader>
            <CardContent>
              <NewCostRowForm
                projects={projects.filter(p => selectedProjects.length === 0 || selectedProjects.includes(p.id!))}
                epics={epics}
                costCategories={costCategories}
                costCategoryTree={costCategoryTree}
                suppliers={suppliers}
                onSubmit={handleAddNewRow}
                onCancel={() => setShowNewRowForm(false)}
              />
            </CardContent>
          </Card>
        )}

        {/* Edit Row Form */}
        {editingRowKey && costPlanData[editingRowKey] && (
          <Card className="glass-effect mb-6 border-blue-300">
            <CardHeader>
              <CardTitle>Sachkostenposition bearbeiten</CardTitle>
            </CardHeader>
            <CardContent>
              <NewCostRowForm
                projects={projects}
                epics={epics}
                costCategories={costCategories}
                costCategoryTree={costCategoryTree}
                suppliers={suppliers}
                onSubmit={handleEditRowSubmit}
                onCancel={() => setEditingRowKey(null)}
                editMode
                disableEpicRemoval={rowHasAccruedOrInvoiced(costPlanData[editingRowKey])}
                initialPspElement={pspAssignments[editingRowKey] || ""}
                onPspElementChange={(psp) => savePspAssignment(editingRowKey, psp)}
                initialData={{
                  project_id: costPlanData[editingRowKey].project_id,
                  cost_category: costPlanData[editingRowKey].cost_category,
                  epic_id: costPlanData[editingRowKey].epic_id || "",
                  supplier: costPlanData[editingRowKey].supplier || "",
                  subject: costPlanData[editingRowKey].subject || "",
                  comment: costPlanData[editingRowKey].comment || "",
                  contract_value: costPlanData[editingRowKey].contract_value || 0,
                  is_investment_cost: costPlanData[editingRowKey].is_investment_cost || false,
                }}
              />
            </CardContent>
          </Card>
        )}

        {/* Cost Plan Table */}
        {selectedProgramData && (
          <>
          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as CostPlanTabStatus)} className="w-full mb-4">
            <TabsList className="w-full grid grid-cols-3 h-11">
              <TabsTrigger value="planned" className="w-full text-base py-2">Planung</TabsTrigger>
              <TabsTrigger value="accrued" className="w-full text-base py-2" disabled={!canReadAbgrenzung}>Abgrenzung</TabsTrigger>
              <TabsTrigger value="invoiced" className="w-full text-base py-2" disabled={!canReadRechnung}>Rechnung</TabsTrigger>
            </TabsList>
          </Tabs>
          <Card className="glass-effect">
            <CardHeader>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <CardTitle className="flex items-center gap-2">
                    <Calculator className="w-5 h-5 text-green-600" />
                    Sachkostenplanung
                    {selectedProjects.length > 0 && (
                      <Badge variant="outline" className="ml-2">
                        Gefiltert nach Projekt
                      </Badge>
                    )}
                  </CardTitle>
                  {(() => {
                    const hiddenCount = Object.values(filteredCostPlanData).filter(r => !r.is_active).length;
                    if (hiddenCount === 0) return null;
                    return (
                      <div className="flex items-center gap-2">
                        <Switch
                          id="show-hidden"
                          checked={showHiddenRows}
                          onCheckedChange={setShowHiddenRows}
                        />
                        <Label htmlFor="show-hidden" className="text-sm text-gray-600 cursor-pointer whitespace-nowrap">
                          Ausgeblendete anzeigen ({hiddenCount})
                        </Label>
                      </div>
                    );
                  })()}
                </div>
                <div className="flex gap-2">
                  <Button onClick={() => { setEditingRowKey(null); setShowNewRowForm(true); }} variant="outline" disabled={!canWriteSachmittel}>
                    <Plus className="w-4 h-4 mr-2" />
                    Neue Position
                  </Button>
                  {Object.keys(filteredCostPlanData).length > 0 && (
                    <Button 
                      onClick={handleSave} 
                      disabled={!canWriteSachmittel}
                      className="bg-gradient-to-r from-green-600 to-green-700 hover:from-green-700 hover:to-green-800"
                    >
                      <Save className="w-4 h-4 mr-2" />
                      Speichern
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>
            <div className="px-6 pb-4">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input
                  placeholder="Suche nach Projekt, Kostenart, Epic, Lieferant, Sachmittel, Kommentar..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader className="bg-slate-50">
                    <TableRow>
                      {/* Fixierte Spalten: Aktionen / Projekt / Sachmittel / Kostenart / Lieferant */}
                      <TableHead className="sticky left-0 bg-slate-100 z-10 px-1 whitespace-nowrap text-center" style={{ width: '76px', minWidth: '76px', maxWidth: '76px' }}>Aktionen</TableHead>
                      <TableHead className="sticky bg-slate-100 z-10 px-1.5 whitespace-nowrap" style={{ left: '76px', width: '140px', minWidth: '140px' }}>Projekt</TableHead>
                      <TableHead className="sticky bg-slate-100 z-10 px-1.5 whitespace-nowrap" style={{ left: '216px', width: '160px', minWidth: '160px' }}>Sachmittel</TableHead>
                      <TableHead className="sticky bg-slate-100 z-10 px-1.5 whitespace-nowrap" style={{ left: '376px', width: '100px', minWidth: '100px' }}>Kostenart</TableHead>
                      <TableHead className="sticky bg-slate-100 z-10 px-1.5 shadow-[2px_0_0_rgba(15,23,42,0.10)]" style={{ left: '476px', width: '100px', minWidth: '100px' }}>Lieferant</TableHead>
                      {/* Nicht fixierte Spalten */}
                      <TableHead className="pl-4 pr-1.5 whitespace-nowrap" style={{ minWidth: '140px' }}>Epic</TableHead>
                      <TableHead className="px-1.5 whitespace-nowrap" style={{ minWidth: '160px' }}>PSP</TableHead>
                      <TableHead className="px-1.5 text-center whitespace-nowrap" style={{ minWidth: '100px' }}>Investition</TableHead>
                      <TableHead className="whitespace-nowrap" style={{ minWidth: '192px' }}>Kommentar</TableHead>
                      <TableHead className="whitespace-nowrap" style={{ minWidth: '140px' }}>Planungsreferenz</TableHead>
                      <TableHead className="whitespace-nowrap text-left" style={{ minWidth: '140px' }}>Total Forecast</TableHead>
                      {monthColumns.map(month => (
                        <TableHead key={`${month.year}-${month.month}`} className="text-center whitespace-nowrap" style={{ minWidth: '120px' }}>
                          {month.name} {month.year}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sortedCostPlanEntries.map(([key, row]) => {
                      const project = projects.find(p => p.id === row.project_id);
                      const epic = epics.find(e => e.id === row.epic_id);
                      const rowTotal = getRowTotal(row);
                      const rowTotalClass = getRowTotalClass(rowTotal, row.contract_value);
                      const isInactive = !row.is_active;

                      return (
                        <TableRow key={key} className={isInactive ? "opacity-50 bg-gray-50" : ""}>
                          {/* Fixierte Zellen: Aktionen / Projekt / Sachmittel / Kostenart / Lieferant */}
                          <TableCell className="sticky left-0 z-10 px-1 py-1" style={{ width: '76px', minWidth: '76px', maxWidth: '76px', backgroundColor: isInactive ? '#f9fafb' : 'white' }}>
                            <div className="flex items-center gap-0.5">
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button variant="ghost" size="icon" className="h-7 w-7" title="Weitere Aktionen" disabled={!canWriteSachmittel}>
                                    <MoreVertical className="w-4 h-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="start">
                                  <DropdownMenuItem onClick={() => handleCopyRow(key)} disabled={isInactive || !canWriteSachmittel}>
                                    <Copy className="w-4 h-4 mr-2 text-blue-600" />
                                    <span className="text-blue-600">Duplizieren</span>
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => handleToggleRowActive(key)} disabled={!canWriteSachmittel}>
                                    {isInactive ? (
                                      <>
                                        <Eye className="w-4 h-4 mr-2 text-green-600" />
                                        <span className="text-green-600">Einblenden</span>
                                      </>
                                    ) : (
                                      <>
                                        <EyeOff className="w-4 h-4 mr-2 text-orange-600" />
                                        <span className="text-orange-600">Ausblenden</span>
                                      </>
                                    )}
                                  </DropdownMenuItem>
                                  <DropdownMenuItem className="text-red-600" onClick={() => handleDeleteRow(key)} disabled={!canWriteSachmittel}>
                                    <Trash2 className="w-4 h-4 mr-2" />
                                    Löschen
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 p-0 text-gray-500 hover:text-gray-700 hover:bg-gray-50"
                                title="Position bearbeiten"
                                onClick={() => handleEditRow(key)}
                                disabled={isInactive || !canWriteSachmittel}
                              >
                                <Edit className="w-4 h-4" />
                              </Button>
                            </div>
                          </TableCell>
                          <TableCell className="font-medium sticky z-10 px-1.5 whitespace-nowrap" style={{ left: '76px', width: '140px', minWidth: '140px', backgroundColor: isInactive ? '#f9fafb' : 'white' }}>
                            {project?.internal_id || project?.name || 'Unbekanntes Projekt'}
                          </TableCell>
                          <TableCell className="sticky z-10 px-1.5" style={{ left: '216px', width: '160px', minWidth: '160px', backgroundColor: isInactive ? '#f9fafb' : 'white' }}>
                            <Textarea
                              value={row.subject || ""}
                              onChange={(e) => handleValueChange(key, 'subject', e.target.value)}
                              placeholder="Sachmittel..."
                              className="w-36 h-15"
                              disabled={isInactive}
                            />
                          </TableCell>
                          <TableCell className="sticky z-10 px-1.5 whitespace-nowrap" style={{ left: '376px', width: '100px', minWidth: '100px', backgroundColor: isInactive ? '#f9fafb' : 'white' }}>{row.cost_category}</TableCell>
                          <TableCell className="sticky z-10 px-1.5 break-words shadow-[2px_0_0_rgba(15,23,42,0.10)]" style={{ left: '476px', width: '100px', minWidth: '100px', maxWidth: '120px', backgroundColor: isInactive ? '#f9fafb' : 'white' }}>{row.supplier || '-'}</TableCell>
                          {/* Nicht fixierte Zellen */}
                          <TableCell className="pl-4 pr-1.5 break-words" style={{ minWidth: '140px', maxWidth: '180px' }}>{epic?.name || '-'}</TableCell>
                          {(() => {
                            const pspState = getRowPspState(row);
                            if (!pspState.visible) {
                              // Epic has no PSP element → field not shown.
                              return (
                                <TableCell className="px-1.5 text-gray-400" style={{ minWidth: '160px' }}>
                                  -
                                </TableCell>
                              );
                            }
                            if (pspState.options.length === 1) {
                              // Exactly one PSP → shown, auto-prefilled, read-only.
                              return (
                                <TableCell className="px-1.5 break-words" style={{ minWidth: '160px', maxWidth: '200px' }}>
                                  {pspState.value}
                                </TableCell>
                              );
                            }
                            // Multiple PSPs → selectable dropdown. Red highlight while
                            // no valid choice is made (analogous to the empty
                            // Personalplanung-Kostenstelle field).
                            const cellHighlight = pspState.needsChoice ? "bg-red-100 border border-red-300 rounded" : "";
                            return (
                              <TableCell className="px-1.5" style={{ minWidth: '160px', maxWidth: '200px' }}>
                                <Select
                                  value={pspState.value || "__psp_placeholder__"}
                                  onValueChange={(value) => {
                                    const rowKey = getRowKey(row);
                                    if (value === "__psp_placeholder__") {
                                      savePspAssignment(rowKey, null);
                                    } else {
                                      savePspAssignment(rowKey, value);
                                    }
                                  }}
                                  disabled={isInactive || !canWriteSachmittel}
                                >
                                  <SelectTrigger className={`w-full ${cellHighlight}`}>
                                    <SelectValue>
                                      {pspState.value ? (
                                        pspState.value
                                      ) : (
                                        <span className="text-muted-foreground">PSP wählen</span>
                                      )}
                                    </SelectValue>
                                  </SelectTrigger>
                                  <SelectContent>
                                    {pspState.options.map((psp) => (
                                      <SelectItem key={psp} value={psp}>
                                        {psp}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </TableCell>
                            );
                          })()}
                          <TableCell className="px-1.5 text-center" style={{ minWidth: '100px' }}>
                            <span className={row.is_investment_cost ? "text-green-600 font-medium" : "text-gray-500"}>
                              {row.is_investment_cost ? "ja" : "nein"}
                            </span>
                          </TableCell>
                          <TableCell style={{ minWidth: '192px' }}>
                            <Textarea
                              value={row.comment || ""}
                              onChange={(e) => handleValueChange(key, 'comment', e.target.value)}
                              placeholder="Kommentar..."
                              className="w-44 h-15"
                              disabled={isInactive}
                            />
                          </TableCell>
                          <TableCell className="text-right" style={{ minWidth: '140px' }}>
                            <ChfInput
                              value={costPlanData[key]?.contract_value || 0}
                              onChange={(value) => handleValueChange(key, 'contract_value', value)}
                              placeholder="Vertragswert"
                              disabled={true}
                              className="w-28 text-right"
                            />
                          </TableCell>
                          <TableCell className={`text-left font-medium ${rowTotalClass}`} style={{ minWidth: '140px' }}>
                            <div className="flex items-center justify-start">
                              CHF {rowTotal.toLocaleString('de-CH')}
                              {rowTotal > row.contract_value && row.contract_value > 0 && (
                                <AlertCircle className="w-4 h-4 ml-1 text-red-600" />
                              )}
                            </div>
                          </TableCell>
                          {monthColumns.map(month => {
                            const monthKey = `${month.year}-${month.month}`;
                            const { displayValue, isLocked, bgClass, placeholder } = getCellDisplayInfo(row, monthKey);
                            const showPlaceholder = displayValue === 0 && placeholder !== '0';
                            // Block Abgrenzung/Rechnung inputs when the epic has no PSP element.
                            const pspBlocked = isRowPspBlocked(row);
                            const cellDisabled = isInactive || isLocked || pspBlocked;

                            const plannedVal = row.monthly_values_planned[monthKey]?.value || 0;
                            const accruedVal = row.monthly_values_accrued[monthKey]?.value || 0;
                            const invoicedVal = row.monthly_values_invoiced[monthKey]?.value || 0;
                            const hasTooltip = plannedVal > 0 || accruedVal > 0 || invoicedVal > 0;

                            const inputElement = (
                              <ChfInput
                                value={showPlaceholder ? null : displayValue}
                                onChange={(value) => updateMonthlyCell(key, month.year, month.month, value)}
                                readOnly={cellDisabled}
                                tabIndex={cellDisabled ? -1 : undefined}
                                placeholder={placeholder}
                                className={`w-28 text-right ${isInactive ? 'bg-gray-100 cursor-not-allowed' : pspBlocked ? 'bg-gray-100 text-gray-400 cursor-not-allowed' : bgClass} ${(isLocked || pspBlocked) ? 'cursor-not-allowed focus:ring-0' : ''}`}
                              />
                            );

                            return (
                              <TableCell key={`${month.year}-${month.month}`} className="p-1">
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <div>{inputElement}</div>
                                  </TooltipTrigger>
                                  {pspBlocked ? (
                                    <TooltipContent side="top" className="bg-gray-900 text-white px-3 py-2 max-w-xs">
                                      <span className="text-xs">
                                        Um Kosten abzugrenzen oder Rechnungsbeträge zu hinterlegen, muss dem Epic ein PSP-Element hinterlegt werden.
                                      </span>
                                    </TooltipContent>
                                  ) : hasTooltip && (
                                    <TooltipContent side="top" className="bg-gray-900 text-white px-3 py-2">
                                      <div className="flex flex-col gap-1 text-xs">
                                        {plannedVal > 0 && (
                                          <div className="flex items-center gap-2">
                                            <span className="w-2 h-2 rounded-full bg-white inline-block shrink-0" />
                                            <span>Planung: CHF {plannedVal.toLocaleString('de-CH')}</span>
                                          </div>
                                        )}
                                        {accruedVal > 0 && (
                                          <div className="flex items-center gap-2">
                                            <span className="w-2 h-2 rounded-full bg-yellow-400 inline-block shrink-0" />
                                            <span>Abgrenzung: CHF {accruedVal.toLocaleString('de-CH')}</span>
                                          </div>
                                        )}
                                        {invoicedVal > 0 && (
                                          <div className="flex items-center gap-2">
                                            <span className="w-2 h-2 rounded-full bg-blue-400 inline-block shrink-0" />
                                            <span>Rechnung: CHF {invoicedVal.toLocaleString('de-CH')}</span>
                                          </div>
                                        )}
                                      </div>
                                    </TooltipContent>
                                  )}
                                </Tooltip>
                              </TableCell>
                            );
                          })}
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
              {Object.keys(filteredCostPlanData).length === 0 && (
                <div className="p-8 text-center text-gray-500">
                  {selectedProjects.length > 0
                    ? `Keine Sachkostenpositionen für das ausgewählte Projekt gefunden.`
                    : `Noch keine Sachkostenpositionen erfasst. Fügen Sie eine neue Position hinzu.`
                  }
                </div>
              )}
            </CardContent>
          </Card>
          </>
        )}

        {/* Info Section */}
        <Card className="glass-effect mt-6 bg-blue-50 border-blue-200">
          <CardContent className="p-6">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-blue-600 mt-0.5" />
              <div>
                <h4 className="font-medium text-blue-900 mb-2">Hinweise</h4>

                {activeTab === 'planned' && (
                  <ul className="text-sm text-blue-700 space-y-1">
                    <li>• Sachkosten werden monatlich geplant. Die Kosten werden automatisch auf den letzten Arbeitstag des Monats gebucht.</li>
                    <li>• Planwerte können jederzeit erfasst und verändert werden.</li>
                    <li>• Abgrenzungen und Rechnungen werden in den Registern «Abgrenzung» bzw. «Rechnung» gepflegt.</li>
                    <li>• Sobald ein Abgrenzungs- oder Rechnungsbetrag hinterlegt ist, kann die Sachmittelposition (Zeile) nicht mehr gelöscht sondern nur noch ausgeblendet werden. Ausgeblendete Positionen werden weiterhin in der Kostenübersicht berücksichtigt.</li>
                    <li>• Im Forecast wird die Summe der hinterlegten Ist- (Abgrenzungen und Rechnung) und der Planwerte abgebildet.</li>
                    <li className="flex items-center flex-wrap gap-1 pt-1">
                      • Farbliche Kennzeichnung:
                      <span className="inline-flex items-center px-2 py-0.5 rounded border border-gray-300 bg-white text-black text-xs font-medium">Weiss = Plan</span>
                      <span className="inline-flex items-center px-2 py-0.5 rounded border border-yellow-300 bg-yellow-200 text-black text-xs font-medium">Gelb = Abgegrenzt</span>
                      <span className="inline-flex items-center px-2 py-0.5 rounded border border-blue-300 bg-blue-200 text-black text-xs font-medium">Blau = Fakturiert</span>
                    </li>
                  </ul>
                )}

                {activeTab === 'accrued' && (
                  <ul className="text-sm text-blue-700 space-y-1">
                    <li>• Im Rahmen des Monatsabschlusses werden die voraussichtlichen Istkosten monatlich abgegrenzt. Die Kosten werden automatisch auf den letzten Arbeitstag des Monats gebucht.</li>
                    <li>• Der abzugrenzende Monat wird über den Monatsfilter ausgewählt.</li>
                    <li>• Die abgegrenzten Kosten werden im Forecast als Istkosten berücksichtigt.</li>
                    <li>• Abgrenzungen können durch den verantwortlichen Projektleiter, das Controlling oder das PMO hinterlegt werden.</li>
                    <li>• Wenn ein Rechnungsbetrag für diesen Monat hinterlegt ist, kann die Abgrenzung nicht mehr angepasst werden.</li>
                  </ul>
                )}

                {activeTab === 'invoiced' && (
                  <ul className="text-sm text-blue-700 space-y-1">
                    <li>• Nach dem Eintreffen der Rechnung werden die effektiv in Rechnung gestellten bzw. bezahlten Kosten im System abgebildet.</li>
                    <li>• Rechnungsbeträge können nur durch das Controlling hinterlegt werden.</li>
                    <li>• Die hinterlegten Rechnungsbeträge werden im Forecast als Istkosten berücksichtigt.</li>
                  </ul>
                )}

              </div>
            </div>
          </CardContent>
        </Card>
      </div>
      </div>
      
      {deleteDialog}
      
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

      {/* PSP-Element fehlt: Epic-Wechsel blockiert */}
      <AlertDialog open={pspBlockDialogOpen} onOpenChange={setPspBlockDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-600" />
              Epic-Wechsel nicht möglich
            </AlertDialogTitle>
            <AlertDialogDescription>
              Das ausgewählte Epic enthält kein PSP-Element. Da für diesen Eintrag bereits Abgrenzungs- oder Rechnungswerte erfasst wurden, ist ein Wechsel nicht möglich. Bitte hinterlege zuerst ein PSP-Element oder entferne die bestehenden Werte.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setPspBlockDialogOpen(false)}>
              Verstanden
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </TooltipProvider>
  );
}

// Component for adding new cost rows
interface NewCostRowFormProps {
  projects: ProjectDTO[];
  epics: EpicDTO[];
  costCategories: string[];
  costCategoryTree: CostCategoryNode[];
  suppliers: SupplierDTO[];
  onSubmit: (data: any) => Promise<void>;
  onCancel: () => void;
  editMode?: boolean;
  /**
   * When true, the "Epic auswählen" option (which removes the epic assignment)
   * is hidden from the dropdown. Used in edit mode when the position already has
   * Abgrenzungs- oder Rechnungswerte, since removing the epic would break the
   * PSP-Verknüpfung.
   */
  disableEpicRemoval?: boolean;
  /**
   * The PSP element currently assigned to this row (edit mode). Only meaningful
   * when the selected epic exposes more than one PSP element.
   */
  initialPspElement?: string;
  /**
   * Called whenever the user changes the PSP element in the edit mask. The parent
   * persists the assignment. `null` clears the assignment.
   */
  onPspElementChange?: (pspElement: string | null) => void;
  initialData?: {
    project_id: string;
    cost_category: string;
    epic_id: string;
    supplier: string;
    subject: string;
    comment: string;
    contract_value: number;
    is_investment_cost: boolean;
  };
}

function NewCostRowForm({ projects, epics, costCategories, costCategoryTree, suppliers, onSubmit, onCancel, editMode, disableEpicRemoval, initialPspElement, onPspElementChange, initialData }: NewCostRowFormProps) {
  const [formData, setFormData] = useState({
    project_id: initialData?.project_id || "",
    cost_category: initialData?.cost_category || "",
    epic_id: initialData?.epic_id || "",
    supplier: initialData?.supplier || "",
    subject: initialData?.subject || "",
    comment: initialData?.comment || "",
    contract_value: initialData?.contract_value || 0,
    is_investment_cost: initialData?.is_investment_cost || false
  });

  // Local PSP-Element selection, driven by the currently selected epic.
  const [pspElement, setPspElement] = useState<string>(initialPspElement || "");

  // The PSP elements available for the currently selected epic.
  const selectedEpic = epics.find(e => e.id === formData.epic_id);
  const epicPspElements: string[] = Array.isArray(selectedEpic?.psp_elements)
    ? selectedEpic!.psp_elements!
    : [];

  // When the epic exposes exactly one PSP element, it is auto-prefilled and shown
  // read-only. When it exposes several, the user must pick one (empty → red).
  const pspVisible = epicPspElements.length > 0;
  const pspSingle = epicPspElements.length === 1;
  const effectivePsp = pspSingle
    ? epicPspElements[0]
    : (pspElement && epicPspElements.includes(pspElement) ? pspElement : "");
  const pspNeedsChoice = pspVisible && !pspSingle && effectivePsp === "";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Validate required fields
    if (!formData.subject || !formData.subject.trim()) {
      return; // HTML5 required will show error
    }
    await onSubmit({
      ...formData,
      contract_value: parseFloat(formData.contract_value.toString()) || 0,
      epic_id: formData.epic_id === 'none' ? null : formData.epic_id,
      supplier: formData.supplier === 'none' || !formData.supplier ? null : formData.supplier,
      is_investment_cost: formData.is_investment_cost
    });
  };

  // Render hierarchical cost category select items
  const renderCostCategoryItems = (nodes: CostCategoryNode[], depth: number = 0): React.ReactNode => {
    return nodes.map((node, index) => {
      if (node.value) {
        // Leaf node - selectable
        return (
          <SelectItem 
            key={node.value} 
            value={node.value}
            className="text-gray-900 hover:bg-blue-50 focus:bg-blue-100"
          >
            <span style={{ paddingLeft: `${depth * 16}px` }} className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0"></span>
              {node.label}
            </span>
          </SelectItem>
        );
      } else if (node.children) {
        // Group header - not selectable
        // Top-level (depth 0): darker blue background
        // Second-level (depth 1): lighter blue/cyan background
        const isTopLevel = depth === 0;
        const headerClassName = isTopLevel
          ? "font-semibold text-white bg-blue-700 border-t border-b border-blue-800 cursor-default pointer-events-none mt-1"
          : "font-medium text-blue-900 bg-blue-100 border-t border-b border-blue-200 cursor-default pointer-events-none mt-0.5";
        
        return (
          <React.Fragment key={`group-${depth}-${index}-${node.label}`}>
            <SelectItem 
              value={`__group_${depth}_${index}_${node.label}__`} 
              disabled 
              className={headerClassName}
            >
              <span style={{ paddingLeft: `${depth * 16}px` }} className={`uppercase text-xs tracking-wide ${isTopLevel ? 'font-bold' : 'font-semibold'}`}>
                {node.label}
              </span>
            </SelectItem>
            {renderCostCategoryItems(node.children, depth + 1)}
          </React.Fragment>
        );
      }
      return null;
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Erste Zeile: Sachmittel, Kostenart, Lieferant */}
      <div className="grid md:grid-cols-3 gap-4">
        <div className="space-y-2">
          <Label htmlFor="new-subject">Sachmittel *</Label>
          <Input
            id="new-subject"
            value={formData.subject}
            onChange={(e) => setFormData({...formData, subject: e.target.value})}
            placeholder="Beschreibung des Sachmittels..."
            required
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="new-cost-category">Kostenart *</Label>
          <Select
            value={formData.cost_category}
            onValueChange={(value) => setFormData({...formData, cost_category: value})}
            required
          >
            <SelectTrigger>
              <SelectValue placeholder="Kostenart wählen" />
            </SelectTrigger>
            <SelectContent className="max-h-80">
              {renderCostCategoryItems(costCategoryTree)}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="new-supplier">Lieferant</Label>
          <SupplierCombobox
            suppliers={suppliers.map(s => ({ id: s.id!, name: s.name }))}
            value={formData.supplier || ""}
            onChange={(value) => setFormData({...formData, supplier: value})}
            placeholder="Lieferant wählen oder eingeben..."
          />
        </div>
      </div>

      {/* Zweite Zeile: Projekt, Epic */}
      <div className="grid md:grid-cols-3 gap-4">
        <div className="space-y-2">
          <Label htmlFor="new-project">Projekt *</Label>
          <Select
            value={formData.project_id}
            onValueChange={(value) => setFormData({...formData, project_id: value})}
            required
          >
            <SelectTrigger>
              <SelectValue placeholder="Projekt wählen" />
            </SelectTrigger>
            <SelectContent>
              {projects.map(project => (
                <SelectItem key={project.id} value={project.id!}>
                  {project.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="new-epic">Epic</Label>
          {(() => {
            const projectEpics = epics.filter(e => e.project_id === formData.project_id);
            
            if (projectEpics.length === 0) {
              // No epics available for this project - show disabled input
              return (
                <Input
                  value="Kein Epic für dieses Projekt"
                  readOnly
                  disabled
                  className="bg-gray-100 text-gray-500"
                />
              );
            }
            
            // Epics available - show dropdown with custom placeholder rendering
            const currentValue = formData.epic_id || "__placeholder__";
            
            return (
              <Select
                value={currentValue}
                onValueChange={(value) => {
                  if (value === "__placeholder__") {
                    setFormData({...formData, epic_id: ""});
                  } else {
                    setFormData({...formData, epic_id: value});
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue>
                    {currentValue === "__placeholder__" ? (
                      <span className="text-muted-foreground">Epic auswählen</span>
                    ) : (
                      projectEpics.find(e => e.id === currentValue)?.name || "Epic auswählen"
                    )}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {!disableEpicRemoval && (
                    <SelectItem value="__placeholder__">Epic auswählen</SelectItem>
                  )}
                  {projectEpics.map(epic => (
                    <SelectItem key={epic.id} value={epic.id!}>
                      {epic.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            );
          })()}
        </div>

        {/* PSP-Element: nur eingeblendet, wenn dem Epic mindestens ein PSP-Element
            hinterlegt ist. Bei genau einem PSP wird automatisch vorbefüllt (read-only),
            bei mehreren muss eine Auswahl getroffen werden (leer → rot markiert). */}
        {pspVisible && (
          <div className="space-y-2">
            <Label htmlFor="new-psp">PSP</Label>
            {pspSingle ? (
              <Input
                id="new-psp"
                value={effectivePsp}
                readOnly
                disabled
                className="bg-gray-100 text-gray-700"
              />
            ) : (
              <Select
                value={effectivePsp || "__psp_placeholder__"}
                onValueChange={(value) => {
                  const next = value === "__psp_placeholder__" ? "" : value;
                  setPspElement(next);
                  onPspElementChange?.(next === "" ? null : next);
                }}
              >
                <SelectTrigger className={pspNeedsChoice ? "bg-red-100 border-red-300" : ""}>
                  <SelectValue>
                    {effectivePsp ? (
                      effectivePsp
                    ) : (
                      <span className="text-muted-foreground">PSP wählen</span>
                    )}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {epicPspElements.map((psp) => (
                    <SelectItem key={psp} value={psp}>
                      {psp}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        )}
      </div>

      {/* Dritte Zeile: Planungsreferenz, Investitionskosten */}
      <div className="grid md:grid-cols-3 gap-4">
        <div className="space-y-2">
          <Label htmlFor="new-contract-value">Planungsreferenz</Label>
          <ChfInput
            id="new-contract-value"
            value={formData.contract_value || 0}
            onChange={(value) => setFormData({...formData, contract_value: value})}
            placeholder="0"
          />
        </div>

        <div className="flex items-center space-x-2 md:pt-8">
          <input
            type="checkbox"
            id="new-investment-cost"
            checked={formData.is_investment_cost}
            onChange={(e) => setFormData({...formData, is_investment_cost: e.target.checked})}
            className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
          />
          <Label htmlFor="new-investment-cost" className="cursor-pointer">Investitionskosten</Label>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="new-comment">Kommentar</Label>
        <Textarea
          id="new-comment"
          value={formData.comment}
          onChange={(e) => setFormData({...formData, comment: e.target.value})}
          placeholder="Zusätzliche Bemerkungen..."
        />
      </div>

      <div className="flex justify-end gap-3 pt-4 border-t">
        <Button type="button" variant="outline" onClick={onCancel}>
          Abbrechen
        </Button>
        <Button type="submit">
          {editMode ? "Änderungen speichern" : "Position hinzufügen"}
        </Button>
      </div>
    </form>
  );
}
