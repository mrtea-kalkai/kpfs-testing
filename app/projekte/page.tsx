"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Plus,
  Search,
  FileText,
  Calendar,
  User as UserIcon,
  Edit,
  MoreVertical,
  Power,
  PowerOff,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { format } from "date-fns";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import ProjectForm from "@/components/projects/project-form";
import {
  ProjectDTO,
  ProgramDTO,
  UserDTO,
  MitarbeiterDTO,
  ProjectDTOSchema,
  ProjectDTOArraySchema,
  ProgramDTOArraySchema,
  ResourcePlanDTOArraySchema,
  UserDTOSchema,
  MitarbeiterDTOArraySchema,
} from "@/lib/types";
import { toast } from "sonner";
import { fetchAPI } from "@/lib/api";

export default function Projekte() {
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [programs, setPrograms] = useState<ProgramDTO[]>([]);
  const [mitarbeiter, setMitarbeiter] = useState<MitarbeiterDTO[]>([]);
  const [planCosts, setPlanCosts] = useState<Record<string, number>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectDTO | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedProgram, setSelectedProgram] = useState("all");
  const [showInactive, setShowInactive] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserDTO | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

  const refreshData = useCallback(async () => {
    setIsLoading(true);
    try {
      // Fetch with Zod validation - will throw on validation failure
      const [projectsData, programsData, resourcePlansData, mitarbeiterData] = await Promise.all([
        fetchAPI("/api/projects", ProjectDTOArraySchema),
        fetchAPI("/api/programs", ProgramDTOArraySchema),
        fetchAPI("/api/resource-plans-v2", ResourcePlanDTOArraySchema),
        fetchAPI("/api/mitarbeiter", MitarbeiterDTOArraySchema),
      ]);

      setProjects(projectsData);
      setPrograms(programsData);
      setMitarbeiter(mitarbeiterData);

      // Aggregate plan costs by project
      const projectPlanCosts: Record<string, number> = {};
      resourcePlansData.forEach((plan) => {
        if (plan.project_id && typeof plan.calculated_costs === "number") {
          if (!projectPlanCosts[plan.project_id]) {
            projectPlanCosts[plan.project_id] = 0;
          }
          projectPlanCosts[plan.project_id] += plan.calculated_costs;
        }
      });
      setPlanCosts(projectPlanCosts);
    } catch (error) {
      console.error("Error fetching data:", error);
      toast.error(
        error instanceof Error
          ? error.message
          : "Fehler beim Laden der Daten"
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  useEffect(() => {
    const fetchUser = async () => {
      try {
        const user = await fetchAPI("/api/user/me", UserDTOSchema);
        setCurrentUser(user);
      } catch (error) {
        console.error("Error fetching user:", error);
      }
    };

    fetchUser();
  }, []);

  // Set default program filter when user data is loaded
  useEffect(() => {
    if (currentUser?.default_program_id) {
      setSelectedProgram(currentUser.default_program_id);
    }
  }, [currentUser]);

  useEffect(() => {
    if (showForm && formRef.current) {
      const timer = setTimeout(() => {
        formRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 200);

      return () => clearTimeout(timer);
    }
  }, [showForm]);

  useEffect(() => {
    if (showForm && editingProject && formRef.current) {
      const timer = setTimeout(() => {
        formRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 200);

      return () => clearTimeout(timer);
    }
  }, [editingProject, showForm]);

  // Helper function to get project manager name
  const getProjectManagerName = (projectManagerId: string | null | undefined): string => {
    if (!projectManagerId) return "";
    const manager = mitarbeiter.find(m => m.id === projectManagerId);
    if (!manager) return projectManagerId; // Fallback to ID if not found
    return `${manager.first_name} ${manager.last_name}`;
  };

  const handleSubmit = async (projectData: ProjectDTO) => {
    try {
      if (editingProject) {
        await fetchAPI(
          `/api/projects/${editingProject.id}`,
          ProjectDTOSchema,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(projectData),
          }
        );
        toast.success("Projekt aktualisiert");
      } else {
        await fetchAPI("/api/projects", ProjectDTOSchema, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(projectData),
        });
        toast.success("Projekt erstellt");
      }

      setShowForm(false);
      setEditingProject(null);
      refreshData();
    } catch (error) {
      console.error("Error saving project:", error);
      throw error; // Re-throw to let form handle it
    }
  };

  const handleEdit = (project: ProjectDTO) => {
    setEditingProject(project);
    setShowForm(true);
  };

  const handleToggleActive = async (project: ProjectDTO) => {
    try {
      await fetchAPI(`/api/projects/${project.id}`, ProjectDTOSchema, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: !project.is_active }),
      });

      toast.success(
        project.is_active ? "Projekt deaktiviert" : "Projekt aktiviert"
      );
      refreshData();
    } catch (error) {
      console.error("Error toggling project:", error);
      toast.error("Fehler beim Aktualisieren des Projektstatus");
    }
  };

  const handleCancel = () => {
    setShowForm(false);
    setEditingProject(null);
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

  const getProgramName = (programId: string) => {
    const program = programs.find((p) => p.id === programId);
    return program ? program.name : "Unbekanntes Programm";
  };

  const filteredProjects = projects
    .filter((project) => (showInactive ? true : project.is_active))
    .filter((project) =>
      selectedProgram && selectedProgram !== "all" ? project.program_id === selectedProgram : true
    )
    .filter(
      (project) =>
        project.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        project.internal_id?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        project.description?.toLowerCase().includes(searchTerm.toLowerCase())
    );

  return (
    
      <div className="min-h-screen gradient-bg p-6">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
            <div>
              <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-2">
                Projekte
              </h1>
              <p className="text-gray-600 text-lg">
                Verwalten Sie Ihre Projekte und deren Fortschritt
              </p>
            </div>
            <Button
              onClick={() => {
                // If form is already open, close it first then reopen for clean reset
                if (showForm) {
                  setShowForm(false);
                  setEditingProject(null);
                  // Use setTimeout to ensure state update before reopening
                  setTimeout(() => {
                    setShowForm(true);
                  }, 0);
                } else {
                  setEditingProject(null);
                  setShowForm(true);
                }
              }}
              className="bg-gradient-to-r from-green-600 to-green-700 hover:from-green-700 hover:to-green-800 hover-lift"
            >
              <Plus className="w-5 h-5 mr-2" />
              Neues Projekt
            </Button>
          </div>

          {showForm && (
            <Card className="glass-effect mb-8 hover-lift" ref={formRef}>
              <CardHeader>
                <h2 className="text-xl font-bold">
                  {editingProject
                    ? "Projekt bearbeiten"
                    : "Neues Projekt erstellen"}
                </h2>
              </CardHeader>
              <CardContent>
                <ProjectForm
                  project={editingProject}
                  programId={!editingProject ? currentUser?.default_program_id ?? undefined : undefined}
                  programs={programs}
                  onSubmit={handleSubmit}
                  onCancel={handleCancel}
                />
              </CardContent>
            </Card>
          )}

          <Card className="glass-effect mb-6">
            <CardContent className="p-6 flex flex-col md:flex-row gap-4 items-center">
              <div className="relative flex-grow w-full">
                <Search className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                <Input
                  placeholder="Projekte durchsuchen (Name, ID...)"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
              <Select
                value={selectedProgram}
                onValueChange={(value) => setSelectedProgram(value || "all")}
              >
                <SelectTrigger className="w-48">
                  <SelectValue placeholder="Programm Filter" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Alle Programme</SelectItem>
                  {programs.map((program) => (
                    <SelectItem key={program.id!} value={program.id!}>
                      {program.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="flex items-center space-x-2">
                <Switch
                  id="show-inactive"
                  checked={showInactive}
                  onCheckedChange={setShowInactive}
                />
                <Label htmlFor="show-inactive">Inaktive anzeigen</Label>
              </div>
            </CardContent>
          </Card>

          {isLoading ? (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <Card key={i} className="glass-effect">
                  <CardHeader>
                    <div className="flex justify-between items-start">
                      <Skeleton className="h-6 w-48" />
                      <Skeleton className="h-6 w-16 rounded-full" />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <Skeleton className="h-4 w-full mb-4" />
                    <div className="space-y-2">
                      <Skeleton className="h-4 w-32" />
                      <Skeleton className="h-4 w-40" />
                      <Skeleton className="h-4 w-28" />
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : filteredProjects.length > 0 ? (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {filteredProjects.map((project) => {
                const budget = project.budget || 0;
                const plan = planCosts[project.id!] || 0;
                const delta = budget - plan;

                let deltaColor = "text-gray-600";
                if (delta < 0) {
                  deltaColor = "text-red-600"; // Over budget
                } else if (delta > 0) {
                  deltaColor = "text-green-600"; // Under budget
                }

                return (
                  <Card
                    key={project.id}
                    className={`glass-effect hover-lift transition-all ${
                      !project.is_active ? "opacity-60 bg-gray-50" : ""
                    }`}
                  >
                    <CardHeader className="pb-3">
                      <div className="flex justify-between items-start">
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          <div className="w-10 h-10 bg-gradient-to-r from-green-500 to-green-600 rounded-lg flex items-center justify-center flex-shrink-0">
                            <FileText className="w-5 h-5 text-white" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <h3 className="font-bold text-gray-900 truncate">
                              {project.name}
                            </h3>
                            <p className="text-sm text-gray-500">
                              {project.internal_id}
                            </p>
                            <p className="text-xs text-gray-400">
                              {getProgramName(project.program_id)}
                            </p>
                          </div>
                        </div>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="flex-shrink-0 -mr-2 -mt-2"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => handleEdit(project)}>
                              <Edit className="mr-2 h-4 w-4" />
                              <span>Bearbeiten</span>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => handleToggleActive(project)}
                            >
                              {project.is_active ? (
                                <>
                                  <PowerOff className="mr-2 h-4 w-4 text-red-500" />
                                  <span>Deaktivieren</span>
                                </>
                              ) : (
                                <>
                                  <Power className="mr-2 h-4 w-4 text-green-500" />
                                  <span>Aktivieren</span>
                                </>
                              )}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <div className="flex items-center gap-2 mb-3">
                        <Badge
                          className={`${getStatusColor(project.status)} border`}
                        >
                          {getStatusText(project.status)}
                        </Badge>
                        {!project.is_active && (
                          <Badge variant="destructive" className="border">
                            Inaktiv
                          </Badge>
                        )}
                        <Badge variant="outline" className="border">
                          {project.project_type === "internal"
                            ? "Intern"
                            : "Kunde"}
                        </Badge>
                      </div>
                      {project.description && (
                        <p className="text-gray-600 text-sm mb-4 h-10 line-clamp-2">
                          {project.description}
                        </p>
                      )}

                      {project.progress !== undefined && project.progress !== null && (
                        <div className="mb-3">
                          <div className="flex justify-between items-center mb-1">
                            <span className="text-sm text-gray-600">
                              Fortschritt
                            </span>
                            <span className="text-sm font-medium">
                              {project.progress}%
                            </span>
                          </div>
                          <Progress value={project.progress} className="h-2" />
                        </div>
                      )}

                      <div className="space-y-2 text-sm">
                        {project.start_date && (
                          <div className="flex items-center gap-2 text-gray-500">
                            <Calendar className="w-4 h-4" />
                            <span>
                              {format(new Date(project.start_date), "dd.MM.yy")} -{" "}
                              {project.end_date
                                ? format(new Date(project.end_date), "dd.MM.yy")
                                : ""}
                            </span>
                          </div>
                        )}
                        {project.project_manager && (
                          <div className="flex items-center gap-2 text-gray-500">
                            <UserIcon className="w-4 h-4" />
                            <span className="truncate">
                              {getProjectManagerName(project.project_manager)}
                            </span>
                          </div>
                        )}
                      </div>

                      {(budget > 0 || plan > 0) && (
                        <div className="mt-4 pt-3 border-t border-gray-200/60 space-y-1">
                          <div className="flex justify-between items-center text-sm">
                            <span className="text-gray-500">Budget</span>
                            <span className="font-medium text-green-700">
                              CHF {budget.toLocaleString("de-CH")}
                            </span>
                          </div>
                          <div className="flex justify-between items-center text-sm">
                            <span className="text-gray-500">Plankosten</span>
                            <span className="font-medium text-blue-700">
                              CHF {plan.toLocaleString("de-CH")}
                            </span>
                          </div>
                          <div className="flex justify-between items-center text-sm font-bold">
                            <span className="text-gray-500">Delta</span>
                            <span className={deltaColor}>
                              CHF {delta.toLocaleString("de-CH")}
                            </span>
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          ) : (
            <Card className="glass-effect">
              <CardContent className="text-center py-12">
                <FileText className="w-16 h-16 text-gray-300 mx-auto mb-4" />
                <h3 className="text-xl font-semibold text-gray-900 mb-2">
                  {searchTerm || selectedProgram
                    ? "Keine Projekte gefunden"
                    : "Noch keine Projekte"}
                </h3>
                <p className="text-gray-500 mb-6">
                  {searchTerm || selectedProgram
                    ? "Versuchen Sie es mit anderen Suchbegriffen oder Filtern."
                    : "Erstellen Sie Ihr erstes Projekt, um zu beginnen."}
                </p>
                {!searchTerm && !selectedProgram && (
                  <Button
                    onClick={() => {
                      setEditingProject(null);
                      setShowForm(true);
                    }}
                    className="bg-gradient-to-r from-green-600 to-green-700"
                  >
                    <Plus className="w-4 h-4 mr-2" />
                    Erstes Projekt erstellen
                  </Button>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    
  );
}
