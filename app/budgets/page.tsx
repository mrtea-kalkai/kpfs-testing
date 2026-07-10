"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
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
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  PieChart,
  TrendingUp,
  Calculator,
  Save,
  AlertTriangle,
  Info,
  Briefcase,
  BarChart,
  Layers,
} from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ChfInput } from "@/components/ui/chf-input";
import { fetchAPI } from "@/lib/api";
import { getSharedFilters, setSharedFilters } from "@/lib/session-filters";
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
  const [programs, setPrograms] = useState<ProgramDTO[]>([]);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [budgets, setBudgets] = useState<BudgetDTO[]>([]);
  const [selectedProgram, setSelectedProgram] = useState<string>("");
  const [activeTab, setActiveTab] = useState<string>("projects");
  const [selectedYear, setSelectedYear] = useState<string>("");
  const [isLoading, setIsLoading] = useState(true);
  const [budgetData, setBudgetData] = useState<BudgetDataState>({
    programBudgets: {} as Record<ServiceType, ServiceTypeBudget>,
    projectBudgets: {},
  });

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
      // Priority: shared session > user default > first program
      if (shared.program && data.find(p => p.id === shared.program)) {
        setSelectedProgram(shared.program);
      } else if (currentUser?.default_program_id) {
        const defaultProgram = data.find(p => p.id === currentUser.default_program_id);
        setSelectedProgram(defaultProgram ? defaultProgram.id! : data[0].id!);
      } else if (data[0].id) {
        setSelectedProgram(data[0].id);
      }
    }
    setIsLoading(false);
  }, [selectedProgram]);

  // Persist program selection to shared session
  useEffect(() => {
    if (!selectedProgram) return;
    setSharedFilters({ program: selectedProgram, project: 'all' });
  }, [selectedProgram]);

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
    setBudgets(budgetsData);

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

  const calculateProjectTotals = useCallback(() => {
    const totals: Record<
      ServiceType,
      {
        totalBudget: number;
        totalApprovedBudget: number;
        yearlyTotals: Record<number, YearlyBudget>;
      }
    > = {
      eigenleistung: {
        totalBudget: 0,
        totalApprovedBudget: 0,
        yearlyTotals: {},
      },
      fremdleistung: {
        totalBudget: 0,
        totalApprovedBudget: 0,
        yearlyTotals: {},
      },
    };

    const program = programs.find((p) => p.id === selectedProgram);
    const years = program ? getProgramYears(program) : [];

    years.forEach((year) => {
      totals.eigenleistung.yearlyTotals[year] = { budget: 0, approvedBudget: 0 };
      totals.fremdleistung.yearlyTotals[year] = {
        budget: 0,
        approvedBudget: 0,
      };
    });

    projects.forEach((project) => {
      if (!project.id) return;
      (["eigenleistung", "fremdleistung"] as ServiceType[]).forEach(
        (serviceType) => {
          const projectBudget =
            budgetData.projectBudgets[project.id!]?.[serviceType];
          if (projectBudget) {
            totals[serviceType].totalBudget += projectBudget.totalBudget || 0;
            totals[serviceType].totalApprovedBudget +=
              projectBudget.totalApprovedBudget || 0;

            years.forEach((year) => {
              const yearlyBudget = projectBudget.yearlyBudgets[year];
              if (yearlyBudget) {
                totals[serviceType].yearlyTotals[year].budget +=
                  yearlyBudget.budget || 0;
                totals[serviceType].yearlyTotals[year].approvedBudget +=
                  yearlyBudget.approvedBudget || 0;
              }
            });
          }
        }
      );
    });

    return totals;
  }, [budgetData, projects, programs, selectedProgram, getProgramYears]);

  const calculateDeltas = useCallback(() => {
    const projectTotals = calculateProjectTotals();
    const deltas: Record<
      ServiceType,
      {
        totalBudget: number;
        totalApprovedBudget: number;
        yearlyDeltas: Record<number, YearlyBudget>;
      }
    > = {
      eigenleistung: {
        totalBudget: 0,
        totalApprovedBudget: 0,
        yearlyDeltas: {},
      },
      fremdleistung: {
        totalBudget: 0,
        totalApprovedBudget: 0,
        yearlyDeltas: {},
      },
    };

    const program = programs.find((p) => p.id === selectedProgram);
    const years = program ? getProgramYears(program) : [];

    (["eigenleistung", "fremdleistung"] as ServiceType[]).forEach(
      (serviceType) => {
        const programBudget = budgetData.programBudgets[serviceType] || {
          totalBudget: 0,
          totalApprovedBudget: 0,
          yearlyBudgets: {},
        };
        const projectTotal = projectTotals[serviceType];

        deltas[serviceType].totalBudget =
          (programBudget.totalBudget || 0) - (projectTotal.totalBudget || 0);
        deltas[serviceType].totalApprovedBudget =
          (programBudget.totalApprovedBudget || 0) -
          (projectTotal.totalApprovedBudget || 0);

        years.forEach((year) => {
          const programYearly = programBudget.yearlyBudgets?.[year] || {
            budget: 0,
            approvedBudget: 0,
          };
          const projectYearly = projectTotal.yearlyTotals[year] || {
            budget: 0,
            approvedBudget: 0,
          };

          deltas[serviceType].yearlyDeltas[year] = {
            budget: programYearly.budget - projectYearly.budget,
            approvedBudget:
              programYearly.approvedBudget - projectYearly.approvedBudget,
          };
        });
      }
    );

    return deltas;
  }, [
    budgetData,
    programs,
    selectedProgram,
    calculateProjectTotals,
    getProgramYears,
  ]);

  const saveBudgets = useCallback(async () => {
    if (!selectedProgram) {
      alert("Kein Programm ausgewählt.");
      return;
    }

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

      // First, delete all existing budgets for this program
      const existingBudgets = await fetchAPI<BudgetDTO[]>(
        `/api/budgets?program_id=${selectedProgram}`,
        BudgetDTOArraySchema
      );

      for (const budget of existingBudgets) {
        if (budget.id) {
          const deleteResponse = await fetch(`/api/budgets/${budget.id}`, {
            method: "DELETE",
          });
          if (!deleteResponse.ok) {
            const errorData = await deleteResponse.json().catch(() => ({}));
            throw new Error(
              `Failed to delete budget: ${errorData.error || deleteResponse.statusText}`
            );
          }
        }
      }

      // Then create all new budget records
      if (budgetRecords.length > 0) {
        const createResponse = await fetch("/api/budgets", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(budgetRecords),
        });

        if (!createResponse.ok) {
          const errorData = await createResponse.json().catch(() => ({}));
          throw new Error(
            `Failed to create budgets: ${errorData.error || createResponse.statusText}`
          );
        }
      }

      // Reload budgets
      await loadProgramData();

      alert("Budgets erfolgreich gespeichert.");
    } catch (error) {
      console.error("Error saving budgets:", error);
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      alert(`Fehler beim Speichern der Budgets:\n\n${errorMessage}`);
    }
  }, [selectedProgram, budgetData, loadProgramData]);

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

  const selectedProgramData = programs.find((p) => p.id === selectedProgram);
  const years = selectedProgramData ? getProgramYears(selectedProgramData) : [];
  const projectTotals = calculateProjectTotals();
  const deltas = calculateDeltas();

  const getDeltaColor = (value: number) => {
    if (value < -0.01) return "text-red-600";
    if (value > 0.01) return "text-green-600";
    return "text-gray-800";
  };

  const totalDeltas = {
    totalBudget:
      (deltas.eigenleistung?.totalBudget || 0) +
      (deltas.fremdleistung?.totalBudget || 0),
    totalApprovedBudget:
      (deltas.eigenleistung?.totalApprovedBudget || 0) +
      (deltas.fremdleistung?.totalApprovedBudget || 0),
    yearlyDeltas: {} as Record<number, YearlyBudget>,
  };

  years.forEach((year) => {
    totalDeltas.yearlyDeltas[year] = {
      budget:
        (deltas.eigenleistung.yearlyDeltas[year]?.budget || 0) +
        (deltas.fremdleistung.yearlyDeltas[year]?.budget || 0),
      approvedBudget:
        (deltas.eigenleistung.yearlyDeltas[year]?.approvedBudget || 0) +
        (deltas.fremdleistung.yearlyDeltas[year]?.approvedBudget || 0),
    };
  });

  return (
    <div className="min-h-screen gradient-bg p-6">
        <div className="max-w-7xl mx-auto">
          <div className="flex justify-between items-center mb-8">
            <div>
              <h1 className="text-3xl font-bold text-gray-900 mb-2">
                Budget-Planung
              </h1>
              <p className="text-gray-600">
                Programm- und Projektbudgets verwalten
              </p>
            </div>
            <Button
              onClick={saveBudgets}
              className="bg-gradient-to-r from-green-600 to-green-700"
            >
              <Save className="w-4 h-4 mr-2" />
              Budgets speichern
            </Button>
          </div>

          {/* Filter Section */}
          <Card className="glass-effect mb-6">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calculator className="w-5 h-5" />
                Filter & Auswahl
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="program-select">Programm *</Label>
                  <Select
                    value={selectedProgram}
                    onValueChange={setSelectedProgram}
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
                  {selectedProgramData && (
                    <p className="text-xs text-gray-500">
                      Laufzeit:{" "}
                      {new Date(
                        selectedProgramData.start_date!
                      ).getFullYear()}{" "}
                      - {new Date(selectedProgramData.end_date!).getFullYear()}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="year-select">Jahr Filter (optional)</Label>
                  <Select value={selectedYear} onValueChange={setSelectedYear}>
                    <SelectTrigger>
                      <SelectValue placeholder="Alle Jahre" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__all__">Alle Jahre</SelectItem>
                      {years.map((year) => (
                        <SelectItem key={year} value={year.toString()}>
                          {year}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Aktive Jahre</Label>
                  <div className="flex flex-wrap gap-1">
                    {years.map((year) => (
                      <Badge key={year} variant="outline">
                        {year}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {selectedProgramData && (
            <>
              {/* Program Budget Planning - Always Visible */}
              <Card className="glass-effect mb-6">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <PieChart className="w-5 h-5 text-blue-600" />
                    Programm-Budget: {selectedProgramData.name}
                  </CardTitle>
                  <p className="text-sm text-gray-500">
                    Budget-Planung auf Programmebene nach Leistungstyp
                  </p>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Leistungstyp</TableHead>
                          <TableHead>Budget (Total)</TableHead>
                          <TableHead>Freigeg. Budget (Total)</TableHead>
                          {years.map((year) => (
                            <TableHead key={`budget-${year}`}>
                              Budget ({year})
                            </TableHead>
                          ))}
                          {years.map((year) => (
                            <TableHead key={`approved-${year}`}>
                              Freigeg. Budget ({year})
                            </TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(
                          ["eigenleistung", "fremdleistung"] as ServiceType[]
                        ).map((serviceType) => (
                          <TableRow key={serviceType}>
                            <TableCell className="font-medium">
                              <Badge
                                className={
                                  serviceType === "eigenleistung"
                                    ? "bg-blue-100 text-blue-800"
                                    : "bg-purple-100 text-purple-800"
                                }
                              >
                                {serviceType === "eigenleistung"
                                  ? "Eigenleistung"
                                  : "Fremdleistung"}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <ChfInput
                                value={
                                  budgetData.programBudgets[serviceType]
                                    ?.totalBudget || 0
                                }
                                onChange={(value: number) =>
                                  updateBudgetValue(
                                    `programBudgets.${serviceType}.totalBudget`,
                                    value
                                  )
                                }
                                className="w-40"
                              />
                            </TableCell>
                            <TableCell>
                              <ChfInput
                                value={
                                  budgetData.programBudgets[serviceType]
                                    ?.totalApprovedBudget || 0
                                }
                                onChange={(value: number) =>
                                  updateBudgetValue(
                                    `programBudgets.${serviceType}.totalApprovedBudget`,
                                    value
                                  )
                                }
                                className="w-40"
                              />
                            </TableCell>
                            {years.map((year) => (
                              <TableCell key={`budget-${year}`}>
                                <ChfInput
                                  value={
                                    budgetData.programBudgets[serviceType]
                                      ?.yearlyBudgets[year]?.budget || 0
                                  }
                                  onChange={(value: number) =>
                                    updateBudgetValue(
                                      `programBudgets.${serviceType}.yearlyBudgets.${year}.budget`,
                                      value
                                    )
                                  }
                                  className="w-40"
                                />
                              </TableCell>
                            ))}
                            {years.map((year) => (
                              <TableCell key={`approved-${year}`}>
                                <ChfInput
                                  value={
                                    budgetData.programBudgets[serviceType]
                                      ?.yearlyBudgets[year]?.approvedBudget || 0
                                  }
                                  onChange={(value: number) =>
                                    updateBudgetValue(
                                      `programBudgets.${serviceType}.yearlyBudgets.${year}.approvedBudget`,
                                      value
                                    )
                                  }
                                  className="w-40"
                                />
                              </TableCell>
                            ))}
                          </TableRow>
                        ))}
                        {/* SUM ROW */}
                        <TableRow className="font-bold bg-slate-50 border-t-2">
                          <TableCell>
                            <Badge variant="secondary">Programm-Budget</Badge>
                          </TableCell>
                          <TableCell>
                            <ChfInput
                              value={
                                (budgetData.programBudgets.eigenleistung
                                  ?.totalBudget || 0) +
                                (budgetData.programBudgets.fremdleistung
                                  ?.totalBudget || 0)
                              }
                              onChange={(value: number) =>
                                updateCombinedBudgetValue(
                                  "programBudgets",
                                  "totalBudget",
                                  value
                                )
                              }
                              className="w-40 font-bold"
                            />
                          </TableCell>
                          <TableCell>
                            <ChfInput
                              value={
                                (budgetData.programBudgets.eigenleistung
                                  ?.totalApprovedBudget || 0) +
                                (budgetData.programBudgets.fremdleistung
                                  ?.totalApprovedBudget || 0)
                              }
                              onChange={(value: number) =>
                                updateCombinedBudgetValue(
                                  "programBudgets",
                                  "totalApprovedBudget",
                                  value
                                )
                              }
                              className="w-40 font-bold"
                            />
                          </TableCell>
                          {years.map((year) => (
                            <TableCell key={`sum-budget-${year}`}>
                              <ChfInput
                                value={
                                  (budgetData.programBudgets.eigenleistung
                                    ?.yearlyBudgets[year]?.budget || 0) +
                                  (budgetData.programBudgets.fremdleistung
                                    ?.yearlyBudgets[year]?.budget || 0)
                                }
                                onChange={(value: number) =>
                                  updateCombinedBudgetValue(
                                    "programBudgets",
                                    `yearlyBudgets.${year}.budget`,
                                    value
                                  )
                                }
                                className="w-40 font-bold"
                              />
                            </TableCell>
                          ))}
                          {years.map((year) => (
                            <TableCell key={`sum-approved-${year}`}>
                              <ChfInput
                                value={
                                  (budgetData.programBudgets.eigenleistung
                                    ?.yearlyBudgets[year]?.approvedBudget || 0) +
                                  (budgetData.programBudgets.fremdleistung
                                    ?.yearlyBudgets[year]?.approvedBudget || 0)
                                }
                                onChange={(value: number) =>
                                  updateCombinedBudgetValue(
                                    "programBudgets",
                                    `yearlyBudgets.${year}.approvedBudget`,
                                    value
                                  )
                                }
                                className="w-40 font-bold"
                              />
                            </TableCell>
                          ))}
                        </TableRow>
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>

              {/* Tabs for Projects, Cost Centers, and Epics */}
              <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full mt-6">
                <TabsList className="grid w-full grid-cols-3 mb-6">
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
                    Epics
                  </TabsTrigger>
                </TabsList>

                {/* Tab 1: Projects (with Controlling + Project Budgets) */}
                <TabsContent value="projects" className="space-y-6">
                  {/* Controlling Table (Delta View) */}
                  <Card className="glass-effect">
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <TrendingUp className="w-5 h-5 text-orange-600" />
                        Budget Summen Controlling
                      </CardTitle>
                      <p className="text-sm text-gray-500">
                        Differenz zwischen Programmbudget und Summe der Projektbudgets
                      </p>
                    </CardHeader>
                    <CardContent>
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Leistungstyp</TableHead>
                              <TableHead>Δ Budget</TableHead>
                              <TableHead>Δ Freigeg.</TableHead>
                              {years.map((year) => (
                                <TableHead key={`delta-budget-${year}`}>
                                  Δ Budget {year}
                                </TableHead>
                              ))}
                              {years.map((year) => (
                                <TableHead key={`delta-approved-${year}`}>
                                  Δ Freigeg. {year}
                                </TableHead>
                              ))}
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {(["eigenleistung", "fremdleistung"] as ServiceType[]).map(
                              (serviceType) => (
                                <TableRow key={serviceType}>
                                  <TableCell className="font-medium">
                                    <Badge
                                      className={
                                        serviceType === "eigenleistung"
                                          ? "bg-blue-100 text-blue-800"
                                          : "bg-purple-100 text-purple-800"
                                      }
                                    >
                                      {serviceType === "eigenleistung"
                                        ? "Eigenleistung"
                                        : "Fremdleistung"}
                                    </Badge>
                                  </TableCell>
                                  <TableCell>
                                    <div
                                      className={`font-medium ${getDeltaColor(deltas[serviceType].totalBudget)}`}
                                    >
                                      CHF{" "}
                                      {deltas[serviceType].totalBudget.toLocaleString("de-CH")}
                                    </div>
                                  </TableCell>
                                  <TableCell>
                                    <div
                                      className={`font-medium ${getDeltaColor(deltas[serviceType].totalApprovedBudget)}`}
                                    >
                                      CHF{" "}
                                      {deltas[serviceType].totalApprovedBudget.toLocaleString("de-CH")}
                                    </div>
                                  </TableCell>
                                  {years.map((year) => (
                                    <TableCell key={`delta-budget-${year}`}>
                                      <div
                                        className={`font-medium ${getDeltaColor(deltas[serviceType].yearlyDeltas[year]?.budget || 0)}`}
                                      >
                                        CHF{" "}
                                        {(deltas[serviceType].yearlyDeltas[year]?.budget || 0).toLocaleString("de-CH")}
                                      </div>
                                    </TableCell>
                                  ))}
                                  {years.map((year) => (
                                    <TableCell key={`delta-approved-${year}`}>
                                      <div
                                        className={`font-medium ${getDeltaColor(deltas[serviceType].yearlyDeltas[year]?.approvedBudget || 0)}`}
                                      >
                                        CHF{" "}
                                        {(deltas[serviceType].yearlyDeltas[year]?.approvedBudget || 0).toLocaleString("de-CH")}
                                      </div>
                                    </TableCell>
                                  ))}
                                </TableRow>
                              )
                            )}
                            
                            {/* Total Row */}
                            <TableRow className="bg-gray-50 font-bold">
                              <TableCell className="font-bold">
                                <Badge className="bg-gray-200 text-gray-800">
                                  Gesamt
                                </Badge>
                              </TableCell>
                              <TableCell>
                                <div className={`font-bold ${getDeltaColor(totalDeltas.totalBudget)}`}>
                                  CHF {totalDeltas.totalBudget.toLocaleString("de-CH")}
                                </div>
                              </TableCell>
                              <TableCell>
                                <div className={`font-bold ${getDeltaColor(totalDeltas.totalApprovedBudget)}`}>
                                  CHF {totalDeltas.totalApprovedBudget.toLocaleString("de-CH")}
                                </div>
                              </TableCell>
                              {years.map((year) => (
                                <TableCell key={`delta-total-budget-${year}`}>
                                  <div className={`font-bold ${getDeltaColor(totalDeltas.yearlyDeltas[year]?.budget || 0)}`}>
                                    CHF {(totalDeltas.yearlyDeltas[year]?.budget || 0).toLocaleString("de-CH")}
                                  </div>
                                </TableCell>
                              ))}
                              {years.map((year) => (
                                <TableCell key={`delta-total-approved-${year}`}>
                                  <div className={`font-bold ${getDeltaColor(totalDeltas.yearlyDeltas[year]?.approvedBudget || 0)}`}>
                                    CHF {(totalDeltas.yearlyDeltas[year]?.approvedBudget || 0).toLocaleString("de-CH")}
                                  </div>
                                </TableCell>
                              ))}
                            </TableRow>
                          </TableBody>
                        </Table>
                      </div>

                      <div className="mt-4 p-4 bg-blue-50 rounded-lg border border-blue-200">
                        <div className="flex items-start gap-2">
                          <Info className="w-5 h-5 text-blue-600 mt-0.5" />
                          <div className="text-sm text-blue-800">
                            <p className="font-medium mb-1">Legende:</p>
                            <ul className="space-y-1">
                              <li>• <span className="text-green-600 font-medium">Positive Werte (grün)</span>: Programmbudget höher als Projektbudgets</li>
                              <li>• <span className="text-red-600 font-medium">Negative Werte (rot)</span>: Programmbudget niedriger als Projektbudgets (Überbudgetierung!)</li>
                              <li>• <span className="text-gray-800 font-medium">Null (schwarz)</span>: Perfekte Übereinstimmung</li>
                            </ul>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

              {/* Project Budget Planning */}
              <Card className="glass-effect">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Calculator className="w-5 h-5 text-green-600" />
                    Projekt-Budget-Planung
                  </CardTitle>
                  <p className="text-sm text-gray-500">
                    Budget-Planung für Projekte innerhalb des Programms
                  </p>
                </CardHeader>
                <CardContent>
                  <div className="space-y-6">
                    {projects.map((project) => {
                      if (!project.id) return null;
                      return (
                        <div
                          key={project.id}
                          className="border rounded-lg p-4"
                        >
                          <div className="flex items-center gap-3 mb-4">
                            <h4 className="font-semibold">{project.name}</h4>
                            <Badge variant="outline">{project.internal_id}</Badge>
                            <span className="text-sm text-gray-500">
                              ({new Date(project.start_date!).getFullYear()} -{" "}
                              {new Date(project.end_date!).getFullYear()})
                            </span>
                          </div>

                          <div className="overflow-x-auto">
                            <Table>
                              <TableHeader>
                                <TableRow>
                                  <TableHead>Leistungstyp</TableHead>
                                  <TableHead>Budget (Total)</TableHead>
                                  <TableHead>Freigeg. Budget (Total)</TableHead>
                                  {years.map((year) => (
                                    <TableHead key={`project-budget-${year}`}>
                                      Budget ({year})
                                    </TableHead>
                                  ))}
                                  {years.map((year) => (
                                    <TableHead
                                      key={`project-approved-${year}`}
                                    >
                                      Freigeg. Budget ({year})
                                    </TableHead>
                                  ))}
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {(
                                  [
                                    "eigenleistung",
                                    "fremdleistung",
                                  ] as ServiceType[]
                                ).map((serviceType) => (
                                  <TableRow key={serviceType}>
                                    <TableCell className="font-medium">
                                      <Badge
                                        className={
                                          serviceType === "eigenleistung"
                                            ? "bg-blue-100 text-blue-800"
                                            : "bg-purple-100 text-purple-800"
                                        }
                                      >
                                        {serviceType === "eigenleistung"
                                          ? "Eigenleistung"
                                          : "Fremdleistung"}
                                      </Badge>
                                    </TableCell>
                                    <TableCell>
                                      <ChfInput
                                        value={
                                          budgetData.projectBudgets[project.id!]?.[
                                            serviceType
                                          ]?.totalBudget || 0
                                        }
                                        onChange={(value: number) =>
                                          updateBudgetValue(
                                            `projectBudgets.${project.id}.${serviceType}.totalBudget`,
                                            value
                                          )
                                        }
                                        className="w-40"
                                      />
                                    </TableCell>
                                    <TableCell>
                                      <ChfInput
                                        value={
                                          budgetData.projectBudgets[project.id!]?.[
                                            serviceType
                                          ]?.totalApprovedBudget || 0
                                        }
                                        onChange={(value: number) =>
                                          updateBudgetValue(
                                            `projectBudgets.${project.id}.${serviceType}.totalApprovedBudget`,
                                            value
                                          )
                                        }
                                        className="w-40"
                                      />
                                    </TableCell>
                                    {years.map((year) => (
                                      <TableCell key={`project-budget-${year}`}>
                                        <ChfInput
                                          value={
                                            budgetData.projectBudgets[project.id!]?.[
                                              serviceType
                                            ]?.yearlyBudgets[year]?.budget || 0
                                          }
                                          onChange={(value: number) =>
                                            updateBudgetValue(
                                              `projectBudgets.${project.id}.${serviceType}.yearlyBudgets.${year}.budget`,
                                              value
                                            )
                                          }
                                          className="w-40"
                                          disabled={
                                            !isProjectYearEditable(project, year)
                                          }
                                        />
                                      </TableCell>
                                    ))}
                                    {years.map((year) => (
                                      <TableCell key={`project-approved-${year}`}>
                                        <ChfInput
                                          value={
                                            budgetData.projectBudgets[project.id!]?.[
                                              serviceType
                                            ]?.yearlyBudgets[year]
                                              ?.approvedBudget || 0
                                          }
                                          onChange={(value: number) =>
                                            updateBudgetValue(
                                              `projectBudgets.${project.id}.${serviceType}.yearlyBudgets.${year}.approvedBudget`,
                                              value
                                            )
                                          }
                                          className="w-40"
                                          disabled={
                                            !isProjectYearEditable(project, year)
                                          }
                                        />
                                      </TableCell>
                                    ))}
                                  </TableRow>
                                ))}
                                {/* SUM ROW */}
                                <TableRow className="font-bold bg-slate-50 border-t-2">
                                  <TableCell>
                                    <Badge variant="secondary">
                                      Projekt-Budget
                                    </Badge>
                                  </TableCell>
                                  <TableCell>
                                    <ChfInput
                                      value={
                                        (budgetData.projectBudgets[project.id!]
                                          ?.eigenleistung?.totalBudget || 0) +
                                        (budgetData.projectBudgets[project.id!]
                                          ?.fremdleistung?.totalBudget || 0)
                                      }
                                      onChange={(value: number) =>
                                        updateCombinedBudgetValue(
                                          `projectBudgets.${project.id}`,
                                          "totalBudget",
                                          value
                                        )
                                      }
                                      className="w-40 font-bold"
                                    />
                                  </TableCell>
                                  <TableCell>
                                    <ChfInput
                                      value={
                                        (budgetData.projectBudgets[project.id!]
                                          ?.eigenleistung?.totalApprovedBudget ||
                                          0) +
                                        (budgetData.projectBudgets[project.id!]
                                          ?.fremdleistung?.totalApprovedBudget ||
                                          0)
                                      }
                                      onChange={(value: number) =>
                                        updateCombinedBudgetValue(
                                          `projectBudgets.${project.id}`,
                                          "totalApprovedBudget",
                                          value
                                        )
                                      }
                                      className="w-40 font-bold"
                                    />
                                  </TableCell>
                                  {years.map((year) => (
                                    <TableCell key={`sum-project-budget-${year}`}>
                                      <ChfInput
                                        value={
                                          (budgetData.projectBudgets[project.id!]
                                            ?.eigenleistung?.yearlyBudgets[year]
                                            ?.budget || 0) +
                                          (budgetData.projectBudgets[project.id!]
                                            ?.fremdleistung?.yearlyBudgets[year]
                                            ?.budget || 0)
                                        }
                                        onChange={(value: number) =>
                                          updateCombinedBudgetValue(
                                            `projectBudgets.${project.id}`,
                                            `yearlyBudgets.${year}.budget`,
                                            value
                                          )
                                        }
                                        className="w-40 font-bold"
                                        disabled={
                                          !isProjectYearEditable(project, year)
                                        }
                                      />
                                    </TableCell>
                                  ))}
                                  {years.map((year) => (
                                    <TableCell
                                      key={`sum-project-approved-${year}`}
                                    >
                                      <ChfInput
                                        value={
                                          (budgetData.projectBudgets[project.id!]
                                            ?.eigenleistung?.yearlyBudgets[year]
                                            ?.approvedBudget || 0) +
                                          (budgetData.projectBudgets[project.id!]
                                            ?.fremdleistung?.yearlyBudgets[year]
                                            ?.approvedBudget || 0)
                                        }
                                        onChange={(value: number) =>
                                          updateCombinedBudgetValue(
                                            `projectBudgets.${project.id}`,
                                            `yearlyBudgets.${year}.approvedBudget`,
                                            value
                                          )
                                        }
                                        className="w-40 font-bold"
                                        disabled={
                                          !isProjectYearEditable(project, year)
                                        }
                                      />
                                    </TableCell>
                                  ))}
                                </TableRow>
                              </TableBody>
                            </Table>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>

              {/* Info Section */}
              <Card className="glass-effect mt-6 bg-blue-50 border-blue-200">
                <CardContent className="p-4">
                  <div className="flex items-start gap-3">
                    <Info className="w-5 h-5 text-blue-600 mt-0.5" />
                    <div>
                      <h4 className="font-medium text-blue-900 mb-2">
                        Hinweise zur Budget-Planung
                      </h4>
                      <ul className="text-sm text-blue-700 space-y-1">
                        <li>
                          • Budgets können als <strong>Eigenleistung</strong>{" "}
                          oder <strong>Fremdleistung</strong> erfasst werden
                        </li>
                        <li>
                          • Projektbudgets sind nur für Jahre innerhalb der
                          Projektlaufzeit bearbeitbar
                        </li>
                        <li>
                          • Die Δ-Ansicht zeigt Abweichungen zwischen Programm-
                          und Projektbudgets
                        </li>
                        <li>
                          • Total-Budgets können unabhängig von der jährlichen
                          Aufteilung erfasst werden
                        </li>
                        <li>
                          • Das Feld "Budget" in Projekten wird nach dem Speichern
                          automatisch mit der Summe der Projektbudgets für dieses
                          Programm aktualisiert.
                        </li>
                      </ul>
                    </div>
                  </div>
                </CardContent>
              </Card>
                </TabsContent>

                {/* Tab 2: Cost Centers (Kostenträger) */}
                <TabsContent value="cost-centers" className="space-y-6">
                  <BudgetCostCentersTab programId={selectedProgram} />
                </TabsContent>

                {/* Tab 3: Epics */}
                <TabsContent value="epics" className="space-y-6">
                  <BudgetEpicsTab programId={selectedProgram} />
                </TabsContent>

              </Tabs>
            </>
          )}
        </div>
      </div>
  );
}
