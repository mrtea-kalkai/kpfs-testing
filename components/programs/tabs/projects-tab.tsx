"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Plus,
  Edit,
  Power,
  PowerOff,
  Calendar,
  FileText,
} from "lucide-react";
import { toast } from "sonner";
import { fetchAPI, mutateAPI } from "@/lib/api";
import {
  ProjectDTO,
  ProgramDTO,
  ProjectDTOArraySchema,
  ProjectDTOSchema,
  ProgramDTOSchema,
  ProgramDTOArraySchema,
} from "@/lib/types";
import { format } from "date-fns";
import { de } from "date-fns/locale";
import ProjectForm from "@/components/projects/project-form";

interface ProjectsTabProps {
  programId: string;
  onProjectsChange?: () => void;
}

export default function ProjectsTab({ programId, onProjectsChange }: ProjectsTabProps) {
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [programs, setPrograms] = useState<ProgramDTO[]>([]);
  const [program, setProgram] = useState<ProgramDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectDTO | null>(null);
  const [showInactive, setShowInactive] = useState(false);

  // Ref to avoid multiple form submissions
  const isSubmittingRef = useRef(false);

  // Load projects and program data
  const loadData = useCallback(async () => {
    try {
      setIsLoading(true);

      // Fetch projects for this program
      const projectsData = await fetchAPI<ProjectDTO[]>(
        `/api/projects?program_id=${programId}`,
        ProjectDTOArraySchema
      );

      // Fetch all programs (for the form dropdown)
      const programsData = await fetchAPI<ProgramDTO[]>(
        "/api/programs",
        ProgramDTOArraySchema
      );

      // Fetch the specific program to get budget info
      const programData = await fetchAPI<ProgramDTO>(
        `/api/programs/${programId}`,
        ProgramDTOSchema
      );

      setProjects(projectsData);
      setPrograms(programsData);
      setProgram(programData);
    } catch (error: any) {
      console.error("Fehler beim Laden der Daten:", error);
      toast.error("Fehler beim Laden", {
        description: error.message || "Daten konnten nicht geladen werden",
      });
    } finally {
      setIsLoading(false);
    }
  }, [programId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSubmit = async (projectData: ProjectDTO) => {
    // Prevent duplicate submissions
    if (isSubmittingRef.current) {
      return;
    }

    isSubmittingRef.current = true;

    try {
      if (editingProject?.id) {
        // Update existing project
        await mutateAPI(
          `/api/projects/${editingProject.id}`,
          "PATCH",
          ProjectDTOSchema,
          projectData
        );
        toast.success("Projekt aktualisiert", {
          description: `${projectData.name} wurde erfolgreich aktualisiert.`,
        });
      } else {
        // Create new project
        await mutateAPI(
          "/api/projects",
          "POST",
          ProjectDTOSchema,
          projectData
        );
        toast.success("Projekt erstellt", {
          description: `${projectData.name} wurde erfolgreich erstellt.`,
        });
      }

      setShowForm(false);
      setEditingProject(null);
      await loadData();

      // Notify parent to refresh budget summary
      if (onProjectsChange) {
        onProjectsChange();
      }
    } catch (error: any) {
      console.error("Fehler beim Speichern:", error);
      // Error toasts are already handled in ProjectForm
      throw error; // Re-throw so ProjectForm can handle it
    } finally {
      isSubmittingRef.current = false;
    }
  };

  const handleEdit = (project: ProjectDTO) => {
    setEditingProject(project);
    setShowForm(true);
  };

  const handleToggleActive = async (project: ProjectDTO) => {
    try {
      await mutateAPI(
        `/api/projects/${project.id}`,
        "PATCH",
        ProjectDTOSchema,
        { is_active: !project.is_active } as ProjectDTO
      );

      toast.success(
        project.is_active ? "Projekt deaktiviert" : "Projekt aktiviert",
        {
          description: `${project.name} wurde ${project.is_active ? "deaktiviert" : "aktiviert"}.`,
        }
      );

      await loadData();

      // Notify parent to refresh budget summary
      if (onProjectsChange) {
        onProjectsChange();
      }
    } catch (error: any) {
      console.error("Fehler beim Aktivieren/Deaktivieren:", error);
      toast.error("Fehler", {
        description:
          error.message || "Projekt konnte nicht aktualisiert werden",
      });
    }
  };

  const handleCancel = () => {
    setShowForm(false);
    setEditingProject(null);
  };

  // Badge color helpers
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

  const getProjectTypeColor = (type: string) => {
    switch (type) {
      case "internal":
        return "bg-blue-100 text-blue-800 border-blue-200";
      case "customer":
        return "bg-purple-100 text-purple-800 border-purple-200";
      default:
        return "bg-gray-100 text-gray-800 border-gray-200";
    }
  };

  const getProjectTypeText = (type: string) => {
    switch (type) {
      case "internal":
        return "Internes Vorhaben";
      case "customer":
        return "Kundenvorhaben";
      default:
        return type;
    }
  };

  const getActiveStatusColor = (isActive: boolean | undefined) => {
    return isActive
      ? "bg-green-100 text-green-800 border-green-200"
      : "bg-red-100 text-red-800 border-red-200";
  };

  // Filter projects based on active status toggle
  const filteredProjects = projects.filter((p) =>
    showInactive ? true : p.is_active
  );

  return (
    <Card className="glass-effect">
      <CardHeader>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <FileText className="w-5 h-5"/>
              Projektverwaltung
            </CardTitle>
            <p className="text-sm text-gray-500 mt-1">
              Verwalten Sie die Projekte für dieses Programm
            </p>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center space-x-2">
              <Switch
                id="show-inactive-projects"
                checked={showInactive}
                onCheckedChange={setShowInactive}
              />
              <Label htmlFor="show-inactive-projects" className="text-sm">
                Inaktive anzeigen
              </Label>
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
            >
              <Plus className="w-4 h-4 mr-2" />
              Projekt anlegen
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {showForm && (
          <div className="mb-8">
            <h3 className="text-lg font-semibold mb-4">
              {editingProject ? "Projekt bearbeiten" : "Neues Projekt erstellen"}
            </h3>
            <ProjectForm
              project={editingProject}
              programId={programId}
              programs={programs}
              onSubmit={handleSubmit}
              onCancel={handleCancel}
            />
          </div>
        )}

        {/* Projects Table */}
        <div className="border rounded-lg overflow-hidden">
          <Table>
            <TableHeader className="bg-slate-50">
              <TableRow>
                <TableHead>Projekt</TableHead>
                <TableHead>Projekttyp</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Laufzeit</TableHead>
                <TableHead>Budget</TableHead>
                <TableHead>Aktivität</TableHead>
                <TableHead className="text-right">Aktionen</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array(3)
                  .fill(0)
                  .map((_, i) => (
                    <TableRow key={i}>
                      <TableCell>
                        <Skeleton className="h-4 w-48" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-6 w-20 rounded-full" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-6 w-24 rounded-full" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-4 w-32" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-4 w-24" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-4 w-20" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-6 w-16 rounded-full" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-8 w-20" />
                      </TableCell>
                    </TableRow>
                  ))
              ) : filteredProjects.length > 0 ? (
                filteredProjects.map((project) => (
                  <TableRow
                    key={project.id}
                    className={!project.is_active ? "opacity-60 bg-gray-50" : ""}
                  >
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="font-medium">{project.name}</span>
                        <span className="text-sm text-gray-500">
                          {project.internal_id}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge
                        className={`${getProjectTypeColor(project.project_type)} border`}
                      >
                        {getProjectTypeText(project.project_type)}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge
                        className={`${getStatusColor(project.status)} border`}
                      >
                        {getStatusText(project.status)}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {project.start_date && project.end_date ? (
                        <div className="flex items-center gap-1 text-sm text-gray-600">
                          <Calendar className="w-4 h-4" />
                          {format(new Date(project.start_date), "dd.MM.yy", { locale: de })} - {format(new Date(project.end_date), "dd.MM.yy", { locale: de })}
                        </div>
                      ) : (
                        <span className="text-gray-400">Nicht definiert</span>
                      )}
                    </TableCell>
                    <TableCell className="font-medium">
                      {project.budget ? `CHF ${project.budget.toLocaleString('de-CH')}` : '-'}
                    </TableCell>
                    <TableCell>
                      <Badge
                        className={`${getActiveStatusColor(project.is_active)} border`}
                      >
                        {project.is_active ? "Aktiv" : "Inaktiv"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleEdit(project)}
                        >
                          <Edit className="w-4 h-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleToggleActive(project)}
                        >
                          {project.is_active ? (
                            <PowerOff className="w-4 h-4 text-red-500" />
                          ) : (
                            <Power className="w-4 h-4 text-green-500" />
                          )}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8">
                    {showInactive
                      ? "Keine inaktiven Projekte gefunden."
                      : "Noch keine Projekte für dieses Programm angelegt."}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        {filteredProjects.length > 0 && (
          <div className="mt-4 p-4 bg-green-50 rounded-lg">
            <h4 className="font-medium text-green-900 mb-2">Projekttyp-Information</h4>
            <p className="text-sm text-green-700">
              Der <strong>Projekttyp</strong> bestimmt die Kostensatzberechnung in der Ressourcenplanung:
            </p>
            <ul className="text-sm text-green-700 mt-1 ml-4 list-disc">
              <li><strong>Internes Vorhaben:</strong> Verwendung interner Kostenstellentarife</li>
              <li><strong>Kundenvorhaben:</strong> Verwendung externer Preise</li>
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
