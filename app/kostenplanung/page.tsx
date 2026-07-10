"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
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
import { Calculator, Save, Plus, MoreVertical, Trash2, AlertCircle, Search, Copy, Edit, EyeOff, Eye } from "lucide-react";
import { ChfInput } from '@/components/ui/chf-input';
import { formatCHF } from '@/lib/formatters';
import { ProgramDTO, ProjectDTO, EpicDTO, CostPlanDTO, SupplierDTO, UserDTO } from "@/lib/types";
import { fetchAPI } from "@/lib/api";
import { ProgramDTOArraySchema, ProjectDTOArraySchema, EpicDTOArraySchema, CostPlanDTOArraySchema, SupplierDTOArraySchema, UserDTOSchema } from "@/lib/types";
import { useConfirmDelete } from "@/components/ui/confirm-delete-dialog";
import { SupplierCombobox } from "@/components/ui/supplier-combobox";
import { toast } from "sonner";
import { getSharedFilters, setSharedFilters, getKostenplanungFilters, setKostenplanungFilters } from "@/lib/session-filters";

type CostPlanTabStatus = 'planned' | 'accrued' | 'invoiced';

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
  monthly_values_planned: Record<string, MonthlyValue>;
  monthly_values_accrued: Record<string, MonthlyValue>;
  monthly_values_invoiced: Record<string, MonthlyValue>;
  is_active: boolean;
  isNew?: boolean;
}

