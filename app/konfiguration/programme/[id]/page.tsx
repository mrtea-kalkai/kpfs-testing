"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter, useParams } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  ArrowLeft,
  Edit,
  FolderOpen,
  Calendar,
  User as UserIcon,
  FileText,
  Users,
  Settings,
  Clock,
  CheckCircle,
  DollarSign,
  Power,
  Layers,
  UserCog,
  FolderKanban,
} from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { fetchAPI } from "@/lib/api";
import {
  getSharedFilters,
  setSharedFilters,
  setBudgetplanungFilters,
} from "@/lib/session-filters";
import {
  ProgramDTO,
  ProgramDTOSchema,
  ProjectDTO,
  ProjectDTOArraySchema,
  BudgetDTO,
  BudgetDTOArraySchema,
} from "@/lib/types";
import ProgramForm from "@/components/programs/program-form";
import ProjectsTab from "@/components/programs/tabs/projects-tab";
import TeamsTab from "@/components/programs/tabs/teams-tab";
import CostRatesTab from "@/components/programs/tabs/cost-rates-tab";
import EpmzPriceTab from "@/components/programs/tabs/epmz-price-tab";
import IterationsTab from "@/components/programs/tabs/iterations-tab";
import ValidationTab from "@/components/programs/tabs/validation-tab";

