"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  CheckCircle2,
  AlertTriangle,
  Info,
  BarChart,
  FileText,
  Layers,
  Users,
  Briefcase,
  Clock,
  Calendar,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { fetchAPI } from "@/lib/api";
import {
  ProjectDTO,
  CostCenterDTO,
  EpicDTO,
  TeamDTO,
  ProgramIncrementDTO,
  SprintDTO,
  ProjectDTOArraySchema,
  CostCenterDTOArraySchema,
  EpicDTOArraySchema,
  TeamDTOArraySchema,
  ProgramIncrementDTOArraySchema,
  SprintDTOArraySchema,
} from "@/lib/types";
import { formatCurrency, formatDate } from "@/lib/utils";

interface ValidationTabProps {
  programId: string;
  programName: string;
}

interface RoleDTO {
  id?: string;
  name: string;
  description?: string | null;
  type?: string;
  is_active?: boolean;
}

interface ValidationData {
  costCenters: CostCenterDTO[];
  projects: ProjectDTO[];
  programIncrements: ProgramIncrementDTO[];
  epics: EpicDTO[];
  teams: TeamDTO[];
  roles: RoleDTO[];
  sprints: SprintDTO[];
}

interface ConfigSectionCounts {
  cost_centers: number;
  projects: number;
  program_increments: number;
  epics: number;
  teams: number;
  roles: number;
  sprints: number;
}

