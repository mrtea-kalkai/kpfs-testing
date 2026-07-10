"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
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
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Save, Plus, Trash2, Power, PowerOff, Calendar, Check, X, BarChart3, Percent, Clock, Edit, MoreVertical, Users, Info, Copy, Loader2 } from "lucide-react";
import { differenceInDays, addDays, isWeekend, format } from "date-fns";
import { toast } from "sonner";
import { fetchAPI } from "@/lib/api";
import { getSharedFilters, setSharedFilters, getRessourcenplanungFilters, setRessourcenplanungFilters } from "@/lib/session-filters";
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
  ServiceTypeMappingDTO,
  ServiceTypeMappingDTOArraySchema,
  UserDTO,
  UserDTOSchema,
} from "@/lib/types";

const DAILY_HOURS_CONSTANT = 8.3;

interface PeriodData {
  id?: string; // Resource plan ID
  utilization: number;
  costs: number;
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

  // Einheitlicher z-index für alle sticky Spalten
  const STICKY_Z_INDEX = 35;

  // Refs für dynamische Spaltenbreiten
  const colAktionRef = React.useRef<HTMLTableCellElement>(null);
  const colProjektRef = React.useRef<HTMLTableCellElement>(null);
  const colMitarbeiterRef = React.useRef<HTMLTableCellElement>(null);
  const colRolleRef = React.useRef<HTMLTableCellElement>(null);

  // State für berechnete Spaltenbreiten
  const [stickyColumnWidths, setStickyColumnWidths] = useState({
    aktion: 112,
    projekt: 120,
    mitarbeiter: 200,
    rolle: 200,
  });

