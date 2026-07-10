"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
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
  DropdownMenuCheckboxItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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
  Plus,
  Edit,
  FileText,
  X,
  Save,
  PlusCircle,
  Users,
  Power,
  PowerOff,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { fetchAPI, mutateAPI } from "@/lib/api";
import {
  TeamDTO,
  ProjectDTO,
  CostRateDTO,
  TeamCostRateAssignmentDTO,
  TeamDTOArraySchema,
  ProjectDTOArraySchema,
  CostRateDTOArraySchema,
  TeamCostRateAssignmentDTOArraySchema,
  TeamDTOSchema,
  TeamCostRateAssignmentDTOSchema,
  DeleteResponseDTOSchema,
} from "@/lib/types";
import { formatDate } from "@/lib/utils";
import { format } from "date-fns";
import { z } from "zod";

interface TeamsTabProps {
  programId: string;
}

// Extended types for UI display
interface TeamWithAssignments extends TeamDTO {
  project_name?: string;
  assignments?: CostRateWithAssignment[];
}

interface CostRateWithAssignment extends CostRateDTO {
  assignment_id?: string;
}

export default function TeamsTab({ programId }: TeamsTabProps) {
  const [teams, setTeams] = useState<TeamDTO[]>([]);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [costRates, setCostRates] = useState<CostRateDTO[]>([]);
  const [assignments, setAssignments] = useState<TeamCostRateAssignmentDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingTeam, setEditingTeam] = useState<TeamDTO | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [teamToDelete, setTeamToDelete] = useState<TeamDTO | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Ref to avoid multiple submissions
  const isSubmittingRef = useRef(false);

  // Load all data
  const loadData = useCallback(async () => {
    try {
      setIsLoading(true);

      const [teamsData, projectsData, costRatesData] = await Promise.all([
        fetchAPI<TeamDTO[]>(
          `/api/teams?program_id=${programId}`,
          TeamDTOArraySchema
        ),
        fetchAPI<ProjectDTO[]>(
          `/api/projects?program_id=${programId}`,
          ProjectDTOArraySchema
        ),
        fetchAPI<CostRateDTO[]>(
          `/api/cost-rates?program_id=${programId}&is_active=true`,
          CostRateDTOArraySchema
        ),
      ]);

      setTeams(teamsData);
      setProjects(projectsData);
      setCostRates(costRatesData);

      // Load team cost rate assignments (may not exist yet)
      try {
        const assignmentsData = await fetchAPI<TeamCostRateAssignmentDTO[]>(
          `/api/team-cost-rate-assignments?program_id=${programId}`,
          TeamCostRateAssignmentDTOArraySchema
        );
        setAssignments(assignmentsData);
      } catch (assignmentError) {
        console.warn(
          "TeamCostRateAssignment endpoint not available yet:",
          assignmentError
        );
        setAssignments([]);
      }
    } catch (error: any) {
      console.error("Fehler beim Laden der Team-Daten:", error);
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

  const handleSubmit = async (formData: Partial<TeamDTO>) => {
    // Prevent duplicate submissions
    if (isSubmittingRef.current || isSubmitting) {
      return;
    }

    // Validation
    if (!formData.name?.trim()) {
      toast.error("Fehler", { description: "Teamname ist erforderlich" });
      return;
    }

    if (!formData.project_id) {
      toast.error("Fehler", { description: "Projekt ist erforderlich" });
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);

    try {
      const submitData: TeamDTO = {
        name: formData.name.trim(),
        description: formData.description || null,
        program_id: programId,
        project_id: formData.project_id,
        start_date: formData.start_date || null,
        end_date: formData.end_date || null,
        is_active: formData.is_active ?? true,
      };

      if (editingTeam?.id) {
        // Update existing team
        await mutateAPI(
          `/api/teams/${editingTeam.id}`,
          "PATCH",
          TeamDTOSchema,
          submitData
        );
        toast.success("Team aktualisiert", {
          description: `${submitData.name} wurde erfolgreich aktualisiert.`,
        });
      } else {
        // Create new team
        await mutateAPI("/api/teams", "POST", TeamDTOSchema, submitData);
        toast.success("Team erstellt", {
          description: `${submitData.name} wurde erfolgreich erstellt.`,
        });
      }

      setShowForm(false);
      setEditingTeam(null);
      await loadData();
    } catch (error: any) {
      console.error("Fehler beim Speichern:", error);
      toast.error("Fehler beim Speichern", {
        description: error.message || "Team konnte nicht gespeichert werden",
      });
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleEdit = (team: TeamDTO) => {
    setEditingTeam(team);
    setShowForm(true);
  };

  const handleCancel = () => {
    setShowForm(false);
    setEditingTeam(null);
  };

  const handleToggleActive = async (team: TeamDTO) => {
    try {
      await mutateAPI(
        `/api/teams/${team.id}`,
        "PATCH",
        TeamDTOSchema,
        { is_active: !team.is_active } as TeamDTO
      );

      toast.success(
        team.is_active ? "Team deaktiviert" : "Team aktiviert",
        {
          description: `${team.name} wurde ${team.is_active ? "deaktiviert" : "aktiviert"}.`,
        }
      );

      await loadData();
    } catch (error: any) {
      console.error("Fehler beim Aktivieren/Deaktivieren:", error);
      toast.error("Fehler", {
        description: error.message || "Team konnte nicht aktualisiert werden",
      });
    }
  };

  const handleDelete = async () => {
    if (!teamToDelete?.id) return;

    setIsDeleting(true);
    try {
      await mutateAPI(
        `/api/teams/${teamToDelete.id}`,
        "DELETE",
        DeleteResponseDTOSchema
      );
      toast.success("Team gelöscht", {
        description: `${teamToDelete.name} wurde vollständig entfernt.`,
      });
      setTeamToDelete(null);
      await loadData();
    } catch (error: any) {
      console.error("Fehler beim Löschen:", error);
      toast.error("Fehler beim Löschen", {
        description:
          error.message || "Team konnte nicht gelöscht werden.",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  // Cost Rate Assignment Handlers
  const handleCostRateAssignmentChange = async (
    teamId: string,
    costRateId: string,
    isChecked: boolean,
    assignmentId?: string
  ) => {
    try {
      if (isChecked) {
        // Add assignment
        await mutateAPI(
          "/api/team-cost-rate-assignments",
          "POST",
          TeamCostRateAssignmentDTOSchema,
          {
            team_id: teamId,
            cost_rate_id: costRateId,
            program_id: programId,
          }
        );
        toast.success("Kostensatz zugewiesen");
      } else {
        // Remove assignment
        if (assignmentId) {
          await mutateAPI(
            `/api/team-cost-rate-assignments/${assignmentId}`,
            "DELETE",
            DeleteResponseDTOSchema
          );
          toast.success("Kostensatz entfernt");
        }
      }
      await loadData();
    } catch (error: any) {
      console.error("Fehler beim Ändern der Kostensatz-Zuordnung:", error);
      toast.error("Fehler", {
        description:
          error.message ||
          "Die TeamCostRateAssignment Entität ist noch nicht verfügbar.",
      });
    }
  };

  // Get cost rates assigned to a team
  const getCostRatesForTeam = (teamId: string): CostRateWithAssignment[] => {
    const activeAssignments = assignments.filter(
      (a) => a.team_id === teamId
    );
    return activeAssignments
      .map((assignment) => {
        const costRate = costRates.find((cr) => cr.id === assignment.cost_rate_id);
        if (!costRate) return null;
        return {
          ...costRate,
          assignment_id: assignment.id,
        } as CostRateWithAssignment;
      })
      .filter((cr): cr is CostRateWithAssignment => cr !== null);
  };

  // Get available (unassigned) cost rates for a team
  const getAvailableCostRatesForTeam = (teamId: string): CostRateDTO[] => {
    const assignedCostRateIds = assignments
      .filter((a) => a.team_id === teamId)
      .map((a) => a.cost_rate_id);

    return costRates.filter((cr) => !assignedCostRateIds.includes(cr.id!));
  };

  // Get project name for a team
  const getProjectName = (projectId: string | null | undefined): string => {
    if (!projectId) return "Kein Projekt";
    const project = projects.find((p) => p.id === projectId);
    return project ? project.name : "Unbekannt";
  };

  // Format date range display
  const formatDateRange = (startDate?: string | null, endDate?: string | null): string => {
    if (!startDate && !endDate) return "Laufend";

    const start = startDate ? formatDate(startDate) : "";
    const end = endDate ? formatDate(endDate) : "";

    if (start && end) {
      return `${start} - ${end}`;
    } else if (start) {
      return `ab ${start}`;
    } else if (end) {
      return `bis ${end}`;
    }

    return "Laufend";
  };

  return (
    <Card className="glass-effect">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2"><Users className="w-5 h-5"/>Team- & Kostensatzverwaltung</CardTitle>
        <Button
          onClick={() => {
            setEditingTeam(null);
            setShowForm(true);
          }}
        >
          <Plus className="w-4 h-4 mr-2" />
          Team anlegen
        </Button>
      </CardHeader>
      <CardContent>
        {showForm && (
          <div className="mb-8" key={editingTeam?.id || 'new-team-form'}>
            <h3 className="text-lg font-semibold mb-4">
              {editingTeam ? "Team bearbeiten" : "Neues Team erstellen"}
            </h3>
            <TeamFormInner
              editingTeam={editingTeam}
              programId={programId}
              projects={projects}
              isSubmitting={isSubmitting}
              onSubmit={handleSubmit}
              onCancel={handleCancel}
            />
          </div>
        )}

        {/* Teams Table */}
        <div className="border rounded-lg overflow-hidden">
          <Table>
            <TableHeader className="bg-slate-50">
              <TableRow>
                <TableHead className="w-[20%]">Team Name</TableHead>
                <TableHead className="w-[20%]">Projekt</TableHead>
                <TableHead className="w-[15%]">Status</TableHead>
                <TableHead className="w-[30%]">Zugewiesene Kostensätze</TableHead>
                <TableHead className="text-right w-[15%]">Aktionen</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array(3)
                  .fill(0)
                  .map((_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={5}>
                        <Skeleton className="h-10 w-full" />
                      </TableCell>
                    </TableRow>
                  ))
              ) : teams.length > 0 ? (
                teams.map((team) => {
                  const teamCostRates = getCostRatesForTeam(team.id!);
                  return (
                    <TableRow
                      key={team.id}
                      className={!team.is_active ? "opacity-60 bg-gray-50" : ""}
                    >
                      <TableCell className="font-medium">
                        <div className="flex flex-col">
                          <span>{team.name}</span>
                          <span className="text-xs text-gray-500">
                            {team.start_date && new Date(team.start_date).toLocaleDateString('de-CH')}
                            {team.end_date && ` - ${new Date(team.end_date).toLocaleDateString('de-CH')}`}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <FileText className="w-4 h-4 text-gray-400 flex-shrink-0" />
                          <div>
                            <div className="font-medium text-gray-900 text-sm">{getProjectName(team.project_id)}</div>
                            {projects.find(p => p.id === team.project_id)?.internal_id && (
                              <div className="text-xs text-gray-500">{projects.find(p => p.id === team.project_id)?.internal_id}</div>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge className={`${team.is_active ? 'bg-green-100 text-green-800 border-green-200' : 'bg-red-100 text-red-800 border-red-200'} border`}>
                          {team.is_active ? 'Aktiv' : 'Inaktiv'}
                        </Badge>
                      </TableCell>
                      <TableCell className="align-middle py-3">
                        <div className="flex flex-wrap gap-1 items-center">
                          {teamCostRates.map((costRate) => (
                            <div
                              key={costRate.assignment_id}
                              className="flex items-center gap-1"
                            >
                              <Badge
                                variant="outline"
                                className="bg-blue-50 text-blue-700 border-blue-200 text-xs py-1 px-2"
                              >
                                {costRate.name}
                              </Badge>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() =>
                                  handleCostRateAssignmentChange(
                                    team.id!,
                                    costRate.id!,
                                    false,
                                    costRate.assignment_id
                                  )
                                }
                                className="h-6 w-6 p-0 text-red-500 hover:text-red-700 hover:bg-red-50"
                              >
                                <X className="w-3 h-3" />
                              </Button>
                            </div>
                          ))}
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="outline"
                                size="icon"
                                className="h-7 w-7 border-dashed border-blue-300 text-blue-600 hover:bg-blue-50"
                              >
                                <PlusCircle className="w-4 h-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                              align="end"
                              className="w-80 max-h-96 overflow-y-auto"
                            >
                              <DropdownMenuLabel>
                                Kostensatz zuweisen
                              </DropdownMenuLabel>
                              <DropdownMenuSeparator />
                              {getAvailableCostRatesForTeam(team.id!).length >
                              0 ? (
                                getAvailableCostRatesForTeam(team.id!).map(
                                  (costRate) => (
                                    <DropdownMenuCheckboxItem
                                      key={costRate.id}
                                      checked={false}
                                      onCheckedChange={() =>
                                        handleCostRateAssignmentChange(
                                          team.id!,
                                          costRate.id!,
                                          true
                                        )
                                      }
                                      className="cursor-pointer"
                                    >
                                      <div className="flex flex-col">
                                        <span className="font-medium">
                                          {costRate.name}
                                        </span>
                                        <span className="text-xs text-gray-500">
                                          {costRate.rate_type} • CHF{" "}
                                          {costRate.billing_rate % 1 === 0 ? costRate.billing_rate : costRate.billing_rate.toFixed(2).replace(/\.?0+$/, '')}
                                          {costRate.valid_from &&
                                            ` • ab ${formatDate(costRate.valid_from)}`}
                                        </span>
                                      </div>
                                    </DropdownMenuCheckboxItem>
                                  )
                                )
                              ) : (
                                <div className="px-2 py-1 text-sm text-gray-500">
                                  Alle verfügbaren Kostensätze bereits zugewiesen
                                  oder keine vorhanden.
                                </div>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleEdit(team)}
                            title="Team bearbeiten"
                          >
                            <Edit className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleToggleActive(team)}
                            title={team.is_active ? "Team deaktivieren" : "Team aktivieren"}
                          >
                            {team.is_active ? (
                              <PowerOff className="w-4 h-4 text-red-500" />
                            ) : (
                              <Power className="w-4 h-4 text-green-500" />
                            )}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setTeamToDelete(team)}
                            title="Team löschen"
                          >
                            <Trash2 className="w-4 h-4 text-red-500" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              ) : (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8">
                    Noch keine Teams für dieses Programm angelegt.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>

      <AlertDialog
        open={!!teamToDelete}
        onOpenChange={(open) => {
          if (!open && !isDeleting) setTeamToDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {teamToDelete?.has_plan_data
                ? "Team kann nicht gelöscht werden"
                : "Team löschen?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {teamToDelete?.has_plan_data ? (
                <>
                  Das Team{" "}
                  <span className="font-semibold">{teamToDelete?.name}</span>{" "}
                  kann nicht gelöscht werden, solange ihm Plandaten zugewiesen
                  sind.
                </>
              ) : (
                <>
                  Möchtest du das Team{" "}
                  <span className="font-semibold">{teamToDelete?.name}</span>{" "}
                  wirklich löschen? Diese Aktion kann nicht rückgängig gemacht
                  werden.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            {teamToDelete?.has_plan_data ? (
              <AlertDialogCancel disabled={isDeleting}>
                Schliessen
              </AlertDialogCancel>
            ) : (
              <>
                <AlertDialogCancel disabled={isDeleting}>
                  Abbrechen
                </AlertDialogCancel>
                <AlertDialogAction
                  onClick={(e) => {
                    e.preventDefault();
                    handleDelete();
                  }}
                  disabled={isDeleting}
                  className="bg-red-600 hover:bg-red-700 focus:ring-red-600"
                >
                  {isDeleting ? "Lösche..." : "Löschen"}
                </AlertDialogAction>
              </>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

// Separate form component to ensure clean state
function TeamFormInner({
  editingTeam,
  programId,
  projects,
  isSubmitting,
  onSubmit,
  onCancel,
}: {
  editingTeam: TeamDTO | null;
  programId: string;
  projects: ProjectDTO[];
  isSubmitting: boolean;
  onSubmit: (formData: Partial<TeamDTO>) => void;
  onCancel: () => void;
}) {
  const [formData, setFormData] = useState<Partial<TeamDTO>>(() => {
    if (editingTeam) {
      return {
        ...editingTeam,
        start_date: editingTeam.start_date
          ? new Date(editingTeam.start_date).toISOString().split('T')[0]
          : "",
        end_date: editingTeam.end_date
          ? new Date(editingTeam.end_date).toISOString().split('T')[0]
          : "",
      };
    }
    return {
      program_id: programId,
      name: "",
      description: "",
      project_id: "",
      start_date: "",
      end_date: "",
      is_active: true,
    };
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(formData);
  };

  // The project assignment is locked while editing a team that already has
  // plan data (Plandaten) from the Personalplanung page.
  const projectLocked = Boolean(editingTeam && editingTeam.has_plan_data);

  return (
    <form onSubmit={handleSubmit} className="space-y-4 p-4 border rounded-lg bg-slate-50">
      <div className="grid md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="team-name">Teamname *</Label>
          <Input
            id="team-name"
            value={formData.name || ""}
            onChange={(e) =>
              setFormData({ ...formData, name: e.target.value })
            }
            required
            disabled={isSubmitting}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="project-select">Projekt *</Label>
          {projectLocked ? (
            <TooltipProvider delayDuration={200}>
              <Tooltip>
                <TooltipTrigger asChild>
                  {/* Wrapper span so the tooltip works on a disabled trigger */}
                  <span className="block">
                    <Select
                      value={formData.project_id || ""}
                      disabled
                    >
                      <SelectTrigger id="project-select">
                        <SelectValue placeholder="Projekt zuordnen" />
                      </SelectTrigger>
                      <SelectContent>
                        {projects.map((project) => (
                          <SelectItem key={project.id} value={project.id!}>
                            {project.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  <p>
                    Die Projektzuweisung kann nicht geändert werden, solange dem
                    Team Plandaten zugewiesen sind.
                  </p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          ) : (
            <Select
              value={formData.project_id || ""}
              onValueChange={(value) =>
                setFormData({ ...formData, project_id: value })
              }
              required
              disabled={isSubmitting}
            >
              <SelectTrigger id="project-select">
                <SelectValue placeholder="Projekt zuordnen" />
              </SelectTrigger>
              <SelectContent>
                {projects.map((project) => (
                  <SelectItem key={project.id} value={project.id!}>
                    {project.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="team-description">Beschreibung</Label>
        <Textarea
          id="team-description"
          value={formData.description || ""}
          onChange={(e) =>
            setFormData({ ...formData, description: e.target.value })
          }
          disabled={isSubmitting}
        />
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="start-date">Gültig von *</Label>
          <Input
            id="start-date"
            type="date"
            value={formData.start_date || ""}
            onChange={(e) =>
              setFormData({ ...formData, start_date: e.target.value })
            }
            required
            disabled={isSubmitting}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="end-date">Gültig bis</Label>
          <Input
            id="end-date"
            type="date"
            value={formData.end_date || ""}
            onChange={(e) =>
              setFormData({ ...formData, end_date: e.target.value })
            }
            disabled={isSubmitting}
          />
        </div>
      </div>

      <div className="flex justify-end gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={isSubmitting}
        >
          <X className="w-4 h-4 mr-2" />
          Abbrechen
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          <Save className="w-4 h-4 mr-2" />
          {isSubmitting ? "Speichert..." : "Speichern"}
        </Button>
      </div>
    </form>
  );
}
