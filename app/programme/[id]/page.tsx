"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter, useParams } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
} from "@/lib/types";
import ProgramForm from "@/components/programs/program-form";
import ProjectsTab from "@/components/programs/tabs/projects-tab";
import TeamsTab from "@/components/programs/tabs/teams-tab";
import CostRatesTab from "@/components/programs/tabs/cost-rates-tab";
import IterationsTab from "@/components/programs/tabs/iterations-tab";
import ValidationTab from "@/components/programs/tabs/validation-tab";

export default function ProgramDetailPage() {
  const router = useRouter();
  const params = useParams();
  const programId = params.id as string;

  const [program, setProgram] = useState<ProgramDTO | null>(null);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);

  const fetchData = useCallback(async () => {
    if (!programId) return;

    setIsLoading(true);
    try {
      // Fetch program data
      const programData = await fetchAPI(
        `/api/programs/${programId}`,
        ProgramDTOSchema
      );
      setProgram(programData);

      // Fetch projects for this program
      const projectsData = await fetchAPI(
        `/api/projects?program_id=${programId}`,
        ProjectDTOArraySchema
      );
      setProjects(projectsData);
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
  // away from /programme/[id] keeps the same program selected everywhere else
  // in the application.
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
      setIsEditing(false);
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
    const programBudget = program?.total_budget || 0;

    let color = "text-green-600";
    if (programBudget > 0) {
      const percentage = (totalProjectBudget / programBudget) * 100;
      if (totalProjectBudget > programBudget) {
        color = "text-red-600";
      } else if (percentage > 80) {
        color = "text-yellow-600";
      }
    }

    return {
      total: totalProjectBudget,
      color,
      count: activeProjects.length,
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

  const getActiveStatusColor = (isActive?: boolean) => {
    return isActive
      ? "bg-green-100 text-green-800 border-green-200"
      : "bg-red-100 text-red-800 border-red-200";
  };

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

        {isEditing ? (
          <Card className="glass-effect mb-8">
            <CardHeader>
              <h2 className="text-xl font-bold">Programm bearbeiten</h2>
            </CardHeader>
            <CardContent>
              <ProgramForm
                program={program}
                onSubmit={handleUpdateProgram}
                onCancel={() => setIsEditing(false)}
              />
            </CardContent>
          </Card>
        ) : (
          <Card className="glass-effect mb-8">
            <CardHeader>
              <div className="flex justify-between items-start">
                <div className="flex items-center gap-4">
                  <FolderOpen className="w-8 h-8 text-blue-600" />
                  <div>
                    <CardTitle className="text-2xl font-bold">{program.name}</CardTitle>
                    <div className="flex items-center gap-4 mt-2">
                      <Badge className={`${getStatusColor(program.status)} border`}>
                        {getStatusText(program.status)}
                      </Badge>
                      <Badge
                        className={`${getActiveStatusColor(program.is_active)} border cursor-pointer`}
                        onClick={handleToggleActive}
                      >
                        {program.is_active ? "Aktiv" : "Inaktiv"}
                      </Badge>
                    </div>
                  </div>
                </div>
                <Button
                  variant="outline"
                  className="hover-lift"
                  onClick={() => setIsEditing(true)}
                >
                  <Edit className="w-4 h-4 mr-2" /> Programm bearbeiten
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-gray-600 mb-6">{program.description}</p>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                <div className="flex items-center gap-2 text-gray-500">
                  <Calendar className="w-4 h-4" />
                  <span>
                    {format(new Date(program.start_date!), "dd.MM.yyyy")} -{" "}
                    {format(new Date(program.end_date!), "dd.MM.yyyy")}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-gray-500">
                  <UserIcon className="w-4 h-4" />
                  <span>{program.program_manager}</span>
                </div>
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <span className="text-gray-500">Programmbudget:</span>
                    <span className="font-semibold text-gray-900">
                      CHF {program.total_budget?.toLocaleString("de-CH")}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-gray-500">Projektbudgets:</span>
                    <span className={`font-semibold ${budgetSummary.color}`}>
                      CHF {budgetSummary.total.toLocaleString("de-CH")} (
                      {budgetSummary.count} Projekte)
                    </span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        <h2 className="text-2xl font-bold text-gray-800 mb-4">
          Programm Konfiguration & Stammdaten
        </h2>

        <Tabs defaultValue="projects" className="w-full">
          <TabsList className="grid w-full grid-cols-2 md:grid-cols-7 mb-4">
            <TabsTrigger value="projects">
              <FileText className="w-4 h-4 mr-2" />
              Projekte
            </TabsTrigger>
            <TabsTrigger value="teams">
              <Users className="w-4 h-4 mr-2" />
              Teams
            </TabsTrigger>
            <TabsTrigger value="cost_rates">
              <Settings className="w-4 h-4 mr-2" />
              Rollen
            </TabsTrigger>
            <TabsTrigger value="pis_sprints">
              <Clock className="w-4 h-4 mr-2" />
              Iterationen
            </TabsTrigger>
            <TabsTrigger value="validation">
              <CheckCircle className="w-4 h-4 mr-2" />
              Plausibilisierung
            </TabsTrigger>
          </TabsList>

          <TabsContent value="projects">
            <ProjectsTab programId={programId} onProjectsChange={fetchData} />
          </TabsContent>

          <TabsContent value="teams">
            <TeamsTab programId={programId} />
          </TabsContent>

          <TabsContent value="cost_rates">
            <CostRatesTab programId={programId} />
          </TabsContent>

          <TabsContent value="pis_sprints">
            <IterationsTab programId={programId} />
          </TabsContent>

          <TabsContent value="validation">
            <ValidationTab programId={programId} programName={program.name} />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