  // Berechne Spaltenpositionen basierend auf tatsächlichen Breiten
  const stickyColumnPositions = useMemo(() => ({
    aktion: 0,
    projekt: stickyColumnWidths.aktion,
    mitarbeiter: stickyColumnWidths.aktion + stickyColumnWidths.projekt,
    rolle: stickyColumnWidths.aktion + stickyColumnWidths.projekt + stickyColumnWidths.mitarbeiter,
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
  const [serviceTypeMappings, setServiceTypeMappings] = useState<ServiceTypeMappingDTO[]>([]);
  const [allMitarbeiter, setAllMitarbeiter] = useState<MitarbeiterDTO[]>([]);
  const [planningData, setPlanningData] = useState<Record<string, RowData>>({});
  const [draftRows, setDraftRows] = useState<DraftRow[]>([]);
  const [editingRows, setEditingRows] = useState<Set<string>>(new Set());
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
  const [viewMode, setViewMode] = useState<"pi" | "sprint">("pi");
  const [inputMode, setInputMode] = useState<"percent" | "hours">("percent");
  const [selectedDetailPiId, setSelectedDetailPiId] = useState<string | null>(null);
  const [showPiSelectDialog, setShowPiSelectDialog] = useState(false);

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
    });
  }, [programFilter, filterProject, hideEmptyRows, showInactiveRows]);

  // Messe die tatsächlichen Spaltenbreiten nach dem Rendern
  useEffect(() => {
    const measureColumns = () => {
      const widths = {
        aktion: colAktionRef.current?.offsetWidth || 112,
        projekt: colProjektRef.current?.offsetWidth || 120,
        mitarbeiter: colMitarbeiterRef.current?.offsetWidth || 200,
        rolle: colRolleRef.current?.offsetWidth || 200,
      };
      
      // Nur updaten wenn sich die Werte geändert haben
      setStickyColumnWidths(prev => {
        if (
          prev.aktion !== widths.aktion ||
          prev.projekt !== widths.projekt ||
          prev.mitarbeiter !== widths.mitarbeiter ||
          prev.rolle !== widths.rolle
        ) {
          return widths;
        }
        return prev;
      });
    };

    // Sofort messen
    measureColumns();

    // Verzögerte Messung für initialen Render (nach Layout-Berechnung)
    const timeout1 = setTimeout(measureColumns, 0);
    const timeout2 = setTimeout(measureColumns, 100);
    const timeout3 = setTimeout(measureColumns, 300);

    // Messe bei Fenstergrössen-Änderungen
    window.addEventListener('resize', measureColumns);
    
    // Messe wenn sich die Daten ändern
    const observer = new ResizeObserver(measureColumns);
    if (colAktionRef.current) observer.observe(colAktionRef.current);
    if (colProjektRef.current) observer.observe(colProjektRef.current);
    if (colMitarbeiterRef.current) observer.observe(colMitarbeiterRef.current);
    if (colRolleRef.current) observer.observe(colRolleRef.current);

    return () => {
      clearTimeout(timeout1);
      clearTimeout(timeout2);
      clearTimeout(timeout3);
      window.removeEventListener('resize', measureColumns);
      observer.disconnect();
    };
  }, [planningData, draftRows, editingRows]); // Re-measure when data or editing state changes

  // Helper function to measure and update column widths
  const measureAndUpdateColumnWidths = useCallback(() => {
    const widths = {
      aktion: colAktionRef.current?.offsetWidth || 112,
      projekt: colProjektRef.current?.offsetWidth || 120,
      mitarbeiter: colMitarbeiterRef.current?.offsetWidth || 200,
      rolle: colRolleRef.current?.offsetWidth || 200,
    };
    setStickyColumnWidths(prev => {
      if (
        prev.aktion !== widths.aktion ||
        prev.projekt !== widths.projekt ||
        prev.mitarbeiter !== widths.mitarbeiter ||
        prev.rolle !== widths.rolle
      ) {
        return widths;
      }
      return prev;
    });
  }, []);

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

  // Zusätzliche Messung wenn Daten fertig geladen sind
  useEffect(() => {
    if (isDataReady) {
      const measureColumns = () => {
        const widths = {
          aktion: colAktionRef.current?.offsetWidth || 112,
          projekt: colProjektRef.current?.offsetWidth || 120,
          mitarbeiter: colMitarbeiterRef.current?.offsetWidth || 200,
          rolle: colRolleRef.current?.offsetWidth || 200,
        };
        setStickyColumnWidths(widths);
      };

      // Mehrere verzögerte Messungen um sicherzustellen dass das Layout fertig ist
      const timeout1 = setTimeout(measureColumns, 0);
      const timeout2 = setTimeout(measureColumns, 100);
      const timeout3 = setTimeout(measureColumns, 500);
      const timeout4 = setTimeout(measureColumns, 1000);

      return () => {
        clearTimeout(timeout1);
        clearTimeout(timeout2);
        clearTimeout(timeout3);
        clearTimeout(timeout4);
      };
    }
  }, [isDataReady]);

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

  // Get cost rate based on employment type (intern/extern)
  const getValidCostRate = useCallback((
    date: string | Date, 
    costRateId: string, 
    projectId?: string | null,
    standardCostProfileId?: string | null,
    costCenterId?: string | null
  ) => {
    // Find the project to determine its type
    const project = projectsMap.get(projectId || '');
    const projectType = project?.project_type;

    // For "Kundenvorhaben" (customer projects), use standard_cost_profile yearly_rates
    if (projectType === 'customer' && standardCostProfileId) {
      const profile = allRoles.find(r => r.id === standardCostProfileId);
      if (profile && profile.yearly_rates) {
        // Get the latest year from yearly_rates
        const years = Object.keys(profile.yearly_rates).sort((a, b) => parseInt(b) - parseInt(a));
        if (years.length > 0) {
          const latestYear = years[0];
          const rate = profile.yearly_rates[latestYear];
          return typeof rate === 'number' ? rate : 0;
        }
      }
      return 0;
    }
    
    // For "Internes Vorhaben" (internal projects): use KostenstellenTarif if available
    if (costCenterId) {
      const tarif = kostenstellenTarife.find((kt: any) => kt.cost_center_id === costCenterId);
      if (tarif?.yearly_rates) {
        const rates = tarif.yearly_rates as Record<string, number>;
        const years = Object.keys(rates).sort((a, b) => parseInt(b) - parseInt(a));
        if (years.length > 0) {
          return rates[years[0]] ?? 0;
        }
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
    costCenterId?: string | null
  ) => {
    if (!selectedProgram || !period.start_date || !period.end_date || !costRateId) return 0;

    const workingDays = getWorkingDays(period.start_date, period.end_date);
    const attendanceFactor = selectedProgram.attendance_factor ? parseFloat(selectedProgram.attendance_factor.toString()) : 1;
    const dailyRate = getValidCostRate(period.start_date, costRateId, projectId, standardCostProfileId, costCenterId);
    const programDailyHours = selectedProgram.daily_hours ? parseFloat(selectedProgram.daily_hours.toString()) : DAILY_HOURS_CONSTANT;
    const dailyHours = programDailyHours * (utilization / 100) * attendanceFactor;

    return dailyHours * workingDays * dailyRate;
  }, [selectedProgram, getWorkingDays, getValidCostRate]);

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

      try {
        const kostenstellenTarifeData = await fetchAPI(`/api/kostenstellen-tarife?program_id=${programId}`, z.array(z.any()));
        setKostenstellenTarife(kostenstellenTarifeData as any[]);
      } catch (error) {
        console.warn("Kostenstellen Tarife endpoint not available yet:", error);
        setKostenstellenTarife([]);
      }

      try {
        const serviceTypeMappingsData = await fetchAPI(`/api/service-type-mappings?program_id=${programId}`, ServiceTypeMappingDTOArraySchema);
        setServiceTypeMappings(serviceTypeMappingsData);
      } catch (error) {
        console.warn("Service Type Mappings endpoint not available yet:", error);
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

      resourcePlansData.forEach(plan => {
        let groupKey: string;
        if (plan.mitarbeiter_id) {
          groupKey = `${plan.project_id}-${plan.cost_rate_id}-${plan.team_id}-${plan.mitarbeiter_id}-${plan.cost_center || 'nocostcenter'}`;
        } else {
          // No mitarbeiter_id: treat as legacy/ungrouped plan
          groupKey = `legacy-${plan.id}`;
        }
        if (!groupedPlans[groupKey]) {
          groupedPlans[groupKey] = [];
        }
        groupedPlans[groupKey].push(plan);
      });

      Object.entries(groupedPlans).forEach(([groupKey, plans]) => {
        const firstPlan = plans[0];
        const mitarbeiterPart = firstPlan.mitarbeiter_id || `legacy-${firstPlan.id}`;
        const rowKey = `${firstPlan.project_id}-${firstPlan.cost_rate_id}-${firstPlan.team_id}-${mitarbeiterPart}-${firstPlan.cost_center || 'nocostcenter'}`;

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
  }, []);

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

  const handleProgramChange = useCallback((programId: string) => {
    setFilterProject("all");
    setProgramFilter(programId);
  }, []);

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

    // PI-Werte in Sprints des ausgewählten PIs übertragen (nur für zukünftige Sprints ohne bestehende Werte)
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

        const newSprints = { ...(rowData.sprints || {}) };
        let transferredForRow = false;

        piSprints.forEach(sprint => {
          // Nur übertragen, wenn der Sprint noch keine Werte hat
          const existingSprintData = newSprints[sprint.id!];
          if (existingSprintData && existingSprintData.utilization > 0) return;

          const sprintStart = new Date(sprint.start_date);
          sprintStart.setHours(0, 0, 0, 0);
          if (sprintStart <= today) return;

          const calculatedCosts = calculateCosts(piData.utilization, sprint, rowData.cost_rate_id, rowData.project_id, rowData.standard_cost_profile_id, rowData.cost_center || null);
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

  const handleSave = async () => {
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
          const mitarbeiterPart = draftRow.mitarbeiter_id || draftRow.row_group_id;
          const draftKey = `${draftRow.project_id}-${draftRow.cost_rate_id}-${draftRow.team_id}-${mitarbeiterPart}-${draftRow.cost_center || 'nocostcenter'}`;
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

      for (const [rowKey, rowData] of Object.entries(finalRowsToSave)) {
        const project = activeProjects.find(p => p.id === rowData.project_id);
        if (!project || !rowData.cost_rate_id || !rowData.fte_type) continue;

        let hasAnyPlan = false;

        const basePlan = {
          programId: selectedProgram.id!,
          projectId: rowData.project_id || null,
          costRateId: rowData.cost_rate_id,
          teamId: rowData.team_id,
          fteType: rowData.fte_type || null,
          mitarbeiterId: rowData.mitarbeiter_id || null,
          costCenter: rowData.cost_center || "",
          planningDate: new Date().toISOString().split('T')[0],
          isActive: rowData.is_active !== false,
          roleId: null,
          baselineId: null,
        };

        if (rowData.sprints) {
          for (const [sprintId, plan] of Object.entries(rowData.sprints)) {
            if (plan && plan.utilization > 0) {
              const sprint = sprints.find(s => s.id === sprintId);
              if (sprint) {
                const calculatedCosts = calculateCosts(plan.utilization, sprint, rowData.cost_rate_id, rowData.project_id, rowData.standard_cost_profile_id, rowData.cost_center || null);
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

        if (rowData.pis) {
          for (const [piId, plan] of Object.entries(rowData.pis)) {
            const pi = pis.find(p => p.id === piId);
            if (!pi) continue;

            // Calculate weighted average utilization and total costs from sprints
            // IMPORTANT: Include ALL sprints in the PI, even those with 0% utilization
            const sprintsInPI = sprints.filter(s => s.program_increment_id === piId);
            let totalWeightedUtilization = 0;
            let totalWorkingDays = 0;
            let aggregatedCosts = 0;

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
                  }
                }
              }
            });

            // Calculate weighted average utilization
            const aggregatedUtilization = totalWorkingDays > 0 ? totalWeightedUtilization / totalWorkingDays : 0;

            // Use aggregated sprint values if available, otherwise use stored PI values
            const finalUtilization = aggregatedUtilization > 0 ? aggregatedUtilization : (plan?.utilization || 0);
            const finalCosts = aggregatedUtilization > 0 ? aggregatedCosts : calculateCosts(plan?.utilization || 0, pi, rowData.cost_rate_id, rowData.project_id, rowData.standard_cost_profile_id, rowData.cost_center || null);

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
        }

        if (!hasAnyPlan && rowData.is_active !== false) {
          if (viewMode === 'sprint' && sprints.length > 0) {
            const firstSprint = sprints[0];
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
          throw new Error(errorData.message || 'Failed to save resource plans');
        }

        toast.success(`Ressourcenplanung erfolgreich gespeichert! (${plansToCreate.length} Einträge)`);
        setDraftRows(prev => prev.filter(row => !row.isConfirmed));
        setEditingRows(new Set());
        await fetchProgramData(selectedProgram.id!);
      } else {
        toast.warning("Keine Pläne zum Speichern");
      }

    } catch (error) {
      console.error("Error saving:", error);
      toast.error("Fehler beim Speichern");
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
    const updatedDraftRows = draftRows.map(row =>
      row.id === id ? { ...row, isConfirmed: true } : row
    );
    setDraftRows(updatedDraftRows);
  };

  const handleUpdatePlanningValue = (rowKey: string, periodId: string, value: number, isDraft: boolean = false) => {
    const periodType = viewMode === 'sprint' ? 'sprints' : 'pis';
    const periods = viewMode === 'sprint' ? filteredSprintsForDetail : pis;
    const period = periods.find(p => p.id === periodId);

    if (!period) return;

    if (isDraft) {
      setDraftRows(prev => prev.map(row => {
        if (row.id === rowKey) {
          const costs = calculateCosts(value, period, row.cost_rate_id, row.project_id, row.standard_cost_profile_id, row.cost_center || null);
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
      setPlanningData(prev => {
        const rowData = prev[rowKey];
        if (!rowData) return prev;

        const costs = calculateCosts(value, period, rowData.cost_rate_id, rowData.project_id, rowData.standard_cost_profile_id, rowData.cost_center || null);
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

        // --- 2. When TEAM changes: clear role and downstream, do NOT change project_id ---
        if (field === 'team_id') {
          updates.cost_rate_id = '';
          updates.standard_cost_profile_id = null;
          // Do not reset mitarbeiter, fte_type, cost_center - they are independent of team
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
              // Try matching by: cost rate ID, cost rate name, or cost rate's profile ID
              const mapping = serviceTypeMappings.find(
                m => m.is_active !== false && (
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
                      const costs = calculateCosts(piData.utilization, pi, value as string, currentProjectId, profileId, row.cost_center || null);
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
                      const costs = calculateCosts(sprintData.utilization, sprint, value as string, currentProjectId, profileId, row.cost_center || null);
                      newSprints[sprintId] = { ...sprintData, costs };
                    } else {
                      newSprints[sprintId] = sprintData;
                    }
                  }
                  updates.sprints = newSprints;
                }
              }
            } else if (!isCustomerProject && selectedCostRate) {
              // Internes Vorgehen: profile from cost_rate's standard_cost_profile_id
              updates.standard_cost_profile_id = selectedCostRate.standard_cost_profile_id || null;
              
              // Recalculate costs
              const newPis: Record<string, PeriodData> = {};
              const newSprints: Record<string, PeriodData> = {};
              
              if (row.pis) {
                for (const [piId, piData] of Object.entries(row.pis)) {
                  const pi = pis.find(p => p.id === piId);
                  if (pi && piData) {
                    const costs = calculateCosts(piData.utilization, pi, value as string, currentProjectId, updates.standard_cost_profile_id || row.standard_cost_profile_id, row.cost_center || null);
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
                    const costs = calculateCosts(sprintData.utilization, sprint, value as string, currentProjectId, updates.standard_cost_profile_id || row.standard_cost_profile_id, row.cost_center || null);
                    newSprints[sprintId] = { ...sprintData, costs };
                  } else {
                    newSprints[sprintId] = sprintData;
                  }
                }
                updates.sprints = newSprints;
              }
            }
          } else {
            // Clearing role
            updates.standard_cost_profile_id = null;
          }
        }

        // --- 4. When MITARBEITER changes ---
        if (field === 'mitarbeiter_id') {
          const currentProjectId = updates.project_id ?? row.project_id;
          const project = projectsMap.get(currentProjectId);
          const isCustomerProject = project?.project_type === 'customer';
          
          if (value) {
            const selectedMitarbeiter = allMitarbeiter.find(m => m.id === value);

            if (selectedMitarbeiter) {
              // For internal projects: Anstellung and Kostenstelle are auto-filled and locked
              if (!isCustomerProject) {
                if (selectedMitarbeiter.anstellung) {
                  updates.fte_type = selectedMitarbeiter.anstellung;
                }

                // Auto-fill cost center from current year or most recent year
                if (selectedMitarbeiter.cost_centers) {
                  const currentYear = new Date().getFullYear().toString();
                  let kostenstellenTarifId = selectedMitarbeiter.cost_centers[currentYear];

                  if (!kostenstellenTarifId) {
                    const years = Object.keys(selectedMitarbeiter.cost_centers).sort((a, b) => Number(b) - Number(a));
                    if (years.length > 0) {
                      kostenstellenTarifId = selectedMitarbeiter.cost_centers[years[0]];
                    }
                  }

                  if (kostenstellenTarifId) {
                    const kostenstellenTarif = kostenstellenTarife.find((kt: any) => kt.id === kostenstellenTarifId);
                    if (kostenstellenTarif?.cost_center_id) {
                      updates.cost_center = kostenstellenTarif.cost_center_id;
                    }
                  }
                }
              } else {
                // Kundenvorgehen: Mitarbeiter optional, Anstellung from employee if available
                if (selectedMitarbeiter.anstellung) {
                  updates.fte_type = selectedMitarbeiter.anstellung;
                }
              }
            }
          } else {
            // Clearing mitarbeiter: for internal projects, allow manual selection again
            if (!isCustomerProject) {
              updates.fte_type = 'intern';
              updates.cost_center = '';
            }
          }
        }

        // --- 5. When FTE_TYPE (Anstellungsart) changes for internal projects without employee ---
        if (field === 'fte_type') {
          const currentProjectId = updates.project_id ?? row.project_id;
          const project = projectsMap.get(currentProjectId);
          const isCustomerProject = project?.project_type === 'customer';
          const currentMitarbeiterId = updates.mitarbeiter_id ?? row.mitarbeiter_id;
          
          // For internal projects without employee: reset cost center when Anstellung changes
          if (!isCustomerProject && !currentMitarbeiterId) {
            updates.cost_center = '';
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
            // Kundenvorgehen: derive profile from ServiceTypeMapping
            const mapping = serviceTypeMappings.find(
              m => m.is_active !== false && (
                m.role_id === selectedCostRate.id ||
                m.role_name === selectedCostRate.name ||
                (m.role_id && m.role_id === selectedCostRate.standard_cost_profile_id)
              )
            );
            
            if (mapping?.standard_cost_profile_id) {
              updates.standard_cost_profile_id = mapping.standard_cost_profile_id;
            } else if (selectedCostRate.standard_cost_profile_id) {
              updates.standard_cost_profile_id = selectedCostRate.standard_cost_profile_id;
            } else {
              updates.standard_cost_profile_id = null;
            }
            
            // Recalculate costs with new profile
            const profileId = updates.standard_cost_profile_id;
            if (profileId) {
              const newPis: Record<string, PeriodData> = {};
              const newSprints: Record<string, PeriodData> = {};
              
              if (row.pis) {
                for (const [piId, piData] of Object.entries(row.pis)) {
                  const pi = pis.find(p => p.id === piId);
                  if (pi && piData) {
                    const costs = calculateCosts(piData.utilization, pi, value as string, currentProjectId, profileId, row.cost_center || null);
                    newPis[piId] = { ...piData, costs };
                  } else { newPis[piId] = piData; }
                }
                updates.pis = newPis;
              }
              
              if (row.sprints) {
                for (const [sprintId, sprintData] of Object.entries(row.sprints)) {
                  const sprint = sprints.find(s => s.id === sprintId);
                  if (sprint && sprintData) {
                    const costs = calculateCosts(sprintData.utilization, sprint, value as string, currentProjectId, profileId, row.cost_center || null);
                    newSprints[sprintId] = { ...sprintData, costs };
                  } else { newSprints[sprintId] = sprintData; }
                }
                updates.sprints = newSprints;
              }
            }
          } else if (!isCustomerProject && selectedCostRate) {
            // Internes Vorgehen: profile from cost_rate
            updates.standard_cost_profile_id = selectedCostRate.standard_cost_profile_id || null;
            
            const newPis: Record<string, PeriodData> = {};
            const newSprints: Record<string, PeriodData> = {};
            
            if (row.pis) {
              for (const [piId, piData] of Object.entries(row.pis)) {
                const pi = pis.find(p => p.id === piId);
                if (pi && piData) {
                  const costs = calculateCosts(piData.utilization, pi, value as string, currentProjectId, updates.standard_cost_profile_id || row.standard_cost_profile_id, row.cost_center || null);
                  newPis[piId] = { ...piData, costs };
                } else { newPis[piId] = piData; }
              }
              updates.pis = newPis;
            }
            
            if (row.sprints) {
              for (const [sprintId, sprintData] of Object.entries(row.sprints)) {
                const sprint = sprints.find(s => s.id === sprintId);
                if (sprint && sprintData) {
                  const costs = calculateCosts(sprintData.utilization, sprint, value as string, currentProjectId, updates.standard_cost_profile_id || row.standard_cost_profile_id, row.cost_center || null);
                  newSprints[sprintId] = { ...sprintData, costs };
                } else { newSprints[sprintId] = sprintData; }
              }
              updates.sprints = newSprints;
            }
          }
        } else {
          updates.standard_cost_profile_id = null;
        }
      }

      // --- 4. When MITARBEITER changes ---
      if (field === 'mitarbeiter_id') {
        const currentProjectId = updates.project_id ?? row.project_id;
        const project = projectsMap.get(currentProjectId);
        const isCustomerProject = project?.project_type === 'customer';
        
        if (value) {
          const selectedMitarbeiter = allMitarbeiter.find(m => m.id === value);

          if (selectedMitarbeiter) {
            if (!isCustomerProject) {
              if (selectedMitarbeiter.anstellung) {
                updates.fte_type = selectedMitarbeiter.anstellung;
              }

              if (selectedMitarbeiter.cost_centers) {
                const currentYear = new Date().getFullYear().toString();
                let kostenstellenTarifId = selectedMitarbeiter.cost_centers[currentYear];

                if (!kostenstellenTarifId) {
                  const years = Object.keys(selectedMitarbeiter.cost_centers).sort((a, b) => Number(b) - Number(a));
                  if (years.length > 0) {
                    kostenstellenTarifId = selectedMitarbeiter.cost_centers[years[0]];
                  }
                }

                if (kostenstellenTarifId) {
                  const kostenstellenTarif = kostenstellenTarife.find((kt: any) => kt.id === kostenstellenTarifId);
                  if (kostenstellenTarif?.cost_center_id) {
                    updates.cost_center = kostenstellenTarif.cost_center_id;
                  }
                }
              }
            } else {
              if (selectedMitarbeiter.anstellung) {
                updates.fte_type = selectedMitarbeiter.anstellung;
              }
            }
          }
        } else {
          if (!isCustomerProject) {
            updates.fte_type = 'intern';
            updates.cost_center = '';
          }
        }
      }

      // --- 5. When FTE_TYPE changes for internal without employee ---
      if (field === 'fte_type') {
        const currentProjectId = updates.project_id ?? row.project_id;
        const project = projectsMap.get(currentProjectId);
        const isCustomerProject = project?.project_type === 'customer';
        const currentMitarbeiterId = updates.mitarbeiter_id ?? row.mitarbeiter_id;
        
        if (!isCustomerProject && !currentMitarbeiterId) {
          updates.cost_center = '';
        }
      }

      return {
        ...prev,
        [rowId]: { ...row, ...updates }
      };
    });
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
      toast.error("Löschen nicht möglich", {
        description: "Diese Planungszeile kann nicht gelöscht werden, da bereits Planungen in laufenden oder vergangenen Perioden existieren. Sie können sie stattdessen deaktivieren."
      });
      return;
    }

    // TODO: Add confirmation dialog
    setIsLoading(true);

    try {
      // Collect all resource plan IDs from the row data
      const resourcePlanIds: string[] = [];

      // Get IDs from PIs
      Object.values(rowData.pis || {}).forEach((periodData: PeriodData) => {
        if (periodData.id) {
          resourcePlanIds.push(periodData.id);
        }
      });

      // Get IDs from Sprints
      Object.values(rowData.sprints || {}).forEach((periodData: PeriodData) => {
        if (periodData.id) {
          resourcePlanIds.push(periodData.id);
        }
      });

      // Delete each resource plan by ID
      for (const id of resourcePlanIds) {
        await fetchAPI(`/api/resource-plans-v2?id=${id}`, z.any(), {
          method: 'DELETE'
        });
      }

      // Remove from local state
      setPlanningData(prev => {
        const newData = { ...prev };
        delete newData[rowId];
        return newData;
      });

      toast.success("Planungszeile erfolgreich gelöscht");

      // Refresh data
      if (selectedProgram?.id) {
        await fetchProgramData(selectedProgram.id);
      }
    } catch (error) {
      console.error("Error deleting row:", error);
      toast.error("Fehler beim Löschen der Planungszeile");
    } finally {
      setIsLoading(false);
    }
  };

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

      return true;
    });
  }, [planningData, draftRows, filterProject, showInactiveRows, hideEmptyRows, viewMode, filteredSprintsForDetail]);

  const periods = viewMode === 'sprint' ? filteredSprintsForDetail : pis;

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
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const periodStart = new Date(period.start_date);
    periodStart.setHours(0, 0, 0, 0);

    // Only allow editing if period hasn't started yet
    return periodStart > today;
  }, []);

  const getAvailableCostRatesForTeam = useCallback((teamId: string | null) => {
    if (!teamId || !teamCostRateAssignments.length || !costRates.length) {
      return [];
    }

    const assignedCostRateIds = teamCostRateAssignments
      .filter((tra: TeamCostRateAssignmentDTO) => tra.team_id === teamId && tra.is_active)
      .map((tra: TeamCostRateAssignmentDTO) => tra.cost_rate_id);

    return costRates.filter((cr: CostRateDTO) => assignedCostRateIds.includes(cr.id!));
  }, [teamCostRateAssignments, costRates]);

  /** Get teams that belong to a specific project */
  const getTeamsForProject = useCallback((projectId: string | null) => {
    if (!projectId) return [];
    // Only show teams directly assigned to this project
    return teams.filter(t => t.project_id === projectId);
  }, [teams]);

  /** Get cost center options filtered by fte_type (intern/extern) for internal projects */
  const getFilteredCostCenterOptions = useCallback((fteType: string | null) => {
    const options = [{ value: "", label: "# (Leer)" }];
    kostenstellenTarife.forEach((kt: any) => {
      // If fteType filter is active, only show matching cost centers
      if (fteType && kt.fte_type && kt.fte_type !== fteType) {
        return; // skip
      }
      const label = kt.name ? `${kt.cost_center_id} - ${kt.name}` : `${kt.cost_center_id} - (KS-Name folgt)`;
      options.push({
        value: kt.cost_center_id,
        label: label
      });
    });
    return options;
  }, [kostenstellenTarife]);

  /** Get the KostenstellenTarif rate for a given cost_center_id */
  const getKostenstellenTarifRate = useCallback((costCenterId: string | null): number => {
    if (!costCenterId) return 0;
    const tarif = kostenstellenTarife.find((kt: any) => kt.cost_center_id === costCenterId);
    if (!tarif || !tarif.yearly_rates) return 0;
    
    const rates = tarif.yearly_rates as Record<string, number>;
    const years = Object.keys(rates).sort((a, b) => parseInt(b) - parseInt(a));
    if (years.length > 0) {
      return rates[years[0]] ?? 0;
    }
    return 0;
  }, [kostenstellenTarife]);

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
                <Select value={programFilter || ""} onValueChange={handleProgramChange}>
                  <SelectTrigger className="h-10"><SelectValue placeholder="Programm wählen..." /></SelectTrigger>
                  <SelectContent>
                    {programs.map(p => (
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

              <div className="flex flex-wrap items-center gap-2 pt-5 ml-auto">
                <Badge variant="outline" className="text-xs">{filteredRows.length} Zeilen</Badge>
                {hideEmptyRows && <Badge variant="secondary" className="text-xs bg-blue-100 text-blue-800">Gefiltert</Badge>}
                {showInactiveRows && <Badge variant="secondary" className="text-xs bg-gray-100 text-gray-800">Inaktive</Badge>}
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
                <div className="flex items-center gap-4">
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
                  <Button onClick={handleAddRow} variant="outline" disabled={isLoading || !selectedProgram}>
                    <Plus className="w-4 h-4 mr-2" />
                    Zeile hinzufügen
                  </Button>
                  <Button onClick={handleSave} disabled={isLoading || !selectedProgram} className="bg-blue-600 hover:bg-blue-700">
                    <Save className="w-4 h-4 mr-2" />
                    {isLoading ? 'Speichert...' : 'Planung speichern'}
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto relative">
                <Table className="min-w-max">
                  <TableHeader className="bg-slate-50">
                    <TableRow>
                      <TableHead
                        ref={colAktionRef}
                        className="text-center sticky bg-slate-50 left-0"
                        style={{ 
                          width: 'fit-content',
                          minWidth: '7rem',
                          zIndex: STICKY_Z_INDEX 
                        }}
                      >
                        Aktion
                      </TableHead>
                      <TableHead
                        ref={colProjektRef}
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
                        ref={colMitarbeiterRef}
                        className="sticky bg-slate-50"
                        style={{ 
                          left: `${stickyColumnPositions.mitarbeiter}px`,
                          width: 'fit-content',
                          minWidth: '160px',
                          zIndex: STICKY_Z_INDEX 
                        }}
                      >
                        Mitarbeiter
                      </TableHead>
                      <TableHead
                        ref={colRolleRef}
                        className="sticky bg-slate-50 shadow-[2px_0_0_rgba(15,23,42,0.10)]"
                        style={{ 
                          left: `${stickyColumnPositions.rolle}px`,
                          width: 'fit-content',
                          minWidth: '160px',
                          zIndex: STICKY_Z_INDEX 
                        }}
                      >
                        Rolle
                      </TableHead>
                      <TableHead className="w-32">Team</TableHead>
                      <TableHead className="w-24 text-center">Anstellung</TableHead>
                      <TableHead className="w-36">Profil</TableHead>
                      <TableHead className="w-32">Kostenstelle</TableHead>
                      <TableHead className="w-26">Kostensatz/h</TableHead>
                      <TableHead className="w-32 text-right">Totalkosten</TableHead>
                      {periods.map(p => (
                        <TableHead key={p.id} colSpan={2} className="text-center border-l min-w-[180px]">
                          {getPeriodName(p)}
                        </TableHead>
                      ))}
                    </TableRow>

                    <TableRow>
                      <TableHead
                        className="sticky bg-slate-50 left-0"
                        style={{ 
                          width: 'fit-content',
                          minWidth: '7rem',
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
                          left: `${stickyColumnPositions.mitarbeiter}px`,
                          width: 'fit-content',
                          minWidth: '160px',
                          zIndex: STICKY_Z_INDEX 
                        }}
                      />
                      <TableHead
                        className="sticky bg-slate-50 shadow-[2px_0_0_rgba(15,23,42,0.10)]"
                        style={{ 
                          left: `${stickyColumnPositions.rolle}px`,
                          width: 'fit-content',
                          minWidth: '160px',
                          zIndex: STICKY_Z_INDEX 
                        }}
                      />
                      <TableHead />
                      <TableHead className="text-center" />
                      <TableHead />
                      <TableHead />
                      <TableHead className="text-center text-gray-500 text-xs" />
                      <TableHead className="text-right text-gray-500" />
                      {periods.map(p => (
                        <React.Fragment key={`${p.id}-sub`}>
                          <TableHead className="text-center border-l text-xs">
                            {inputMode === "percent" ? "Auslastung %" : "Stunden"}
                          </TableHead>
                          <TableHead className="text-center text-xs">Kosten</TableHead>
                        </React.Fragment>
                      ))}
                    </TableRow>
                  </TableHeader>

                  <TableBody>
                    {filteredRows.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={10 + periods.length * 2} className="text-center py-8 text-gray-500">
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
                        } else if (!isCustomerProject) {
                          // Internes Vorgehen: Kostenstellentarif der ausgewählten Kostenstelle
                          const ksRate = getKostenstellenTarifRate(data.cost_center || null);
                          if (ksRate > 0) {
                            billingRate = ksRate;
                          } else {
                            // Fallback to cost_rate billing_rate if no Kostenstellen Tarif
                            billingRate = costRate ? parseFloat(costRate.billing_rate.toString()) : 0;
                          }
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
                                minWidth: '7rem',
                                zIndex: STICKY_Z_INDEX 
                              }}
                            >
                              <div className="flex gap-1 justify-center">
                                {isDraft ? (
                                  data.isConfirmed ? (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="text-red-500 hover:text-red-700 hover:bg-red-50 h-8 w-8 p-0"
                                      onClick={() => handleDeleteDraftRow(key)}
                                      title="Entwurf verwerfen"
                                    >
                                      <X className="h-4 w-4" />
                                    </Button>
                                  ) : (
                                    <>
                                      {data.project_id && data.cost_rate_id && data.team_id && (
                                        // For customer projects: require profile; for internal: require cost_rate only
                                        (() => {
                                          const proj = projectsMap.get(data.project_id);
                                          const isCustomer = proj?.project_type === 'customer';
                                          if (isCustomer) return !!data.standard_cost_profile_id;
                                          return true;
                                        })()
                                      ) && (
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                          className="text-green-500 hover:text-green-700 hover:bg-green-50 h-8 w-8 p-0"
                                          onClick={() => handleConfirmDraftRow(key)}
                                          title="Zeile bestätigen und zur Planung hinzufügen"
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
                                    >
                                      <Check className="h-4 w-4" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="text-red-500 hover:text-red-700 hover:bg-red-50 h-8 w-8 p-0"
                                      onClick={() => handleCancelEdit(key)}
                                      title="Änderungen verwerfen"
                                    >
                                      <X className="h-4 w-4" />
                                    </Button>
                                  </>
                                ) : (
                                  <>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      onClick={() => handleDuplicateRow({ key, data, isDraft })}
                                      className="h-7 w-7 p-0 text-blue-500 hover:text-blue-700 hover:bg-blue-50"
                                      title="Planungszeile duplizieren"
                                    >
                                      <Copy className="w-4 h-4" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      onClick={() => handleEditRow(key)}
                                      className="h-7 w-7 p-0 text-gray-500 hover:text-gray-700 hover:bg-gray-50"
                                      title="Zeile bearbeiten"
                                    >
                                      <Edit className="w-4 h-4" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      onClick={() => {
                                        setPlanningData(prev => ({
                                          ...prev,
                                          [key]: { ...prev[key], is_active: !prev[key].is_active },
                                        }));
                                      }}
                                      className={`h-7 w-7 p-0 ${data.is_active === false
                                        ? "text-green-600 hover:text-green-700 hover:bg-green-50"
                                        : "text-yellow-600 hover:text-yellow-700 hover:bg-yellow-50"
                                        }`}
                                      title={data.is_active === false ? "Planungszeile aktivieren" : "Planungszeile deaktivieren"}
                                    >
                                      {data.is_active === false ? <Power className="w-4 h-4" /> : <PowerOff className="w-4 h-4" />}
                                    </Button>
                                    {canDelete && (
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        onClick={() => handleDeleteRow(key)}
                                        className="h-7 w-7 p-0 text-red-500 hover:text-red-700 hover:bg-red-50"
                                        title="Planungszeile löschen"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </Button>
                                    )}
                                  </>
                                )}
                              </div>
                            </TableCell>

                            <TableCell
                              className={`align-middle py-2 font-medium sticky ${rowBgClass}`}
                              style={{ 
                                left: `${stickyColumnPositions.projekt}px`,
                                width: 'fit-content',
                                minWidth: '120px',
                                zIndex: STICKY_Z_INDEX 
                              }}
                            >
                              {(isDraft || isEditing) ? (
                                <Select
                                  value={data.project_id || ""}
                                  onValueChange={v => (isDraft ? handleUpdateDraftRow(key, "project_id", v) : handleUpdateEditingRow(key, "project_id", v))}
                                  disabled={data.is_active === false}
                                >
                                  <SelectTrigger className="h-7 w-full">
                                    <SelectValue placeholder="Projekt wählen" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {activeProjects.map(p => (
                                      <SelectItem key={p.id} value={p.id!}>
                                        {p.internal_id} - {p.name}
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
                                left: `${stickyColumnPositions.mitarbeiter}px`,
                                width: 'fit-content',
                                minWidth: '160px',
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
                                  />
                                ) : (
                                  <div
                                    className="truncate text-sm"
                                    title={mitarbeiter ? `${mitarbeiter.first_name} ${mitarbeiter.last_name}` : "-"}
                                  >
                                    {mitarbeiter ? `${mitarbeiter.first_name} ${mitarbeiter.last_name}` : "-"}
                                  </div>
                                )}
                              </div>
                            </TableCell>

                            <TableCell
                              className={`align-middle py-2 sticky ${rowBgClass} shadow-[2px_0_0_rgba(15,23,42,0.10)]`}
                              style={{ 
                                left: `${stickyColumnPositions.rolle}px`,
                                width: 'fit-content',
                                minWidth: '160px',
                                zIndex: STICKY_Z_INDEX 
                              }}
                            >
                              <div>
                                {isDraft || isEditing ? (
                                  // Check project type to determine cost rate selection behavior
                                  (() => {
                                    const project = projectsMap.get(data.project_id);
                                    const isCustomerProject = project?.project_type === 'customer';
                                    
                                    return isCustomerProject ? (
                                      // Kundenvorgehen: Rolle selection → auto-derives Einsatzprofil
                                      <Select
                                        value={data.cost_rate_id}
                                        onValueChange={v => (isDraft ? handleUpdateDraftRow(key, "cost_rate_id", v) : handleUpdateEditingRow(key, "cost_rate_id", v))}
                                        disabled={!data.team_id || data.is_active === false}
                                      >
                                        <SelectTrigger className="h-7 w-full">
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
                                      // Internes Vorgehen: Rolle selection
                                      <Select
                                        value={data.cost_rate_id}
                                        onValueChange={v => (isDraft ? handleUpdateDraftRow(key, "cost_rate_id", v) : handleUpdateEditingRow(key, "cost_rate_id", v))}
                                        disabled={!data.team_id || data.is_active === false}
                                      >
                                        <SelectTrigger className="h-7 w-full">
                                          <SelectValue placeholder={!data.team_id ? "Zuerst Team wählen" : "Rolle wählen"} />
                                        </SelectTrigger>
                                        <SelectContent>
                                          {getAvailableCostRatesForTeam(data.team_id).map(cr => (
                                            <SelectItem key={cr.id} value={cr.id!}>
                                              {cr.name} ({cr.rate_type}, CHF {parseFloat(cr.billing_rate.toString()).toFixed(2)}/h)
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

                            <TableCell className="align-middle py-2">
                              {isDraft || isEditing ? (
                                <Select
                                  value={data.team_id}
                                  onValueChange={v => (isDraft ? handleUpdateDraftRow(key, "team_id", v) : handleUpdateEditingRow(key, "team_id", v))}
                                  disabled={!data.project_id || !selectedProgram || data.is_active === false}
                                >
                                  <SelectTrigger className="h-7 w-full">
                                    <SelectValue placeholder={!data.project_id ? "Zuerst Projekt wählen" : "Team wählen"} />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {getTeamsForProject(data.project_id).map(t => (
                                      <SelectItem key={t.id} value={t.id!}>
                                        {t.name}
                                      </SelectItem>
                                    ))}
                                    {data.project_id && getTeamsForProject(data.project_id).length === 0 && (
                                      <SelectItem value="none" disabled>
                                        Keine Teams für dieses Projekt
                                      </SelectItem>
                                    )}
                                  </SelectContent>
                                </Select>
                              ) : (
                                <div className="truncate text-sm" title={team?.name}>
                                  {team?.name || "-"}
                                </div>
                              )}
                            </TableCell>

                            <TableCell className="text-center align-middle py-2">
                              {(() => {
                                const rowProject = projectsMap.get(data.project_id);
                                const isCustomerProj = rowProject?.project_type === 'customer';
                                const hasEmployee = !!data.mitarbeiter_id;
                                
                                if ((isDraft || isEditing) && !isCustomerProj && !hasEmployee) {
                                  // Internal project, no employee → editable Anstellungsart
                                  return (
                                    <Select
                                      value={data.fte_type || "intern"}
                                      onValueChange={v => (isDraft ? handleUpdateDraftRow(key, "fte_type", v) : handleUpdateEditingRow(key, "fte_type", v))}
                                      disabled={data.is_active === false}
                                    >
                                      <SelectTrigger className="h-7 w-full">
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="intern">Intern</SelectItem>
                                        <SelectItem value="extern">Extern</SelectItem>
                                      </SelectContent>
                                    </Select>
                                  );
                                }
                                
                                // All other cases: locked badge (employee selected → from Stammdaten; customer projects)
                                return (
                                  <Badge
                                    className={
                                      data.fte_type === "intern"
                                        ? "bg-green-100 text-green-800 border-green-200"
                                        : "bg-blue-100 text-blue-800 border-blue-200"
                                    }
                                  >
                                    {data.fte_type || "-"}
                                  </Badge>
                                );
                              })()}
                            </TableCell>

                            <TableCell className="align-middle py-2">
                              {isDraft || isEditing ? (
                                (() => {
                                  const rowProject = projectsMap.get(data.project_id);
                                  const isCustomerProject = rowProject?.project_type === 'customer';
                                  
                                  return isCustomerProject ? (
                                    // Kundenvorgehen: Profil is derived from Rolle and NOT editable
                                    (() => {
                                      const profileForDisplay = data.standard_cost_profile_id ? rolesMap.get(data.standard_cost_profile_id) : null;
                                      let rateText = "";
                                      if (profileForDisplay?.yearly_rates && typeof profileForDisplay.yearly_rates === 'object') {
                                        const years = Object.keys(profileForDisplay.yearly_rates).sort((a, b) => parseInt(b) - parseInt(a));
                                        if (years.length > 0) {
                                          const latestYear = years[0];
                                          const rate = profileForDisplay.yearly_rates[latestYear];
                                          rateText = ` (CHF ${typeof rate === 'number' ? rate.toFixed(2) : rate}/h)`;
                                        }
                                      }
                                      return (
                                        <div className="truncate text-sm text-blue-700 bg-blue-50 px-2 py-1 rounded border border-blue-200" title={profileForDisplay ? profileForDisplay.name + rateText : "Wird aus Rolle abgeleitet"}>
                                          {profileForDisplay ? profileForDisplay.name + rateText : (data.cost_rate_id ? "Auto (aus Rolle)" : "–")}
                                        </div>
                                      );
                                    })()
                                  ) : (
                                    // Internes Vorgehen: profile is optional/informational
                                    <Combobox
                                      options={allRoles.map(r => ({ label: r.name, value: r.id! }))}
                                      value={data.standard_cost_profile_id || ""}
                                      onChange={value =>
                                        isDraft ? handleUpdateDraftRow(key, "standard_cost_profile_id", value) : handleUpdateEditingRow(key, "standard_cost_profile_id", value)
                                      }
                                      placeholder="Profil (optional)"
                                      searchPlaceholder="Suche Profil..."
                                      emptyText="Kein Profil gefunden."
                                      disabled={data.is_active === false}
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
                                const isCustomerProj = rowProject?.project_type === 'customer';
                                const hasEmployee = !!data.mitarbeiter_id;
                                
                                if (isDraft || isEditing) {
                                  if (!isCustomerProj && hasEmployee) {
                                    // Internal project with employee → locked Kostenstelle from Stammdaten
                                    const ksLabel = costCenterOptions.find(opt => opt.value === data.cost_center)?.label || data.cost_center || "# (Leer)";
                                    return (
                                      <div className="truncate text-sm text-gray-700 bg-gray-100 px-2 py-1 rounded border border-gray-200" title={`${ksLabel} (aus Stammdaten)`}>
                                        {ksLabel}
                                      </div>
                                    );
                                  }
                                  
                                  if (!isCustomerProj && !hasEmployee) {
                                    // Internal project without employee → filtered by fte_type
                                    return (
                                      <Combobox
                                        options={getFilteredCostCenterOptions(data.fte_type || null)}
                                        value={data.cost_center || ""}
                                        onChange={value => (isDraft ? handleUpdateDraftRow(key, "cost_center", value) : handleUpdateEditingRow(key, "cost_center", value))}
                                        placeholder="# (Leer)"
                                        searchPlaceholder="Suche Kostenstelle..."
                                        emptyText="Keine Kostenstelle gefunden."
                                        disabled={data.is_active === false}
                                      />
                                    );
                                  }
                                  
                                  // Customer project → Kostenstelle not primary, but keep editable
                                  return (
                                    <Combobox
                                      options={costCenterOptions}
                                      value={data.cost_center || ""}
                                      onChange={value => (isDraft ? handleUpdateDraftRow(key, "cost_center", value) : handleUpdateEditingRow(key, "cost_center", value))}
                                      placeholder="# (Leer)"
                                      searchPlaceholder="Suche Kostenstelle..."
                                      emptyText="Keine Kostenstelle gefunden."
                                      disabled={data.is_active === false}
                                    />
                                  );
                                }
                                
                                return (
                                  <div className="truncate text-sm" title={data.cost_center || "# (Leer)"}>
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
                                      : "Billing Rate der Rolle")
                                  : "Kein Kostensatz verfügbar"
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
                                const today = new Date();
                                today.setHours(0, 0, 0, 0);
                                const periodStart = new Date(period.start_date!);
                                periodStart.setHours(0, 0, 0, 0);
                                const isPIInFuture = periodStart > today;

                                if (!isPIInFuture) {
                                  const aggregatedUtilization = getAggregatedUtilizationForPI(period.id!, data);
                                  const aggregatedCosts = getAggregatedCostsForPI(period.id!, data);

                                  if (aggregatedUtilization > 0) {
                                    utilization = aggregatedUtilization;
                                    costs = aggregatedCosts;
                                    isAggregatedFromSprints = true;
                                  } else {
                                    utilization = periodData?.utilization || 0;
                                    costs = periodData?.costs || 0;
                                  }
                                } else {
                                  utilization = periodData?.utilization || 0;
                                  costs = periodData?.costs || 0;
                                }
                              } else {
                                utilization = periodData?.utilization || 0;
                                costs = periodData?.costs || 0;
                              }

                              const isEditable = isPeriodEditable(period, team) && !isAggregatedFromSprints;
                              const canCalculateCosts = data.cost_rate_id && team;
                              const isRowInactive = data.is_active === false;
                              const isDisabled = !isEditable || !canCalculateCosts || isRowInactive;
                              const shouldShowCosts = canCalculateCosts && !isRowInactive;

                              let displayValue = "";
                              if (utilization > 0) {
                                displayValue =
                                  inputMode === "hours"
                                    ? convertPercentToHours(utilization, dailyHours).toFixed(1)
                                    : Math.round(utilization).toString();
                              }

                              const maxValue =
                                inputMode === "hours"
                                  ? data.mitarbeiter_id
                                    ? dailyHours
                                    : undefined
                                  : data.mitarbeiter_id
                                    ? 100
                                    : undefined;

                              const disabledTitle = isAggregatedFromSprints
                                ? "Dieser Wert wird aus Sprints aggregiert und kann nicht direkt bearbeitet werden"
                                : !isPeriodEditable(period, team)
                                  ? "Periode ist bereits gestartet oder liegt in der Vergangenheit"
                                  : !canCalculateCosts
                                    ? "Bitte Team und Kostensatz auswählen"
                                    : isRowInactive
                                      ? "Planungszeile ist inaktiv"
                                      : "";

                              return (
                                <React.Fragment key={`${key}-${period.id}`}>
                                  <TableCell className="border-l align-middle py-2 text-center">
                                    <Input
                                      type="number"
                                      step={inputMode === "hours" ? "0.1" : "1"}
                                      min="0"
                                      max={maxValue}
                                      className={`w-16 h-7 text-center ${isAggregatedFromSprints ? "bg-blue-50 font-semibold" : ""}`}
                                      value={displayValue}
                                      disabled={isDisabled}
                                      title={disabledTitle}
                                      onChange={e => {
                                        const inputValue = parseFloat(e.target.value) || 0;
                                        const percentValue = inputMode === "hours" ? convertHoursToPercent(inputValue, dailyHours) : inputValue;
                                        handleUpdatePlanningValue(key, period.id!, percentValue, isDraft);
                                      }}
                                    />
                                  </TableCell>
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
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Calendar className="w-5 h-5" />
            PI für Detailplanung auswählen
          </DialogTitle>
          <DialogDescription>
            Wählen Sie das Program Increment, dessen Sprints Sie in der Detailplanung bearbeiten möchten.
            Die PI-Werte werden automatisch in die zukünftigen Sprints übertragen, sofern diese noch keine eigenen Werte haben.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2 mt-2">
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
    </>
  );
}
