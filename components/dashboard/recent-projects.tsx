"use client";

import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { FileText, Calendar, User, ArrowRight } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { format } from "date-fns";
import { de } from "date-fns/locale";
import Link from "next/link";
import { ProgramDTO, ProjectDTO, MitarbeiterDTO } from "@/lib/types";

interface RecentProjectsProps {
  projects: ProjectDTO[];
  programs: ProgramDTO[];
  mitarbeiter: MitarbeiterDTO[];
  isLoading: boolean;
  getStatusColor: (status: string) => string;
  getStatusText: (status: string) => string;
}

export default function RecentProjects({
  projects,
  programs,
  mitarbeiter,
  isLoading,
  getStatusColor,
  getStatusText,
}: RecentProjectsProps) {
  const recentProjects = projects.slice(0, 5);

  const getProgramName = (programId: string) => {
    const program = programs.find((p) => p.id === programId);
    return program ? program.name : "Unbekanntes Programm";
  };

  const getProjectManagerName = (projectManagerId: string | null | undefined): string => {
    if (!projectManagerId) return "";
    const manager = mitarbeiter.find(m => m.id === projectManagerId);
    if (!manager) return projectManagerId; // Fallback to ID if not found
    return `${manager.first_name} ${manager.last_name}`;
  };

  return (
    <Card className="glass-effect hover-lift">
      <CardHeader className="pb-4">
        <div className="flex justify-between items-center">
          <CardTitle className="text-xl font-bold flex items-center gap-2">
            <FileText className="w-5 h-5 text-green-600" />
            Aktuelle Projekte
          </CardTitle>
          <Link href="/projekte">
            <Button variant="outline" size="sm" className="hover-lift">
              Alle anzeigen
              <ArrowRight className="w-4 h-4 ml-1" />
            </Button>
          </Link>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="p-4 border rounded-lg">
                <div className="flex justify-between items-start mb-3">
                  <Skeleton className="h-5 w-48" />
                  <Skeleton className="h-6 w-16 rounded-full" />
                </div>
                <Skeleton className="h-4 w-32 mb-2" />
                <Skeleton className="h-2 w-full mb-2" />
                <div className="flex gap-4 text-sm">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-4 w-32" />
                </div>
              </div>
            ))}
          </div>
        ) : recentProjects.length > 0 ? (
          <div className="space-y-4">
            {recentProjects.map((project) => (
              <div
                key={project.id}
                className="p-4 border rounded-lg bg-white/50 hover:bg-white/80 transition-colors"
              >
                <div className="flex justify-between items-start mb-3">
                  <div>
                    <h4 className="font-semibold text-gray-900">{project.name}</h4>
                    <p className="text-sm text-gray-500">
                      {getProgramName(project.program_id)}
                    </p>
                  </div>
                  <Badge className={`${getStatusColor(project.status)} border`}>
                    {getStatusText(project.status)}
                  </Badge>
                </div>

                <div className="mb-3">
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-sm text-gray-600">Fortschritt</span>
                    <span className="text-sm font-medium">
                      {project.progress || 0}%
                    </span>
                  </div>
                  <Progress value={project.progress || 0} className="h-2" />
                </div>

                <div className="flex gap-4 text-sm text-gray-500">
                  {project.start_date && (
                    <div className="flex items-center gap-1">
                      <Calendar className="w-4 h-4" />
                      {format(new Date(project.start_date), "dd.MM.yyyy", {
                        locale: de,
                      })}
                    </div>
                  )}
                  {project.project_manager && (
                    <div className="flex items-center gap-1">
                      <User className="w-4 h-4" />
                      {getProjectManagerName(project.project_manager)}
                    </div>
                  )}
                  {project.budget && (
                    <div className="font-medium text-green-600">
                      CHF {project.budget.toLocaleString("de-CH")}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-8">
            <FileText className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">
              Keine Projekte vorhanden
            </h3>
            <p className="text-gray-500 mb-4">
              Erstellen Sie Ihr erstes Projekt, um zu beginnen.
            </p>
            <Link href="/projekte">
              <Button className="bg-gradient-to-r from-green-600 to-green-700">
                Projekt erstellen
              </Button>
            </Link>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