export default function ProgramDetailPage() {
  const router = useRouter();
  const params = useParams();
  const programId = params.id as string;

  const [program, setProgram] = useState<ProgramDTO | null>(null);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [programBudgetTotal, setProgramBudgetTotal] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(true);

  const fetchData = useCallback(async () => {
    if (!programId) return;

    setIsLoading(true);
    try {
      // Fetch program data, projects, and budgets in parallel
      const [programData, projectsData, budgetsData] = await Promise.all([
        fetchAPI(`/api/programs/${programId}`, ProgramDTOSchema),
        fetchAPI(
          `/api/projects?program_id=${programId}`,
          ProjectDTOArraySchema
        ),
        fetchAPI(
          `/api/budgets?program_id=${programId}`,
          BudgetDTOArraySchema
        ),
      ]);

      setProgram(programData);
      setProjects(projectsData);

      // Compute the program budget the same way the /konfiguration/budgets
      // page does for the "Budget (Total)" column of the Programm-Budget card:
      // sum the program-level (projectId === null) "total" rows for
      // Eigenleistung + Fremdleistung. Do NOT add yearly rows (they would
      // double-count) or project budgets (they are part of the program budget,
      // not on top of it).
      const programLevelTotal = budgetsData
        .filter(
          (b: BudgetDTO) =>
            !b.project_id && b.period_type === "total"
        )
        .reduce((sum: number, b: BudgetDTO) => sum + (b.amount || 0), 0);
      setProgramBudgetTotal(programLevelTotal);
    } catch (error) {
      console.error("Error fetching program data:", error);
      toast.error(
        error instanceof Error ? error.message : "Fehler beim Laden der Daten"
      );
    } finally {
      setIsLoading(false);
    }
  }, [programId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Sync the global program filter (shared across planning / budget / etc. pages)
  // whenever the user is viewing a program detail page. This way, navigating
  // away from /konfiguration/programme/[id] keeps the same program selected
  // everywhere else in the application.
  useEffect(() => {
    if (!programId) return;
    const shared = getSharedFilters();
    if (shared.program === programId) return;
    // Program changed -> reset project filter, because the previously selected
    // project very likely belongs to another program.
    setSharedFilters({ program: programId, project: "all" });
    // Budgetplanung keeps its own project filter; reset it too so the user
    // doesn't land on a stale project from a different program.
    setBudgetplanungFilters({ selectedProject: "__all__" });
  }, [programId]);

  const handleUpdateProgram = async (programData: ProgramDTO) => {
    try {
      await fetchAPI(`/api/programs/${programId}`, ProgramDTOSchema, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(programData),
      });

      toast.success("Programm aktualisiert");
      fetchData();
    } catch (error) {
      console.error("Error updating program:", error);
      throw error;
    }
  };

  const handleToggleActive = async () => {
    if (!program) return;

    try {
      await fetchAPI(`/api/programs/${programId}`, ProgramDTOSchema, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: !program.is_active }),
      });

      toast.success(
        program.is_active ? "Programm deaktiviert" : "Programm aktiviert"
      );
      fetchData();
    } catch (error) {
      console.error("Error toggling program:", error);
      toast.error("Fehler beim Aktualisieren des Programmstatus");
    }
  };

  const calculateBudgetSummary = () => {
    const activeProjects = projects.filter((p) => p.is_active);
    const totalProjectBudget = activeProjects.reduce(
      (sum, p) => sum + (p.budget || 0),
      0
    );
    const programBudget = programBudgetTotal;

    let color = "text-gray-900";
    if (programBudget > 0) {
      if (totalProjectBudget > programBudget) {
        color = "text-red-600";
      }
    }

    return {
      total: totalProjectBudget,
      color,
      count: projects.length,
    };
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "active":
        return "bg-green-100 text-green-800 border-green-200";
      case "planning":
        return "bg-blue-100 text-blue-800 border-blue-200";
      case "on_hold":
        return "bg-yellow-100 text-yellow-800 border-yellow-200";
      case "completed":
        return "bg-gray-100 text-gray-800 border-gray-200";
      case "cancelled":
        return "bg-red-100 text-red-800 border-red-200";
      default:
        return "bg-gray-100 text-gray-800 border-gray-200";
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case "active":
        return "Aktiv";
      case "planning":
        return "Planung";
      case "on_hold":
        return "Pausiert";
      case "completed":
        return "Abgeschlossen";
      case "cancelled":
        return "Abgebrochen";
      default:
        return status;
    }
  };

  if (isLoading || !program) {
    return (
      <div className="min-h-screen gradient-bg p-6">
        <div className="max-w-7xl mx-auto">
          <div className="animate-pulse space-y-6">
            <div className="h-8 bg-gray-200 rounded w-1/3"></div>
            <div className="h-64 bg-gray-200 rounded"></div>
            <div className="h-96 bg-gray-200 rounded"></div>
          </div>
        </div>
      </div>
    );
  }

  const budgetSummary = calculateBudgetSummary();

  // Phase-Berechnung anhand des Stichtags (program.deadline). Falls kein
  // Stichtag gesetzt ist, wird das aktuelle Datum verwendet.
  const computeProgramPhase = (): {
    label: string;
    usedToday: boolean;
    referenceDate: Date;
  } => {
    const usedToday = !program.deadline;
    const referenceDate = usedToday
      ? new Date()
      : new Date(program.deadline as string);

    const ref = referenceDate.getTime();
    const inRange = (start?: string | null, end?: string | null): boolean => {
      if (!start || !end) return false;
      const s = new Date(start).getTime();
      const e = new Date(end).getTime();
      return ref >= s && ref <= e;
    };

    let label = "Unbekannt";
    if (inRange(program.initialization_start_date, program.initialization_end_date)) {
      label = "Initialisierung";
    } else if (inRange(program.execution_start_date, program.execution_end_date)) {
      label = "Durchführung";
    } else if (inRange(program.closure_start_date, program.closure_end_date)) {
      label = "Abschluss";
    } else if (program.start_date && program.end_date) {
      const s = new Date(program.start_date).getTime();
      const e = new Date(program.end_date).getTime();
      if (ref < s) label = "Vor Programmstart";
      else if (ref > e) label = "Nach Programmende";
    }

    return { label, usedToday, referenceDate };
  };

  const phaseInfo = computeProgramPhase();

  return (
    <div className="min-h-screen gradient-bg p-6">
      <div className="max-w-7xl mx-auto">
        <button
          onClick={() => router.push("/programme")}
          className="inline-flex items-center text-sm text-blue-600 hover:underline mb-4"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Zurück zur Programmübersicht
        </button>

        <Card className="glass-effect mb-8">
          <CardHeader>
            <div className="flex justify-between items-start gap-4">
              <div className="flex items-center gap-4">
                <FolderOpen className="w-8 h-8 text-blue-600" />
                <div>
                  <CardTitle className="text-2xl font-bold">{program.name}</CardTitle>
                  <div className="flex items-center gap-4 mt-2">
                    <Badge className={`${getStatusColor(program.status)} border`}>
                      {getStatusText(program.status)}
                    </Badge>
                  </div>
                </div>
              </div>
              <TooltipProvider delayDuration={200}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="flex items-center gap-2 shrink-0">
                      <Power
                        className={`w-4 h-4 ${
                          program.is_active ? "text-green-600" : "text-gray-400"
                        }`}
                      />
                      <Switch
                        checked={!!program.is_active}
                        onCheckedChange={handleToggleActive}
                        aria-label="Programm aktivieren oder deaktivieren"
                      />
                      <span
                        className={`text-sm font-medium ${
                          program.is_active ? "text-green-700" : "text-gray-500"
                        }`}
                      >
                        {program.is_active ? "Aktiv" : "Inaktiv"}
                      </span>
                    </div>
                  </TooltipTrigger>
                  <TooltipContent>
                    {program.is_active
                      ? "Programm deaktivieren"
                      : "Programm aktivieren"}
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>
          </CardHeader>
          <CardContent>
            {program.description && (
              <p className="text-gray-600 mb-8 whitespace-pre-line">
                {program.description}
              </p>
            )}
            <TooltipProvider delayDuration={200}>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-3 text-sm">
                {/* Erste Zeile: Datum, Programmleiter, # Projekte, Programmbudget */}
                <div className="flex items-center gap-2 text-gray-500">
                  <Calendar className="w-4 h-4" />
                  <span className="font-semibold text-gray-900">
                    {program.start_date
                      ? format(new Date(program.start_date), "dd.MM.yyyy")
                      : "-"}{" "}
                    -{" "}
                    {program.end_date
                      ? format(new Date(program.end_date), "dd.MM.yyyy")
                      : "-"}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-gray-500">
                  <UserIcon className="w-4 h-4" />
                  <span className="text-gray-500">PgL:</span>
                  <span className="font-semibold text-gray-900 truncate">
                    {program.program_manager || "-"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <FolderKanban className="w-4 h-4 text-gray-500" />
                  <span className="text-gray-500"># Projekte:</span>
                  <span className="font-semibold text-gray-900">
                    {budgetSummary.count}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-gray-500">Programmbudget:</span>
                  <span className="font-semibold text-gray-900">
                    CHF {programBudgetTotal.toLocaleString("de-CH")}
                  </span>
                </div>

                {/* Zweite Zeile: Phase, PMO, (leer), Projektbudgets */}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="flex items-center gap-2 text-gray-500 cursor-help">
                      <Layers className="w-4 h-4" />
                      <span>Phase:</span>
                      <span className="font-semibold text-gray-900">
                        {phaseInfo.label}
                      </span>
                    </div>
                  </TooltipTrigger>
                  <TooltipContent>
                    {phaseInfo.usedToday
                      ? `Berechnet auf Basis des aktuellen Datums (${format(
                          phaseInfo.referenceDate,
                          "dd.MM.yyyy"
                        )}), da kein Stichtag definiert ist.`
                      : `Berechnet auf Basis des Stichtags (${format(
                          phaseInfo.referenceDate,
                          "dd.MM.yyyy"
                        )}).`}
                  </TooltipContent>
                </Tooltip>
                <div className="flex items-center gap-2 text-gray-500">
                  <UserCog className="w-4 h-4" />
                  <span>PMO:</span>
                  <span className="font-semibold text-gray-900 truncate">
                    {program.pmo ? program.pmo : "-"}
                  </span>
                </div>
                <div className="hidden md:block" />
                <div className="flex items-center gap-2">
                  <span className="text-gray-500">Projektbudgets:</span>
                  <span className={`font-semibold ${budgetSummary.color}`}>
                    CHF {budgetSummary.total.toLocaleString("de-CH")}
                  </span>
                </div>
              </div>
            </TooltipProvider>
          </CardContent>
        </Card>

        <h2 className="text-2xl font-bold text-gray-800 mb-4">
          Programm Konfiguration & Stammdaten
        </h2>

        <Tabs defaultValue="program" className="w-full">
          <TabsList className="grid w-full grid-cols-2 md:grid-cols-7 mb-4">
            <TabsTrigger value="program">
              <Edit className="w-4 h-4 mr-2" />
              Programm
            </TabsTrigger>
            <TabsTrigger value="projects">
              <FileText className="w-4 h-4 mr-2" />
              Projekte
            </TabsTrigger>
            <TabsTrigger value="cost_rates">
              <Settings className="w-4 h-4 mr-2" />
              Rollen
            </TabsTrigger>
            <TabsTrigger value="teams">
              <Users className="w-4 h-4 mr-2" />
              Teams
            </TabsTrigger>
            <TabsTrigger value="pis_sprints">
              <Clock className="w-4 h-4 mr-2" />
              Iterationen
            </TabsTrigger>
            <TabsTrigger value="epmz">
              <DollarSign className="w-4 h-4 mr-2" />
              EPMZ-Preis
            </TabsTrigger>
            <TabsTrigger value="validation">
              <CheckCircle className="w-4 h-4 mr-2" />
              Plausibilisierung
            </TabsTrigger>
          </TabsList>

          <TabsContent value="program">
            <Card className="glass-effect">
              <CardHeader>
                <CardTitle className="text-xl font-bold">Programm bearbeiten</CardTitle>
              </CardHeader>
              <CardContent>
                <ProgramForm
                  program={program}
                  onSubmit={handleUpdateProgram}
                  onCancel={() => fetchData()}
                />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="projects">
            <ProjectsTab programId={programId} onProjectsChange={fetchData} />
          </TabsContent>

          <TabsContent value="teams">
            <TeamsTab programId={programId} />
          </TabsContent>

          <TabsContent value="cost_rates">
            <CostRatesTab programId={programId} mode="standard" />
          </TabsContent>

          <TabsContent value="pis_sprints">
            <IterationsTab programId={programId} />
          </TabsContent>

          <TabsContent value="epmz">
            <EpmzPriceTab programId={programId} />
          </TabsContent>

          <TabsContent value="validation">
            <ValidationTab programId={programId} programName={program.name} />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