export default function KostenplanungPage() {
  const { confirm: confirmDelete, dialog: deleteDialog } = useConfirmDelete();
  const [programs, setPrograms] = useState<ProgramDTO[]>([]);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [epics, setEpics] = useState<EpicDTO[]>([]);
  const [costPlans, setCostPlans] = useState<CostPlanDTO[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierDTO[]>([]);

  const [selectedProgram, setSelectedProgram] = useState<string>("");
  const [selectedProjects, setSelectedProjects] = useState<string[]>(() => {
    const shared = getSharedFilters();
    return shared.project && shared.project !== 'all' ? [shared.project] : [];
  });
  const [selectedYear, setSelectedYear] = useState<number>(() => {
    const local = getKostenplanungFilters();
    if (local.year !== undefined) return local.year;
    return new Date().getFullYear();
  });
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
      year: selectedYear,
      month: selectedMonth,
    });
  }, [selectedProgram, selectedProjects, selectedYear, selectedMonth]);
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [activeTab, setActiveTab] = useState<CostPlanTabStatus>("planned");
  const [isLoading, setIsLoading] = useState(true);
  const [costPlanData, setCostPlanData] = useState<Record<string, CostPlanRow>>({});
  const [deletedRows, setDeletedRows] = useState<Set<string>>(new Set());
  const [showNewRowForm, setShowNewRowForm] = useState(false);
  const [editingRowKey, setEditingRowKey] = useState<string | null>(null);
  const [showHiddenRows, setShowHiddenRows] = useState(false);

  // Available cost categories
  const costCategories = [
    "Lizenzen",
    "Hardware",
    "Software",
    "Beratung",
    "Schulungen",
    "Reisekosten",
    "Infrastruktur",
    "Sonstiges"
  ];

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
        // Priority: shared session > user default > first program
        if (shared.program && data.find(p => p.id === shared.program)) {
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
  }, [selectedProgram]);

  const processCostPlanData = useCallback((allCostPlans: CostPlanDTO[]) => {
    const processedData: Record<string, CostPlanRow> = {};

    allCostPlans.forEach(plan => {
      if (plan.year !== selectedYear) return;

      const key = `${plan.project_id}-${plan.cost_category}-${plan.epic_id || 'none'}-${plan.supplier || 'none'}`;
      if (!processedData[key]) {
        processedData[key] = {
          project_id: plan.project_id!,
          cost_category: plan.cost_category || "",
          epic_id: plan.epic_id || null,
          supplier: plan.supplier || null,
          subject: plan.subject || "",
          comment: plan.comment || "",
          contract_value: plan.contract_value || 0,
          monthly_values_planned: {},
          monthly_values_accrued: {},
          monthly_values_invoiced: {},
          is_active: plan.is_active !== false,
          isNew: false,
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
    });

    return processedData;
  }, [selectedYear]);

  const loadProgramData = useCallback(async () => {
    if (!selectedProgram) return;

    try {
      const [projectsData, epicsData, costPlansData] = await Promise.all([
        fetchAPI<ProjectDTO[]>(`/api/projects?program_id=${selectedProgram}&is_active=true`, ProjectDTOArraySchema),
        fetchAPI<EpicDTO[]>(`/api/epics?program_id=${selectedProgram}&is_active=true`, EpicDTOArraySchema),
        fetchAPI<CostPlanDTO[]>(`/api/cost-plans?program_id=${selectedProgram}&year=${selectedYear}`, CostPlanDTOArraySchema),
      ]);

      setProjects(projectsData);
      setEpics(epicsData);
      setCostPlans(costPlansData);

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
    } catch (error) {
      console.error("Error loading program data:", error);
    }
  }, [selectedProgram, selectedYear, processCostPlanData]);

  useEffect(() => {
    loadPrograms();
    loadSuppliers();
  }, [loadPrograms, loadSuppliers]);

  useEffect(() => {
    if (selectedProgram) {
      loadProgramData();
    }
  }, [selectedProgram, loadProgramData]);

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
              const monthKey = `${selectedYear}-${parseInt(selectedMonth)}`;
              rowTotal += monthly[monthKey]?.value || 0;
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
  }, [costPlanData, selectedProjects, searchTerm, projects, epics, selectedYear, selectedMonth]);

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

  const handleValueChange = useCallback((rowKey: string, fieldName: string, newValue: string | number) => {
    setCostPlanData(prev => {
      const updatedPrev = { ...prev };
      const updatedRow = { ...updatedPrev[rowKey] };
      (updatedRow as any)[fieldName] = newValue;
      updatedPrev[rowKey] = updatedRow;
      return updatedPrev;
    });
  }, []);

  const updateMonthlyCell = useCallback((rowKey: string, monthNum: number, newValue: number) => {
    setCostPlanData(prev => {
      const updatedPrev = { ...prev };
      const row = { ...prev[rowKey] };
      const monthKey = `${selectedYear}-${monthNum}`;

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
  }, [selectedYear, activeTab]);

  const handleDeleteRow = useCallback((rowKey: string) => {
    const rowToDelete = costPlanData[rowKey];
    if (rowToDelete) {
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
      } else {
        confirmDelete({
          title: "Position löschen?",
          description: "Möchten Sie diese Position wirklich löschen? Diese Aktion kann nicht rückgängig gemacht werden.",
          variant: "danger",
          confirmText: "Löschen",
          onConfirm: () => {
            setDeletedRows(prev => new Set(prev).add(rowKey));
            setCostPlanData(prev => {
              const updatedData = { ...prev };
              delete updatedData[rowKey];
              return updatedData;
            });
          },
        });
      }
    }
  }, [costPlanData, confirmDelete]);

  const handleToggleRowActive = useCallback((rowKey: string) => {
    setCostPlanData(prev => {
      const updatedData = { ...prev };
      const row = { ...updatedData[rowKey] };
      row.is_active = !row.is_active;
      updatedData[rowKey] = row;
      return updatedData;
    });
  }, []);

  const getMonthColumns = () => {
    if (selectedMonth) {
      const monthIndex = parseInt(selectedMonth) - 1;
      return [{
        month: parseInt(selectedMonth),
        name: new Date(selectedYear, monthIndex, 1).toLocaleDateString('de-DE', { month: 'short' }),
        year: selectedYear
      }];
    }
    return Array.from({ length: 12 }, (_, i) => ({
      month: i + 1,
      name: new Date(selectedYear, i, 1).toLocaleDateString('de-DE', { month: 'short' }),
      year: selectedYear
    }));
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

  const getRowTotal = (row: CostPlanRow) => {
    if (selectedMonth) {
      const monthKey = `${selectedYear}-${parseInt(selectedMonth)}`;
      return getForecastValueForMonth(row, monthKey);
    }
    // Alle Monate: Forecast pro Monat aufsummieren
    const allMonthKeys = new Set<string>();
    Object.keys(row.monthly_values_planned).forEach(k => allMonthKeys.add(k));
    Object.keys(row.monthly_values_accrued).forEach(k => allMonthKeys.add(k));
    Object.keys(row.monthly_values_invoiced).forEach(k => allMonthKeys.add(k));
    let total = 0;
    allMonthKeys.forEach(monthKey => {
      total += getForecastValueForMonth(row, monthKey);
    });
    return total;
  };

  const getRowTotalClass = (total: number, contractValue: number) => {
    if (!contractValue || contractValue === 0 || total === contractValue) return "";
    return total > contractValue ? "text-red-600 font-bold" : "text-green-600 font-bold";
  };

  const handleAddNewRow = async (newRowData: Omit<CostPlanRow, "monthly_values_planned" | "monthly_values_accrued" | "monthly_values_invoiced" | "isNew">) => {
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

      const tempKey = `${newRowData.project_id}-${newRowData.cost_category}-${newRowData.epic_id || 'none'}-${newRowData.supplier || 'none'}-${Date.now()}`;
      setCostPlanData(prev => ({
        ...prev,
        [tempKey]: {
          ...newRowData,
          monthly_values_planned: {},
          monthly_values_accrued: {},
          monthly_values_invoiced: {},
          is_active: true,
          isNew: true,
        }
      }));
      setShowNewRowForm(false);
      toast.success("Neue Sachkostenposition hinzugefügt");
    } catch (error) {
      console.error("Error adding new row:", error);
      toast.error("Fehler beim Hinzufügen der Position");
    }
  };

  const handleCopyRow = (key: string) => {
    const row = costPlanData[key];
    if (!row) return;
    const tempKey = `${row.project_id}-${row.cost_category}-${row.epic_id || 'none'}-${row.supplier || 'none'}-copy-${Date.now()}`;
    // Deep-copy planned values only, no accrued/invoiced
    const copiedPlanned: Record<string, MonthlyValue> = {};
    Object.entries(row.monthly_values_planned).forEach(([mk, mv]) => {
      copiedPlanned[mk] = { ...mv };
    });
    setCostPlanData(prev => ({
      ...prev,
      [tempKey]: {
        ...row,
        monthly_values_planned: copiedPlanned,
        monthly_values_accrued: {},
        monthly_values_invoiced: {},
        isNew: true,
      }
    }));
    toast.success("Zeile wurde dupliziert (nur Planwerte)");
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
  }) => {
    if (!editingRowKey) return;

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

    setCostPlanData(prev => {
      const existing = prev[editingRowKey];
      if (!existing) return prev;
      return {
        ...prev,
        [editingRowKey]: {
          ...existing,
          project_id: data.project_id,
          cost_category: data.cost_category,
          epic_id: data.epic_id || null,
          supplier: data.supplier || null,
          subject: data.subject,
          comment: data.comment,
          contract_value: data.contract_value,
        }
      };
    });
    setEditingRowKey(null);
    toast.success("Position wurde aktualisiert");
  };

  /**
   * Speichert alle Änderungen in der Tabelle (Tabellenebene).
   * Wichtig: Filter dienen nur der Ansicht - gespeichert werden ALLE Tabellenzeilen,
   * unabhängig davon, ob sie aktuell durch Filter sichtbar sind oder nicht.
   * 
   * Speichert alle drei Status-Typen (planned, accrued, invoiced) separat.
   */
  const handleSave = async () => {
    const plansToSave: Partial<CostPlanDTO>[] = [];

    const addMonthlyEntries = (
      planData: CostPlanRow,
      monthlyValues: Record<string, MonthlyValue>,
      status: CostPlanTabStatus
    ) => {
      for (const [monthKey, monthValueData] of Object.entries(monthlyValues)) {
        const [year, month] = monthKey.split('-').map(Number);
        if (monthValueData.value > 0) {
          plansToSave.push({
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
            is_active: planData.is_active,
          });
        }
      }
    };

    for (const [, planData] of Object.entries(costPlanData)) {
      const hasPlanned = Object.keys(planData.monthly_values_planned).length > 0;
      const hasAccrued = Object.keys(planData.monthly_values_accrued).length > 0;
      const hasInvoiced = Object.keys(planData.monthly_values_invoiced).length > 0;

      if (hasPlanned || hasAccrued || hasInvoiced) {
        addMonthlyEntries(planData, planData.monthly_values_planned, 'planned');
        addMonthlyEntries(planData, planData.monthly_values_accrued, 'accrued');
        addMonthlyEntries(planData, planData.monthly_values_invoiced, 'invoiced');
      } else {
        // Row has no monthly values - create a placeholder entry to persist the row
        plansToSave.push({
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
          year: selectedYear,
          status: 'planned',
          is_active: planData.is_active,
        });
      }
    }

    if (plansToSave.length > 0) {
      try {
        const response = await fetch("/api/cost-plans", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(plansToSave),
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(`Failed to save cost plans: ${errorData.error || response.statusText}`);
        }

        toast.success("Alle Tabellenänderungen wurden erfolgreich gespeichert!");
        setDeletedRows(new Set());
        await loadProgramData();
      } catch (error) {
        console.error("Failed to save cost plans:", error);
        const errorMessage = error instanceof Error ? error.message : "Unknown error";
        toast.error(`Fehler beim Speichern: ${errorMessage}`);
      }
    } else {
      toast.info("Keine Änderungen in der Tabelle zum Speichern gefunden.");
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
                <Select value={selectedProgram} onValueChange={setSelectedProgram}>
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
                    {projects.map(project => (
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
                <Label htmlFor="year-filter">Jahr</Label>
                <Select value={String(selectedYear)} onValueChange={(value) => setSelectedYear(Number(value))}>
                  <SelectTrigger>
                    <SelectValue placeholder="Jahr wählen" />
                  </SelectTrigger>
                  <SelectContent>
                    {Array.from({ length: 7 }, (_, i) => new Date().getFullYear() - 3 + i).map(year => (
                      <SelectItem key={year} value={String(year)}>
                        {year}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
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
                        {new Date(selectedYear, month - 1, 1).toLocaleDateString('de-DE', { month: 'long' })}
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
                Kostenübersicht ({selectedYear})
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="flex flex-col p-4 border rounded-lg bg-gray-50">
                  <span className="text-sm text-gray-500">Total Forecast (Ist- und Planwerte)</span>
                  <span className="text-2xl font-bold text-blue-600">
                    CHF {totalForecastProgram.toLocaleString('de-CH')}
                  </span>
                </div>
                <div className="flex flex-col p-4 border rounded-lg bg-gray-50">
                  <span className="text-sm text-gray-500">Total Ist (Abgrenzungen und Rechnungsbeträge)</span>
                  <span className="text-2xl font-bold text-green-600">
                    CHF {totalIstProgram.toLocaleString('de-CH')}
                  </span>
                </div>
                <div className="flex flex-col p-4 border rounded-lg bg-gray-50">
                  <span className="text-sm text-gray-500">Total Plan</span>
                  <span className="text-2xl font-bold text-gray-800">
                    CHF {totalPlanProgram.toLocaleString('de-CH')}
                  </span>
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
                suppliers={suppliers}
                onSubmit={handleEditRowSubmit}
                onCancel={() => setEditingRowKey(null)}
                editMode
                initialData={{
                  project_id: costPlanData[editingRowKey].project_id,
                  cost_category: costPlanData[editingRowKey].cost_category,
                  epic_id: costPlanData[editingRowKey].epic_id || "",
                  supplier: costPlanData[editingRowKey].supplier || "",
                  subject: costPlanData[editingRowKey].subject || "",
                  comment: costPlanData[editingRowKey].comment || "",
                  contract_value: costPlanData[editingRowKey].contract_value || 0,
                }}
              />
            </CardContent>
          </Card>
        )}

        {/* Cost Plan Table */}
        {selectedProgramData && (
          <>
          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as CostPlanTabStatus)} className="w-full mb-4">
            <TabsList className="w-full justify-start h-11">
              <TabsTrigger value="planned" className="w-40 text-base py-2">Planung</TabsTrigger>
              <TabsTrigger value="accrued" className="w-40 text-base py-2">Abgrenzung</TabsTrigger>
              <TabsTrigger value="invoiced" className="w-40 text-base py-2">Rechnung</TabsTrigger>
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
                  <Button onClick={() => { setEditingRowKey(null); setShowNewRowForm(true); }} variant="outline">
                    <Plus className="w-4 h-4 mr-2" />
                    Neue Position
                  </Button>
                  {Object.keys(filteredCostPlanData).length > 0 && (
                    <Button 
                      onClick={handleSave} 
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
                  placeholder="Suche nach Projekt, Kostenart, Epic, Lieferant, Thema, Kommentar..."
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
                      <TableHead className="sticky left-0 bg-slate-100 z-10 px-1 whitespace-nowrap text-center" style={{ width: '76px', minWidth: '76px', maxWidth: '76px' }}>Aktionen</TableHead>
                      <TableHead className="sticky bg-slate-100 z-10 px-1.5 whitespace-nowrap" style={{ left: '76px', width: '68px', minWidth: '68px' }}>Projekt</TableHead>
                      <TableHead className="sticky bg-slate-100 z-10 px-1.5 whitespace-nowrap" style={{ left: '144px', width: '100px', minWidth: '100px' }}>Kostenart</TableHead>
                      <TableHead className="sticky bg-slate-100 z-10 px-1.5" style={{ left: '244px', width: '140px', minWidth: '140px' }}>Epic</TableHead>
                      <TableHead className="sticky bg-slate-100 z-10 px-1.5" style={{ left: '384px', width: '80px', minWidth: '80px' }}>Lieferant</TableHead>
                      <TableHead className="sticky bg-slate-100 z-10 px-1.5 whitespace-nowrap shadow-[2px_0_0_rgba(15,23,42,0.10)]" style={{ left: '464px', width: '160px', minWidth: '160px' }}>Thema</TableHead>
                      <TableHead className="w-48 whitespace-nowrap">Kommentar</TableHead>
                      <TableHead className="w-32 whitespace-nowrap">Planungsreferenz</TableHead>
                      <TableHead className="w-32 whitespace-nowrap">Total Forecast</TableHead>
                      {monthColumns.map(month => (
                        <TableHead key={month.month} className="text-center whitespace-nowrap">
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
                          <TableCell className="sticky left-0 z-10 px-1 py-1" style={{ width: '76px', minWidth: '76px', maxWidth: '76px', backgroundColor: isInactive ? '#f9fafb' : 'white' }}>
                            <div className="flex items-center gap-0.5">
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button variant="ghost" size="icon" className="h-7 w-7" title="Weitere Aktionen">
                                    <MoreVertical className="w-4 h-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="start">
                                  <DropdownMenuItem onClick={() => handleToggleRowActive(key)}>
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
                                  <DropdownMenuItem className="text-red-600" onClick={() => handleDeleteRow(key)}>
                                    <Trash2 className="w-4 h-4 mr-2" />
                                    Löschen
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 p-0 text-blue-500 hover:text-blue-700 hover:bg-blue-50"
                                title="Zeile duplizieren"
                                onClick={() => handleCopyRow(key)}
                                disabled={isInactive}
                              >
                                <Copy className="w-4 h-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 p-0 text-gray-500 hover:text-gray-700 hover:bg-gray-50"
                                title="Position bearbeiten"
                                onClick={() => handleEditRow(key)}
                                disabled={isInactive}
                              >
                                <Edit className="w-4 h-4" />
                              </Button>
                            </div>
                          </TableCell>
                          <TableCell className="font-medium sticky z-10 px-1.5 truncate" style={{ left: '76px', width: '68px', minWidth: '68px', maxWidth: '68px', backgroundColor: isInactive ? '#f9fafb' : 'white' }}>
                            {project?.internal_id || project?.name || 'Unbekanntes Projekt'}
                          </TableCell>
                          <TableCell className="sticky z-10 px-1.5 whitespace-nowrap" style={{ left: '144px', width: '100px', minWidth: '100px', backgroundColor: isInactive ? '#f9fafb' : 'white' }}>{row.cost_category}</TableCell>
                          <TableCell className="sticky z-10 px-1.5 break-words" style={{ left: '244px', width: '140px', minWidth: '140px', maxWidth: '140px', backgroundColor: isInactive ? '#f9fafb' : 'white' }}>{epic?.name || '-'}</TableCell>
                          <TableCell className="sticky z-10 px-1.5 break-words" style={{ left: '384px', width: '80px', minWidth: '80px', maxWidth: '80px', backgroundColor: isInactive ? '#f9fafb' : 'white' }}>{row.supplier || '-'}</TableCell>
                          <TableCell className="sticky z-10 px-1.5 shadow-[2px_0_0_rgba(15,23,42,0.10)]" style={{ left: '464px', width: '160px', minWidth: '160px', backgroundColor: isInactive ? '#f9fafb' : 'white' }}>
                            <Input
                              value={row.subject || ""}
                              onChange={(e) => handleValueChange(key, 'subject', e.target.value)}
                              placeholder="Thema..."
                              className="w-36"
                              disabled={isInactive}
                            />
                          </TableCell>
                          <TableCell>
                            <Textarea
                              value={row.comment || ""}
                              onChange={(e) => handleValueChange(key, 'comment', e.target.value)}
                              placeholder="Kommentar..."
                              className="w-44 h-20"
                              disabled={isInactive}
                            />
                          </TableCell>
                          <TableCell className="w-48 text-right">
                            <ChfInput
                              value={costPlanData[key]?.contract_value || 0}
                              onChange={(value) => handleValueChange(key, 'contract_value', value)}
                              placeholder="Vertragswert"
                              disabled={true}
                              className="w-28 text-right"
                            />
                          </TableCell>
                          <TableCell className={`text-right font-medium ${rowTotalClass}`}>
                            <div className="flex items-center justify-end">
                              CHF {rowTotal.toLocaleString('de-CH')}
                              {rowTotal > row.contract_value && row.contract_value > 0 && (
                                <AlertCircle className="w-4 h-4 ml-1 text-red-600" />
                              )}
                            </div>
                          </TableCell>
                          {monthColumns.map(month => {
                            const monthKey = `${selectedYear}-${month.month}`;
                            const { displayValue, isLocked, bgClass, placeholder } = getCellDisplayInfo(row, monthKey);
                            const showPlaceholder = displayValue === 0 && placeholder !== '0';
                            const cellDisabled = isInactive || isLocked;

                            const plannedVal = row.monthly_values_planned[monthKey]?.value || 0;
                            const accruedVal = row.monthly_values_accrued[monthKey]?.value || 0;
                            const invoicedVal = row.monthly_values_invoiced[monthKey]?.value || 0;
                            const hasTooltip = plannedVal > 0 || accruedVal > 0 || invoicedVal > 0;

                            const inputElement = (
                              <ChfInput
                                value={showPlaceholder ? null : displayValue}
                                onChange={(value) => updateMonthlyCell(key, month.month, value)}
                                readOnly={cellDisabled}
                                tabIndex={cellDisabled ? -1 : undefined}
                                placeholder={placeholder}
                                className={`w-28 text-right ${isInactive ? 'bg-gray-100 cursor-not-allowed' : bgClass} ${isLocked ? 'cursor-not-allowed focus:ring-0' : ''}`}
                              />
                            );

                            return (
                              <TableCell key={month.month} className="p-1">
                                {hasTooltip ? (
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <div>{inputElement}</div>
                                    </TooltipTrigger>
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
                                  </Tooltip>
                                ) : inputElement}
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
    </TooltipProvider>
  );
}

// Component for adding new cost rows
interface NewCostRowFormProps {
  projects: ProjectDTO[];
  epics: EpicDTO[];
  costCategories: string[];
  suppliers: SupplierDTO[];
  onSubmit: (data: any) => Promise<void>;
  onCancel: () => void;
  editMode?: boolean;
  initialData?: {
    project_id: string;
    cost_category: string;
    epic_id: string;
    supplier: string;
    subject: string;
    comment: string;
    contract_value: number;
  };
}

function NewCostRowForm({ projects, epics, costCategories, suppliers, onSubmit, onCancel, editMode, initialData }: NewCostRowFormProps) {
  const [formData, setFormData] = useState({
    project_id: initialData?.project_id || "",
    cost_category: initialData?.cost_category || "",
    epic_id: initialData?.epic_id || "",
    supplier: initialData?.supplier || "",
    subject: initialData?.subject || "",
    comment: initialData?.comment || "",
    contract_value: initialData?.contract_value || 0
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSubmit({
      ...formData,
      contract_value: parseFloat(formData.contract_value.toString()) || 0,
      epic_id: formData.epic_id === 'none' ? null : formData.epic_id,
      supplier: formData.supplier === 'none' || !formData.supplier ? null : formData.supplier
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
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
          <Label htmlFor="new-cost-category">Kostenart *</Label>
          <Select
            value={formData.cost_category}
            onValueChange={(value) => setFormData({...formData, cost_category: value})}
            required
          >
            <SelectTrigger>
              <SelectValue placeholder="Kostenart wählen" />
            </SelectTrigger>
            <SelectContent>
              {costCategories.map(category => (
                <SelectItem key={category} value={category}>
                  {category}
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
                  <SelectItem value="__placeholder__">Epic auswählen</SelectItem>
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
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="new-supplier">Lieferant</Label>
          <SupplierCombobox
            suppliers={suppliers.map(s => ({ id: s.id!, name: s.name }))}
            value={formData.supplier || ""}
            onChange={(value) => setFormData({...formData, supplier: value})}
            placeholder="Lieferant wählen oder eingeben..."
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="new-contract-value">Planungsreferenz</Label>
          <ChfInput
            id="new-contract-value"
            value={formData.contract_value || 0}
            onChange={(value) => setFormData({...formData, contract_value: value})}
            placeholder="0"
          />
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="new-subject">Thema</Label>
          <Input
            id="new-subject"
            value={formData.subject}
            onChange={(e) => setFormData({...formData, subject: e.target.value})}
            placeholder="Beschreibung des Themas..."
          />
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
