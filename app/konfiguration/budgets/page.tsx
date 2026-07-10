"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useSearchParams } from "next/navigation";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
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
  PieChart,
  Save,
  Briefcase,
  BarChart,
  Layers,
  Loader2,
} from "lucide-react";
import { fetchAPI } from "@/lib/api";
import { getSharedFilters, setSharedFilters, getBudgetplanungFilters, setBudgetplanungFilters } from "@/lib/session-filters";
import {
  ProgramDTO,
  ProjectDTO,
  BudgetDTO,
  ServiceType,
  UserDTO,
  ProgramDTOArraySchema,
  ProjectDTOArraySchema,
  BudgetDTOArraySchema,
  UserDTOSchema,
} from "@/lib/types";
import BudgetCostCentersTab from "@/components/budgets/budget-cost-centers-tab";
import BudgetEpicsTab from "@/components/budgets/budget-epics-tab";
import BudgetProgramTab from "@/components/budgets/budget-program-tab";
import BudgetProjectTab from "@/components/budgets/budget-project-tab";
import { useOptionalUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { usePermissions } from "@/hooks/use-permissions";

interface YearlyBudget {
  budget: number;
  approvedBudget: number;
}

interface ServiceTypeBudget {
  totalBudget: number;
  totalApprovedBudget: number;
  yearlyBudgets: Record<number, YearlyBudget>;
}

interface BudgetDataState {
  programBudgets: Record<ServiceType, ServiceTypeBudget>;
  projectBudgets: Record<string, Record<ServiceType, ServiceTypeBudget>>;
}

export default function BudgetsPage() {
  const searchParams = useSearchParams();
  const { setHasUnsavedChanges } = useOptionalUnsavedChanges();
  const { isProgramLocked, assignedProgramId, canWrite } = usePermissions();
  const canWriteBudgetProgram = canWrite("konfiguration.budget.programm");
  const [programs, setPrograms] = useState<ProgramDTO[]>([]);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [selectedProgram, setSelectedProgram] = useState<string>("");
  const [selectedProject, setSelectedProject] = useState<string>("__all__");
  const [activeTab, setActiveTab] = useState<string>("program");
  const [activeYears, setActiveYears] = useState<Set<number>>(new Set());
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [showDeltaWarning, setShowDeltaWarning] = useState(false);
  const [deltaWarningMessages, setDeltaWarningMessages] = useState<string[]>([]);
  const [budgetData, setBudgetData] = useState<BudgetDataState>({
    programBudgets: {} as Record<ServiceType, ServiceTypeBudget>,
    projectBudgets: {},
  });
  const [programViewFilter, setProgramViewFilter] = useState<"all" | "budget" | "approved">("all");
  const [projectViewFilter, setProjectViewFilter] = useState<"all" | "budget" | "approved">("all");
  const [initialProgramLoaded, setInitialProgramLoaded] = useState(false);

  // Track unsaved changes - only track actual user modifications, not data loading
  // We use a simple flag approach: mark as dirty when user makes changes, clear on save/load
  const [hasUserModifications, setHasUserModifications] = useState(false);
  
  // State for program change confirmation dialog
  const [showProgramChangeWarning, setShowProgramChangeWarning] = useState(false);
  const [pendingProgramChange, setPendingProgramChange] = useState<string | null>(null);

  // Whether the Epics tab currently has an existing epic open in edit mode.
  // Reported up from BudgetEpicsTab. Used to gate a program-filter switch
  // behind a dedicated confirmation dialog (the switch resets Projekt /
  // Kostenträger and reassigns the epic to the newly selected program).
  const [epicTabIsEditing, setEpicTabIsEditing] = useState(false);
  // Holds the newly selected program id while we wait for the user to confirm
  // switching the program during epic editing.
  const [pendingEpicProgramChange, setPendingEpicProgramChange] = useState<string | null>(null);

  // Update global unsaved changes state based on user modifications
  useEffect(() => {
    setHasUnsavedChanges(hasUserModifications);
  }, [hasUserModifications, setHasUnsavedChanges]);

  // Reset user modifications flag when data is reloaded (program change or after save)
  const resetUserModifications = useCallback(() => {
    setHasUserModifications(false);
  }, []);

  // Handler for program change - checks for unsaved changes first
  const handleProgramChange = useCallback((newProgramId: string) => {
    if (newProgramId === selectedProgram) return;
    // Programmleiter cannot change the program filter
    if (isProgramLocked) return;

    // Special case: an existing epic is currently open in edit mode on the
    // Epics tab. Switching the program here has side effects (the epic gets
    // reassigned to the new program and its Projekt/Kostenträger selections are
    // reset), so we must NOT apply the switch yet – we ask for confirmation
    // first and only switch once the user clicks "Fortfahren".
    if (activeTab === "epics" && epicTabIsEditing) {
      setPendingEpicProgramChange(newProgramId);
      return;
    }

    // Check if there are unsaved changes
    if (hasUserModifications) {
      // Show confirmation dialog
      setPendingProgramChange(newProgramId);
      setShowProgramChangeWarning(true);
    } else {
      // No changes, switch directly
      setSelectedProgram(newProgramId);
    }
  }, [selectedProgram, hasUserModifications, isProgramLocked, activeTab, epicTabIsEditing]);

  // Confirm switching the program while editing an epic – actually apply the
  // switch now. The Epics tab will react to the new programId, reset its
  // Projekt/Kostenträger selections and keep the epic open for editing.
  const confirmEpicProgramChange = useCallback(() => {
    if (pendingEpicProgramChange) {
      setSelectedProgram(pendingEpicProgramChange);
    }
    setPendingEpicProgramChange(null);
  }, [pendingEpicProgramChange]);

  // Cancel switching the program while editing an epic – do nothing. Because
  // the Programm select is controlled by `selectedProgram`, it automatically
  // snaps back to the current program, so no switch ever takes place.
  const cancelEpicProgramChange = useCallback(() => {
    setPendingEpicProgramChange(null);
  }, []);

  // Stable callback for the Epics tab to report its edit-mode state.
  const handleEpicEditingChange = useCallback((isEditing: boolean) => {
    setEpicTabIsEditing(isEditing);
  }, []);

  // Confirm program change (discard changes)
  const confirmProgramChange = useCallback(() => {
    if (pendingProgramChange) {
      setHasUserModifications(false);
      setHasUnsavedChanges(false);
      setSelectedProgram(pendingProgramChange);
      setPendingProgramChange(null);
      setShowProgramChangeWarning(false);
    }
  }, [pendingProgramChange, setHasUnsavedChanges]);

  // Cancel program change
  const cancelProgramChange = useCallback(() => {
    setPendingProgramChange(null);
    setShowProgramChangeWarning(false);
  }, []);
  
  // Reset after successful save
  const resetAfterSave = useCallback(() => {
    setHasUserModifications(false);
    setHasUnsavedChanges(false);
  }, [setHasUnsavedChanges]);

  // Load session filters on mount, with URL parameter taking priority
  useEffect(() => {
    // Check for URL tab parameter first (takes priority)
    const urlTab = searchParams.get('tab');
    if (urlTab && ['program', 'projects', 'cost-centers', 'epics'].includes(urlTab)) {
      setActiveTab(urlTab);
    } else {
      // Fall back to session filters
      const budgetFilters = getBudgetplanungFilters();
      if (budgetFilters.activeTab) {
        setActiveTab(budgetFilters.activeTab);
      }
    }
    
    const budgetFilters = getBudgetplanungFilters();
    if (budgetFilters.programViewFilter) {
      setProgramViewFilter(budgetFilters.programViewFilter);
    }
    if (budgetFilters.projectViewFilter) {
      setProjectViewFilter(budgetFilters.projectViewFilter);
    }
    if (budgetFilters.selectedProject) {
      setSelectedProject(budgetFilters.selectedProject);
    }
  }, [searchParams]);

  // Save activeTab to session when it changes
  const handleTabChange = useCallback((tab: string) => {
    setActiveTab(tab);
    setBudgetplanungFilters({ activeTab: tab });
  }, []);

  // Save selectedProject to session when it changes
  const handleProjectChange = useCallback((projectId: string) => {
    setSelectedProject(projectId);
    setBudgetplanungFilters({ selectedProject: projectId });
  }, []);

  // Save activeYears to session when they change
  useEffect(() => {
    if (activeYears.size > 0) {
      setBudgetplanungFilters({ activeYears: Array.from(activeYears) });
    }
  }, [activeYears]);

  // Save programViewFilter to session when it changes
  const handleProgramViewFilterChange = useCallback((filter: "all" | "budget" | "approved") => {
    setProgramViewFilter(filter);
    setBudgetplanungFilters({ programViewFilter: filter });
  }, []);

  // Save projectViewFilter to session when it changes
  const handleProjectViewFilterChange = useCallback((filter: "all" | "budget" | "approved") => {
    setProjectViewFilter(filter);
    setBudgetplanungFilters({ projectViewFilter: filter });
  }, []);

  const getProgramYears = useCallback((program: ProgramDTO): number[] => {
    if (!program.start_date || !program.end_date) return [];

    const startYear = new Date(program.start_date).getFullYear();
    const endYear = new Date(program.end_date).getFullYear();

    const years: number[] = [];
    for (let year = startYear; year <= endYear; year++) {
      years.push(year);
    }
    return years;
  }, []);

  // Initialize active years when program changes
  // useSessionFilters parameter controls whether to use saved session filters or default to current+future years
  const initializeActiveYears = useCallback((program: ProgramDTO, useSessionFilters: boolean = false) => {
    const allYears = getProgramYears(program);
    const currentYear = new Date().getFullYear();
    
    // Only check session filters on initial page load, not on program change
    if (useSessionFilters) {
      const budgetFilters = getBudgetplanungFilters();
      if (budgetFilters.activeYears && budgetFilters.activeYears.length > 0) {
        // Filter saved years to only include valid years for this program
        const validSavedYears = budgetFilters.activeYears.filter(y => allYears.includes(y));
        if (validSavedYears.length > 0) {
          setActiveYears(new Set(validSavedYears));
          return;
        }
      }
    }
    
    // Default: Filter years from current year to future
    const defaultActiveYears = allYears.filter(year => year >= currentYear);
    
    // If no future years, use all years
    if (defaultActiveYears.length === 0) {
      setActiveYears(new Set(allYears));
    } else {
      setActiveYears(new Set(defaultActiveYears));
    }
  }, [getProgramYears]);

  const toggleYearActive = useCallback((year: number) => {
    setActiveYears(prev => {
      const newSet = new Set(prev);
      if (newSet.has(year)) {
        newSet.delete(year);
      } else {
        newSet.add(year);
      }
      return newSet;
    });
  }, []);

  const isProjectYearEditable = useCallback(
    (project: ProjectDTO, year: number): boolean => {
      if (!project.start_date || !project.end_date) return false;

      const projectStartYear = new Date(project.start_date).getFullYear();
      const projectEndYear = new Date(project.end_date).getFullYear();

      return year >= projectStartYear && year <= projectEndYear;
    },
    []
  );

  const initializeBudgetData = useCallback(
    (projectsData: ProjectDTO[], budgetsData: BudgetDTO[]) => {
      const program = programs.find((p) => p.id === selectedProgram);
      if (!program) return;

      const years = getProgramYears(program);
      const newBudgetData: BudgetDataState = {
        programBudgets: {} as Record<ServiceType, ServiceTypeBudget>,
        projectBudgets: {},
      };

      // Initialize program budgets
      (["eigenleistung", "fremdleistung"] as ServiceType[]).forEach(
        (serviceType) => {
          newBudgetData.programBudgets[serviceType] = {
            totalBudget: 0,
            totalApprovedBudget: 0,
            yearlyBudgets: {},
          };
          years.forEach((year) => {
            newBudgetData.programBudgets[serviceType].yearlyBudgets[year] = {
              budget: 0,
              approvedBudget: 0,
            };
          });
        }
      );

      // Initialize project budgets
      projectsData.forEach((project) => {
        if (!project.id) return;
        newBudgetData.projectBudgets[project.id] = {} as Record<
          ServiceType,
          ServiceTypeBudget
        >;
        (["eigenleistung", "fremdleistung"] as ServiceType[]).forEach(
          (serviceType) => {
            newBudgetData.projectBudgets[project.id!][serviceType] = {
              totalBudget: 0,
              totalApprovedBudget: 0,
              yearlyBudgets: {},
            };
            years.forEach((year) => {
              newBudgetData.projectBudgets[project.id!][
                serviceType
              ].yearlyBudgets[year] = {
                budget: 0,
                approvedBudget: 0,
              };
            });
          }
        );
      });

      // Load existing budget data
      budgetsData.forEach((budget) => {
        const serviceType = budget.service_type || "eigenleistung";
        if (budget.project_id) {
          // Project budget
          if (
            newBudgetData.projectBudgets[budget.project_id] &&
            newBudgetData.projectBudgets[budget.project_id][serviceType]
          ) {
            if (budget.period_type === "year" && budget.year) {
              if (
                !newBudgetData.projectBudgets[budget.project_id][serviceType]
                  .yearlyBudgets[budget.year]
              ) {
                newBudgetData.projectBudgets[budget.project_id][
                  serviceType
                ].yearlyBudgets[budget.year] = {
                  budget: 0,
                  approvedBudget: 0,
                };
              }
              newBudgetData.projectBudgets[budget.project_id][
                serviceType
              ].yearlyBudgets[budget.year].budget = budget.amount || 0;
              newBudgetData.projectBudgets[budget.project_id][
                serviceType
              ].yearlyBudgets[budget.year].approvedBudget =
                budget.approved_amount || 0;
            } else {
              newBudgetData.projectBudgets[budget.project_id][
                serviceType
              ].totalBudget = budget.amount || 0;
              newBudgetData.projectBudgets[budget.project_id][
                serviceType
              ].totalApprovedBudget = budget.approved_amount || 0;
            }
          }
        } else {
          // Program budget
          if (budget.period_type === "year" && budget.year) {
            if (
              !newBudgetData.programBudgets[serviceType].yearlyBudgets[
                budget.year
              ]
            ) {
              newBudgetData.programBudgets[serviceType].yearlyBudgets[
                budget.year
              ] = { budget: 0, approvedBudget: 0 };
            }
            newBudgetData.programBudgets[serviceType].yearlyBudgets[
              budget.year
            ].budget = budget.amount || 0;
            newBudgetData.programBudgets[serviceType].yearlyBudgets[
              budget.year
            ].approvedBudget = budget.approved_amount || 0;
          } else {
            newBudgetData.programBudgets[serviceType].totalBudget =
              budget.amount || 0;
            newBudgetData.programBudgets[serviceType].totalApprovedBudget =
              budget.approved_amount || 0;
          }
        }
      });

      setBudgetData(newBudgetData);
    },
    [programs, selectedProgram, getProgramYears]
  );

  const loadPrograms = useCallback(async () => {
    const [data, currentUser] = await Promise.all([
      fetchAPI<ProgramDTO[]>(
        "/api/programs?is_active=true",
        ProgramDTOArraySchema
      ),
      fetchAPI<UserDTO>("/api/user/me", UserDTOSchema),
    ]);

    setPrograms(data);
    if (data.length > 0 && !selectedProgram) {
      const shared = getSharedFilters();
      const urlProgramId = searchParams.get("program_id");
      let programToSelect: string | undefined;

      // Priority: locked program (programmleiter) > URL param > shared session > user default > first program
      if (isProgramLocked && assignedProgramId && data.find(p => p.id === assignedProgramId)) {
        programToSelect = assignedProgramId;
      } else if (urlProgramId && data.find(p => p.id === urlProgramId)) {
        programToSelect = urlProgramId;
      } else if (shared.program && data.find(p => p.id === shared.program)) {
        programToSelect = shared.program;
      } else if (currentUser?.default_program_id) {
        const defaultProgram = data.find(p => p.id === currentUser.default_program_id);
        programToSelect = defaultProgram ? defaultProgram.id! : data[0].id!;
      } else if (data[0].id) {
        programToSelect = data[0].id;
      }
      
      if (programToSelect) {
        setSelectedProgram(programToSelect);
        const selectedProg = data.find(p => p.id === programToSelect);
        if (selectedProg) {
          // On initial load, use session filters if available
          initializeActiveYears(selectedProg, true);
          setInitialProgramLoaded(true);
        }
      }
    }
    setIsLoading(false);
  }, [selectedProgram, initializeActiveYears, searchParams, isProgramLocked, assignedProgramId]);

  // Persist program selection to shared session
  useEffect(() => {
    if (!selectedProgram) return;
    setSharedFilters({ program: selectedProgram, project: selectedProject });
  }, [selectedProgram, selectedProject]);

  // Initialize active years when program changes (after initial load)
  useEffect(() => {
    // Skip if initial program hasn't been loaded yet (handled in loadPrograms)
    if (!initialProgramLoaded) return;
    
    if (selectedProgram) {
      const program = programs.find(p => p.id === selectedProgram);
      if (program) {
        // On manual program change, always use default (current + future years)
        initializeActiveYears(program, false);
      }
    }
  }, [selectedProgram, programs, initializeActiveYears, initialProgramLoaded]);

  const loadProgramData = useCallback(async () => {
    if (!selectedProgram) return;

    const projectsData = await fetchAPI<ProjectDTO[]>(
      `/api/projects?program_id=${selectedProgram}&is_active=true`,
      ProjectDTOArraySchema
    );

    const budgetsData = await fetchAPI<BudgetDTO[]>(
      `/api/budgets?program_id=${selectedProgram}`,
      BudgetDTOArraySchema
    );

    setProjects(projectsData);

    // If the currently selected project does not belong to the freshly loaded
    // program (e.g. the program was switched on another page), fall back to
    // "Alle Projekte" so the view reflects the new program's projects.
    setSelectedProject((current) => {
      if (current === "__all__") return current;
      const stillExists = projectsData.some((p) => p.id === current);
      if (stillExists) return current;
      setBudgetplanungFilters({ selectedProject: "__all__" });
      return "__all__";
    });

    // Initialize budget data structure
    initializeBudgetData(projectsData, budgetsData);
  }, [selectedProgram, initializeBudgetData]);

  useEffect(() => {
    loadPrograms();
  }, [loadPrograms]);

  useEffect(() => {
    if (selectedProgram) {
      loadProgramData();
    }
  }, [selectedProgram, loadProgramData]);

  const updateBudgetValue = useCallback((path: string, value: number) => {
    setHasUserModifications(true);
    setBudgetData((prev) => {
      const newData = { ...prev };
      const pathParts = path.split(".");
      let current: Record<string, unknown> = newData as unknown as Record<
        string,
        unknown
      >;

      for (let i = 0; i < pathParts.length - 1; i++) {
        if (!current[pathParts[i]]) {
          current[pathParts[i]] = {};
        }
        current = current[pathParts[i]] as Record<string, unknown>;
      }

      current[pathParts[pathParts.length - 1]] = value;
      return newData;
    });
  }, []);

  const updateCombinedBudgetValue = useCallback(
    (basePath: string, field: string, value: number) => {
      setHasUserModifications(true);
      setBudgetData((prev) => {
        const newData = { ...prev };
        const pathParts = basePath.split(".");
        let current: Record<string, unknown> = newData as unknown as Record<
          string,
          unknown
        >;

        for (let i = 0; i < pathParts.length; i++) {
          if (!current[pathParts[i]]) current[pathParts[i]] = {};
          current = current[pathParts[i]] as Record<string, unknown>;
        }

        const eigenleistungPath = field;
        const fremdleistungPath = field;

        const getNested = (obj: Record<string, unknown>, path: string): number => {
          const parts = path.split(".");
          let temp: unknown = obj;
          for (const part of parts) {
            if (temp === undefined || temp === null) return 0;
            temp = (temp as Record<string, unknown>)[part];
          }
          return (temp as number) || 0;
        };

        const setNested = (
          obj: Record<string, unknown>,
          path: string,
          val: number
        ) => {
          const parts = path.split(".");
          let temp: Record<string, unknown> = obj;
          for (let i = 0; i < parts.length - 1; i++) {
            const part = parts[i];
            if (!temp[part]) temp[part] = {};
            temp = temp[part] as Record<string, unknown>;
          }
          temp[parts[parts.length - 1]] = val;
        };

        if (!current.eigenleistung) current.eigenleistung = {};
        if (!current.fremdleistung) current.fremdleistung = {};

        const oldEigen = getNested(
          current.eigenleistung as Record<string, unknown>,
          eigenleistungPath
        );
        const oldFremd = getNested(
          current.fremdleistung as Record<string, unknown>,
          fremdleistungPath
        );
        const oldTotal = oldEigen + oldFremd;

        const diff = value - oldTotal;

        if (oldTotal === 0) {
          // Distribute 50/50
          setNested(
            current.eigenleistung as Record<string, unknown>,
            eigenleistungPath,
            value / 2
          );
          setNested(
            current.fremdleistung as Record<string, unknown>,
            fremdleistungPath,
            value / 2
          );
        } else {
          // Distribute proportionally
          const ratioEigen = oldEigen / oldTotal;
          const ratioFremd = oldFremd / oldTotal;

          setNested(
            current.eigenleistung as Record<string, unknown>,
            eigenleistungPath,
            oldEigen + diff * ratioEigen
          );
          setNested(
            current.fremdleistung as Record<string, unknown>,
            fremdleistungPath,
            oldFremd + diff * ratioFremd
          );
        }

        return newData;
      });
    },
    []
  );

  // Calculate budget deltas for validation
  const calculateBudgetDeltas = useCallback(() => {
    const warnings: string[] = [];
    const program = programs.find((p) => p.id === selectedProgram);
    if (!program) return warnings;

    const allYears = getProgramYears(program);
    
    // Check program budget deltas
    (["eigenleistung", "fremdleistung"] as ServiceType[]).forEach((serviceType) => {
      const data = budgetData.programBudgets[serviceType];
      if (!data) return;

      const totalBudget = data.totalBudget || 0;
      let yearlyBudgetSum = 0;
      let yearlyApprovedSum = 0;

      allYears.forEach((year) => {
        yearlyBudgetSum += data.yearlyBudgets[year]?.budget || 0;
        yearlyApprovedSum += data.yearlyBudgets[year]?.approvedBudget || 0;
      });

      if (yearlyBudgetSum > totalBudget + 0.01) {
        const delta = yearlyBudgetSum - totalBudget;
        const label = serviceType === "eigenleistung" ? "Eigenleistung" : "Fremdleistung";
        warnings.push(`Programm ${label}: Jahresbudgets überschreiten Budget (Total) um CHF ${delta.toLocaleString("de-CH")}`);
      }

      if (yearlyApprovedSum > totalBudget + 0.01) {
        const delta = yearlyApprovedSum - totalBudget;
        const label = serviceType === "eigenleistung" ? "Eigenleistung" : "Fremdleistung";
        warnings.push(`Programm ${label}: Freigegebene Budgets überschreiten Budget (Total) um CHF ${delta.toLocaleString("de-CH")}`);
      }
    });

    // Check project budget deltas
    for (const project of projects) {
      if (!project.id) continue;
      const projectBudget = budgetData.projectBudgets[project.id];
      if (!projectBudget) continue;

      (["eigenleistung", "fremdleistung"] as ServiceType[]).forEach((serviceType) => {
        const data = projectBudget[serviceType];
        if (!data) return;

        const totalBudget = data.totalBudget || 0;
        let yearlyBudgetSum = 0;
        let yearlyApprovedSum = 0;

        allYears.forEach((year) => {
          yearlyBudgetSum += data.yearlyBudgets[year]?.budget || 0;
          yearlyApprovedSum += data.yearlyBudgets[year]?.approvedBudget || 0;
        });

        if (yearlyBudgetSum > totalBudget + 0.01) {
          const delta = yearlyBudgetSum - totalBudget;
          const label = serviceType === "eigenleistung" ? "Eigenleistung" : "Fremdleistung";
          warnings.push(`Projekt "${project.name}" ${label}: Jahresbudgets überschreiten Budget (Total) um CHF ${delta.toLocaleString("de-CH")}`);
        }

        if (yearlyApprovedSum > totalBudget + 0.01) {
          const delta = yearlyApprovedSum - totalBudget;
          const label = serviceType === "eigenleistung" ? "Eigenleistung" : "Fremdleistung";
          warnings.push(`Projekt "${project.name}" ${label}: Freigegebene Budgets überschreiten Budget (Total) um CHF ${delta.toLocaleString("de-CH")}`);
        }
      });
    }

    return warnings;
  }, [programs, projects, selectedProgram, budgetData, getProgramYears]);

  const performSave = useCallback(async () => {
    if (!selectedProgram) {
      alert("Kein Programm ausgewählt.");
      return;
    }

    setIsSaving(true);

    try {
      const budgetRecords: BudgetDTO[] = [];

      // Convert program budgets to BudgetDTO records
      for (const serviceType of ["eigenleistung", "fremdleistung"] as ServiceType[]) {
        const programBudget = budgetData.programBudgets[serviceType];
        if (!programBudget) continue;

        // Create total budget record
        budgetRecords.push({
          program_id: selectedProgram,
          project_id: null,
          name: `${selectedProgram}-${serviceType}-total`,
          service_type: serviceType,
          period_type: "total",
          amount: programBudget.totalBudget || 0,
          approved_amount: programBudget.totalApprovedBudget || 0,
          status: "planned",
          is_active: true,
        });

        // Create yearly budget records
        for (const [year, yearBudget] of Object.entries(programBudget.yearlyBudgets)) {
          budgetRecords.push({
            program_id: selectedProgram,
            project_id: null,
            name: `${selectedProgram}-${serviceType}-${year}`,
            service_type: serviceType,
            period_type: "year",
            year: parseInt(year),
            amount: yearBudget.budget || 0,
            approved_amount: yearBudget.approvedBudget || 0,
            status: "planned",
            is_active: true,
          });
        }
      }

      // Convert project budgets to BudgetDTO records
      for (const [projectId, projectBudget] of Object.entries(budgetData.projectBudgets)) {
        for (const serviceType of ["eigenleistung", "fremdleistung"] as ServiceType[]) {
          const serviceBudget = projectBudget[serviceType];
          if (!serviceBudget) continue;

          // Create total budget record
          budgetRecords.push({
            program_id: selectedProgram,
            project_id: projectId,
            name: `${projectId}-${serviceType}-total`,
            service_type: serviceType,
            period_type: "total",
            amount: serviceBudget.totalBudget || 0,
            approved_amount: serviceBudget.totalApprovedBudget || 0,
            status: "planned",
            is_active: true,
          });

          // Create yearly budget records
          for (const [year, yearBudget] of Object.entries(serviceBudget.yearlyBudgets)) {
            budgetRecords.push({
              program_id: selectedProgram,
              project_id: projectId,
              name: `${projectId}-${serviceType}-${year}`,
              service_type: serviceType,
              period_type: "year",
              year: parseInt(year),
              amount: yearBudget.budget || 0,
              approved_amount: yearBudget.approvedBudget || 0,
              status: "planned",
              is_active: true,
            });
          }
        }
      }

      // Use the new bulk-save endpoint for a single request
      const response = await fetch("/api/budgets/bulk-save", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          program_id: selectedProgram,
          budgets: budgetRecords,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(
          errorData.error || errorData.details || response.statusText
        );
      }

      // Reset the user modifications flag after successful save
      resetAfterSave();

      // Reload budgets
      await loadProgramData();
    } catch (error) {
      console.error("Error saving budgets:", error);
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      alert(`Fehler beim Speichern der Budgets:\n\n${errorMessage}`);
    } finally {
      setIsSaving(false);
    }
  }, [selectedProgram, budgetData, loadProgramData, resetAfterSave]);

  const saveBudgets = useCallback(async () => {
    if (!selectedProgram) {
      alert("Kein Programm ausgewählt.");
      return;
    }

    // Check for budget deltas
    const warnings = calculateBudgetDeltas();
    
    if (warnings.length > 0) {
      setDeltaWarningMessages(warnings);
      setShowDeltaWarning(true);
    } else {
      await performSave();
    }
  }, [selectedProgram, calculateBudgetDeltas, performSave]);

  // These must be before the early return to maintain hooks order
  const selectedProgramData = programs.find((p) => p.id === selectedProgram);
  const years = selectedProgramData ? getProgramYears(selectedProgramData) : [];
  
  const filteredYears = useMemo(() => years.filter(y => activeYears.has(y)), [years, activeYears]);
  
  const filteredProjects = useMemo(() => {
    if (selectedProject === "__all__") return projects;
    return projects.filter(p => p.id === selectedProject);
  }, [projects, selectedProject]);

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

  return (
    <div className="min-h-screen gradient-bg p-6">
        <div className="max-w-7xl mx-auto">
          <div className="flex justify-between items-center mb-8">
            <div>
              <h1 className="text-3xl font-bold text-gray-900 mb-2">
                Budget-Planung
              </h1>
            </div>
            <Button
              onClick={saveBudgets}
              className="bg-gradient-to-r from-green-600 to-green-700"
              disabled={isSaving || !canWriteBudgetProgram}
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Speichern...
                </>
              ) : (
                <>
                  <Save className="w-4 h-4 mr-2" />
                  Budgets speichern
                </>
              )}
            </Button>
          </div>

          {/* Delta Warning Dialog */}
          <AlertDialog open={showDeltaWarning} onOpenChange={setShowDeltaWarning}>
            <AlertDialogContent className="max-w-lg">
              <AlertDialogHeader>
                <AlertDialogTitle className="text-orange-600">Budget-Überschreitungen erkannt</AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="space-y-2">
                    <p className="text-gray-700">
                      Es wurden folgende Abweichungen festgestellt:
                    </p>
                    <ul className="list-disc pl-5 space-y-1 text-sm text-gray-600 max-h-60 overflow-y-auto">
                      {deltaWarningMessages.map((msg, index) => (
                        <li key={index}>{msg}</li>
                      ))}
                    </ul>
                    <p className="text-gray-700 font-medium pt-2">
                      Möchten Sie die Budgets trotzdem speichern?
                    </p>
                  </div>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={isSaving}>Abbrechen</AlertDialogCancel>
                <AlertDialogAction
                  onClick={async () => {
                    setShowDeltaWarning(false);
                    await performSave();
                  }}
                  className="bg-orange-600 hover:bg-orange-700"
                  disabled={isSaving}
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Speichern...
                    </>
                  ) : (
                    "Trotzdem speichern"
                  )}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          {/* Program Change Warning Dialog */}
          <AlertDialog open={showProgramChangeWarning} onOpenChange={setShowProgramChangeWarning}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle className="text-amber-600">Nicht gespeicherte Änderungen</AlertDialogTitle>
                <AlertDialogDescription>
                  Du hast nicht gespeicherte Änderungen. Wenn Du das Programm wechselst, gehen diese Änderungen verloren.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel onClick={cancelProgramChange}>Abbrechen</AlertDialogCancel>
                <AlertDialogAction
                  onClick={confirmProgramChange}
                  className="bg-amber-600 hover:bg-amber-700"
                >
                  Programm wechseln
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          {/* Program switch while editing an epic – confirmation dialog */}
          <AlertDialog
            open={pendingEpicProgramChange !== null}
            onOpenChange={(open) => {
              if (!open) cancelEpicProgramChange();
            }}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Programm wechseln?</AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="space-y-2">
                    <p>
                      Du bearbeitest gerade ein Epic und möchtest ein anderes
                      Programm auswählen.
                    </p>
                    <p>Wenn Du fortfährst, hat das folgende Auswirkungen:</p>
                    <ul className="list-disc pl-5 space-y-1">
                      <li>
                        Das Epic wird beim Speichern dem neu ausgewählten
                        Programm zugeordnet.
                      </li>
                      <li>
                        Die aktuelle Auswahl für <strong>Projekt</strong> und{" "}
                        <strong>Kostenträger</strong> wird zurückgesetzt, da
                        diese nicht zum neuen Programm gehören. Du musst beide
                        neu auswählen.
                      </li>
                    </ul>
                    <p>Möchtest Du fortfahren?</p>
                  </div>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel onClick={cancelEpicProgramChange}>
                  Abbrechen
                </AlertDialogCancel>
                <AlertDialogAction onClick={confirmEpicProgramChange}>
                  Fortfahren
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          {isSaving && (
            <div className="fixed inset-0 bg-black/20 z-50 flex items-center justify-center">
              <div className="bg-white rounded-lg p-6 shadow-xl flex items-center gap-3">
                <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                <span className="text-lg font-medium">Budgets werden gespeichert...</span>
              </div>
            </div>
          )}

          {/* Filter Section */}
          <Card className="glass-effect mb-6">
            <CardContent className="pt-6">
              <div className="grid md:grid-cols-3 gap-4">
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
                      {programs.map((program) => (
                        <SelectItem key={program.id} value={program.id!}>
                          {program.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="project-select">Projekt</Label>
                  <Select value={selectedProject} onValueChange={handleProjectChange}>
                    <SelectTrigger>
                      <SelectValue placeholder="Alle Projekte" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__all__">Alle Projekte</SelectItem>
                      {projects.map((project) => (
                        <SelectItem key={project.id} value={project.id!}>
                          {project.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Aktive Jahre</Label>
                  <div className="flex flex-wrap gap-2">
                    {years.map((year) => {
                      const isActive = activeYears.has(year);
                      return (
                        <button
                          key={year}
                          onClick={() => toggleYearActive(year)}
                          className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                            isActive 
                              ? 'bg-blue-600 text-white hover:bg-blue-700' 
                              : 'bg-white text-gray-600 border border-gray-300 hover:bg-gray-50'
                          }`}
                        >
                          {year}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {selectedProgramData && (
            <>
              {/* Tabs for Program, Projects, Cost Centers, and Epics */}
              <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
                <TabsList className="grid w-full grid-cols-4 mb-6">
                  <TabsTrigger value="program" className="flex items-center gap-2">
                    <PieChart className="w-4 h-4" />
                    Programm
                  </TabsTrigger>
                  <TabsTrigger value="projects" className="flex items-center gap-2">
                    <Briefcase className="w-4 h-4" />
                    Projekte
                  </TabsTrigger>
                  <TabsTrigger value="cost-centers" className="flex items-center gap-2">
                    <BarChart className="w-4 h-4" />
                    Kostenträger
                  </TabsTrigger>
                  <TabsTrigger value="epics" className="flex items-center gap-2">
                    <Layers className="w-4 h-4" />
                    Epic
                  </TabsTrigger>
                </TabsList>

                {/* Tab 0: Program Budget */}
                <TabsContent value="program" className="space-y-6">
                  <BudgetProgramTab 
                    programName={selectedProgramData.name}
                    years={filteredYears}
                    allYears={years}
                    budgetData={budgetData}
                    updateBudgetValue={updateBudgetValue}
                    updateCombinedBudgetValue={updateCombinedBudgetValue}
                    viewFilter={programViewFilter}
                    onViewFilterChange={handleProgramViewFilterChange}
                    filteredProjectIds={filteredProjects.map(p => p.id!).filter(Boolean)}
                  />
                </TabsContent>

                {/* Tab 1: Projects */}
                <TabsContent value="projects" className="space-y-6">
                  <BudgetProjectTab
                    projects={filteredProjects}
                    years={filteredYears}
                    allYears={years}
                    budgetData={budgetData}
                    updateBudgetValue={updateBudgetValue}
                    isProjectYearEditable={isProjectYearEditable}
                    viewFilter={projectViewFilter}
                    onViewFilterChange={handleProjectViewFilterChange}
                  />
                </TabsContent>

                {/* Tab 2: Cost Centers (Kostenträger) */}
                <TabsContent value="cost-centers" className="space-y-6">
                  <BudgetCostCentersTab 
                    programId={selectedProgram} 
                    selectedProjectId={selectedProject}
                    activeYears={filteredYears}
                  />
                </TabsContent>

                {/* Tab 3: Epics */}
                <TabsContent value="epics" className="space-y-6">
                  <BudgetEpicsTab 
                    programId={selectedProgram} 
                    selectedProjectId={selectedProject}
                    activeYears={filteredYears}
                    onEditingChange={handleEpicEditingChange}
                  />
                </TabsContent>

              </Tabs>
            </>
          )}
        </div>
      </div>
  );
}