export default function ValidationTab({ programId, programName }: ValidationTabProps) {
  const [data, setData] = useState<ValidationData>({
    costCenters: [],
    projects: [],
    programIncrements: [],
    epics: [],
    teams: [],
    roles: [],
    sprints: [],
  });
  const [isLoading, setIsLoading] = useState(true);

  const loadAllData = useCallback(async () => {
    setIsLoading(true);
    try {
      // Fetch all configuration data in parallel
      const [
        costCentersData,
        projectsData,
        programIncrementsData,
        epicsData,
        teamsData,
        sprintsData,
      ] = await Promise.all([
        fetchAPI<CostCenterDTO[]>(
          `/api/cost-centers?program_id=${programId}`,
          CostCenterDTOArraySchema
        ),
        fetchAPI<ProjectDTO[]>(
          `/api/projects?program_id=${programId}`,
          ProjectDTOArraySchema
        ),
        fetchAPI<ProgramIncrementDTO[]>(
          `/api/program-increments?program_id=${programId}`,
          ProgramIncrementDTOArraySchema
        ),
        fetchAPI<EpicDTO[]>(
          `/api/epics?program_id=${programId}`,
          EpicDTOArraySchema
        ),
        fetchAPI<TeamDTO[]>(
          `/api/teams?program_id=${programId}`,
          TeamDTOArraySchema
        ),
        fetchAPI<SprintDTO[]>(`/api/sprints`, SprintDTOArraySchema),
      ]);

      // Filter active records only
      const activeCostCenters = costCentersData.filter((cc) => cc.is_active !== false);
      const activeProjects = projectsData.filter((p) => p.is_active !== false);
      const activeProgramIncrements = programIncrementsData.filter((pi) => pi.is_active !== false);
      const activeEpics = epicsData.filter((e) => e.is_active !== false);
      const activeTeams = teamsData.filter((t) => t.is_active !== false);

      // Filter sprints that belong to this program's PIs
      const filteredSprints = sprintsData.filter((sprint) =>
        activeProgramIncrements.some((pi) => pi.id === sprint.program_increment_id)
      );

      setData({
        costCenters: activeCostCenters,
        projects: activeProjects,
        programIncrements: activeProgramIncrements,
        epics: activeEpics,
        teams: activeTeams,
        roles: [], // Roles are global, will be populated if API exists
        sprints: filteredSprints,
      });
    } catch (error) {
      console.error("Fehler beim Laden der Konfigurationsdaten:", error);
    } finally {
      setIsLoading(false);
    }
  }, [programId]);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  const getCounts = (): ConfigSectionCounts => {
    return {
      cost_centers: data.costCenters.length,
      projects: data.projects.length,
      program_increments: data.programIncrements.length,
      epics: data.epics.length,
      teams: data.teams.length,
      roles: data.roles.length,
      sprints: data.sprints.length,
    };
  };

  const getCompletionStatus = () => {
    const counts = getCounts();
    const requiredSections = ["cost_centers", "projects", "program_increments"] as const;
    const completedRequired = requiredSections.filter(
      (section) => counts[section] > 0
    ).length;
    const percentage = Math.round(
      (completedRequired / requiredSections.length) * 100
    );
    const isComplete = percentage === 100;

    const missingRequired = requiredSections
      .filter((section) => counts[section] === 0)
      .map((section) => {
        switch (section) {
          case "cost_centers":
            return "Kostenträger";
          case "projects":
            return "Projekte";
          case "program_increments":
            return "PIs";
          default:
            return section;
        }
      });

    return {
      percentage,
      isComplete,
      missingRequired,
    };
  };

  const status = getCompletionStatus();
  const counts = getCounts();

  interface ConfigSectionProps {
    title: string;
    icon: React.ElementType;
    count: number;
    items: any[];
    renderItem: (item: any) => React.ReactNode;
    sectionKey: string;
    required?: boolean;
    infoText?: string;
  }

  const ConfigSection = ({
    title,
    icon: Icon,
    count,
    items,
    renderItem,
    sectionKey,
    required = false,
  }: ConfigSectionProps) => {
    return (
      <AccordionItem value={sectionKey} className="border-0">
        <AccordionTrigger className="hover:no-underline p-0 [&>svg]:hidden [&[data-state=open]_.chevron-right]:hidden [&[data-state=closed]_.chevron-down]:hidden">
          <Button
            variant="ghost"
            className="w-full justify-between p-4 h-auto hover:bg-gray-50"
            type="button"
          >
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <ChevronRight className="w-4 h-4 text-gray-500 chevron-right" />
                <ChevronDown className="w-4 h-4 text-gray-500 chevron-down" />
                <Icon className="w-5 h-5 text-blue-600" />
              </div>
              <div className="text-left">
                <h3 className="font-semibold text-gray-900">{title}</h3>
                <p className="text-sm text-gray-500">{count} Einträge konfiguriert</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {required && count === 0 && (
                <AlertTriangle className="w-5 h-5 text-orange-500" />
              )}
              {count > 0 && (
                <CheckCircle2 className="w-5 h-5 text-green-500" />
              )}
              <Badge variant={count > 0 ? "default" : "secondary"}>
                {count}
              </Badge>
            </div>
          </Button>
        </AccordionTrigger>
        <AccordionContent className="px-4 pb-4">
          <div className="space-y-2 ml-8">
            {count > 0 ? (
              items.map(renderItem)
            ) : (
              <div className="flex items-center gap-2 p-3 bg-gray-50 rounded-lg">
                <Info className="w-4 h-4 text-gray-400" />
                <span className="text-sm text-gray-600">
                  Keine {title.toLowerCase()} konfiguriert
                  {required && " (erforderlich)"}
                </span>
              </div>
            )}
          </div>
        </AccordionContent>
      </AccordionItem>
    );
  };

  const getApprovalStatusBadge = (approvalStatus: string) => {
    return approvalStatus === "freigegeben"
      ? "bg-green-100 text-green-800 border-green-200"
      : "bg-yellow-100 text-yellow-800 border-yellow-200";
  };

  const getApprovalStatusText = (approvalStatus: string) => {
    return approvalStatus === "freigegeben" ? "Freigegeben" : "Offen";
  };

  const getProjectStatusBadge = (status: string) => {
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

  const getProjectStatusText = (status: string) => {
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

  const getProjectTypeText = (type: string) => {
    return type === "internal" ? "Internes Vorhaben" : "Kundenvorhaben";
  };

  const getReleaseStatusBadge = (releaseStatus: string) => {
    switch (releaseStatus) {
      case "done":
        return "bg-green-100 text-green-800 border-green-200";
      case "implementing":
        return "bg-blue-100 text-blue-800 border-blue-200";
      case "backlog":
        return "bg-gray-100 text-gray-800 border-gray-200";
      default:
        return "bg-gray-100 text-gray-800 border-gray-200";
    }
  };

  const getReleaseStatusText = (releaseStatus: string) => {
    switch (releaseStatus) {
      case "done":
        return "Fertig";
      case "implementing":
        return "In Umsetzung";
      case "backlog":
        return "Backlog";
      default:
        return releaseStatus;
    }
  };

  const getEpicTypeText = (type: string) => {
    switch (type) {
      case "personal_team":
        return "Personal (Team)";
      case "personal_management":
        return "Personal (Führung)";
      case "material":
        return "Sachmittel";
      default:
        return type;
    }
  };

  return (
    <div className="space-y-6">
      {/* Summary Card */}
      <Card className="glass-effect">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CheckCircle2 className="w-6 h-6 text-blue-600" />
            Konfiguration für Programm "{programName}"
          </CardTitle>
          <div className="flex items-center gap-4 pt-2">
            <div className="flex items-center gap-2">
              {status.isComplete ? (
                <CheckCircle2 className="w-5 h-5 text-green-500" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-orange-500" />
              )}
              <span
                className={`font-medium ${
                  status.isComplete ? "text-green-700" : "text-orange-700"
                }`}
              >
                {status.isComplete
                  ? "Konfiguration vollständig"
                  : "Konfiguration unvollständig"}
              </span>
            </div>
            <Badge variant="outline" className="text-sm">
              {status.percentage}% konfiguriert
            </Badge>
          </div>
        </CardHeader>
      </Card>

      {/* Configuration Sections */}
      <Card className="glass-effect">
        <CardContent className="p-0">
          {isLoading ? (
            <div className="space-y-4 p-6">
              {Array(6)
                .fill(0)
                .map((_, i) => (
                  <div key={i} className="flex items-center gap-4">
                    <Skeleton className="h-12 w-12" />
                    <div className="flex-1">
                      <Skeleton className="h-5 w-48 mb-2" />
                      <Skeleton className="h-4 w-32" />
                    </div>
                    <Skeleton className="h-6 w-16 rounded-full" />
                  </div>
                ))}
            </div>
          ) : (
            <Accordion type="multiple" defaultValue={["costCenters", "projects"]} className="w-full divide-y divide-gray-200">
              <ConfigSection
                title="Kostenträger (LBC)"
                icon={BarChart}
                count={counts.cost_centers}
                items={data.costCenters}
                sectionKey="costCenters"
                required={true}
                renderItem={(costCenter: CostCenterDTO) => (
                  <div
                    key={costCenter.id}
                    className="flex items-center justify-between p-3 bg-white rounded-lg border"
                  >
                    <div className="flex items-center gap-3">
                      <BarChart className="w-4 h-4 text-gray-400" />
                      <div>
                        <span className="text-base font-medium">{costCenter.name}</span>
                        <div className="text-sm text-gray-500">
                          {costCenter.type} • CHF {costCenter.budget?.toLocaleString('de-CH')}
                        </div>
                      </div>
                    </div>
                    <Badge
                      className={`${getApprovalStatusBadge(costCenter.approval_status)} border`}
                    >
                      {getApprovalStatusText(costCenter.approval_status)}
                    </Badge>
                  </div>
                )}
              />

              {/* Projects */}
              <ConfigSection
                title="Projekte"
                icon={FileText}
                count={counts.projects}
                items={data.projects}
                sectionKey="projects"
                required={true}
                renderItem={(project: ProjectDTO) => (
                  <div
                    key={project.id}
                    className="flex items-center justify-between p-3 bg-white rounded-lg border"
                  >
                    <div className="flex items-center gap-3">
                      <FileText className="w-4 h-4 text-gray-400" />
                      <div>
                        <span className="text-base font-medium">{project.name}</span>
                        <div className="text-sm text-gray-500">
                          {project.internal_id} • {getProjectTypeText(project.project_type)}
                        </div>
                      </div>
                    </div>
                    <Badge
                      className={`${getProjectStatusBadge(project.status)} border`}
                    >
                      {project.status}
                    </Badge>
                  </div>
                )}
              />

              {/* Epics */}
              <ConfigSection
                title="Epics"
                icon={Layers}
                count={counts.epics}
                items={data.epics}
                sectionKey="epics"
                renderItem={(epic: EpicDTO) => (
                  <div
                    key={epic.id}
                    className="flex items-center justify-between p-3 bg-white rounded-lg border"
                  >
                    <div className="flex items-center gap-3">
                      <Layers className="w-4 h-4 text-gray-400" />
                      <div>
                        <span className="text-base font-medium">{epic.name}</span>
                        <div className="text-sm text-gray-500">
                          {getEpicTypeText(epic.type)}{epic.budget && ` • CHF ${epic.budget.toLocaleString('de-CH')}`}
                        </div>
                      </div>
                    </div>
                    <Badge
                      className={`${getReleaseStatusBadge(epic.release_status)} border`}
                    >
                      {epic.release_status}
                    </Badge>
                  </div>
                )}
              />

              {/* Teams */}
              <ConfigSection
                title="Teams"
                icon={Users}
                count={counts.teams}
                items={data.teams}
                sectionKey="teams"
                renderItem={(team: TeamDTO) => (
                  <div
                    key={team.id}
                    className="flex items-center justify-between p-3 bg-white rounded-lg border"
                  >
                    <div className="flex items-center gap-3">
                      <Users className="w-4 h-4 text-gray-400" />
                      <div>
                        <span className="text-base font-medium">{team.name}</span>
                        {team.description && (
                          <div className="text-sm text-gray-500">
                            {team.description}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              />

              {/* Roles (Global) */}
              <ConfigSection
                title="Rollen (Global)"
                icon={Briefcase}
                count={counts.roles}
                items={data.roles}
                sectionKey="roles"
                renderItem={(role: RoleDTO) => (
                  <div
                    key={role.id}
                    className="flex items-center justify-between p-3 bg-white rounded-lg border"
                  >
                    <div className="flex items-center gap-3">
                      <Briefcase className="w-4 h-4 text-gray-400" />
                      <div>
                        <span className="text-base font-medium">{role.name}</span>
                        {role.type && (
                          <div className="text-sm text-gray-500">{role.type}</div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              />

              {/* Program Increments */}
              <ConfigSection
                title="Program Increments"
                icon={Clock}
                count={counts.program_increments}
                items={data.programIncrements}
                sectionKey="pis"
                required={true}
                renderItem={(pi: ProgramIncrementDTO) => (
                  <div
                    key={pi.id}
                    className="flex items-center justify-between p-3 bg-white rounded-lg border"
                  >
                    <div className="flex items-center gap-3">
                      <Clock className="w-4 h-4 text-gray-400" />
                      <div>
                        <span className="text-base font-medium">{pi.name}</span>
                        <div className="text-sm text-gray-500">
                          {new Date(pi.start_date).toLocaleDateString('de-CH')} - {new Date(pi.end_date).toLocaleDateString('de-CH')}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              />

              {/* Sprints */}
              <ConfigSection
                title="Sprints"
                icon={Calendar}
                count={counts.sprints}
                items={data.sprints}
                sectionKey="sprints"
                renderItem={(sprint: SprintDTO) => {
                  const pi = data.programIncrements.find(
                    (p) => p.id === sprint.program_increment_id
                  );
                  return (
                    <div
                      key={sprint.id}
                      className="flex items-center justify-between p-3 bg-white rounded-lg border"
                    >
                      <div className="flex items-center gap-3">
                        <Calendar className="w-4 h-4 text-gray-400" />
                        <div>
                          <span className="text-base font-medium">{sprint.name}</span>
                          <div className="text-sm text-gray-500">
                            {pi?.name} • {new Date(sprint.start_date).toLocaleDateString('de-CH')} - {new Date(sprint.end_date).toLocaleDateString('de-CH')}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                }}
              />
            </Accordion>
          )}
        </CardContent>
      </Card>

      {!status.isComplete && (
        <Card className="glass-effect border-orange-200 bg-orange-50">
          <CardContent className="p-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-orange-600 mt-0.5" />
              <div>
                <h4 className="font-medium text-orange-900 mb-2">
                  Erforderliche Konfiguration unvollständig
                </h4>
                <p className="text-sm text-orange-700 mb-3">
                  Folgende Stammdaten müssen konfiguriert werden, bevor die Planung gestartet werden kann:
                </p>
                <ul className="text-sm text-orange-700 list-disc list-inside space-y-1">
                  {status.missingRequired.map((name) => (
                    <li key={name}>{name}</li>
                  ))}
                </ul>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
