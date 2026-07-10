"use client";

import React, { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import {
  FolderOpen,
  Plus,
  AlertCircle,
} from "lucide-react";
import { fetchAPI } from "@/lib/api";
import {
  ProgramDTO,
  ProjectDTO,
  BudgetDTO,
  CostPlanDTO,
  MitarbeiterDTO,
  ResourcePlanDTO,
  ProgramDTOArraySchema,
  ProjectDTOArraySchema,
  BudgetDTOArraySchema,
  CostPlanDTOArraySchema,
  MitarbeiterDTOArraySchema,
  ResourcePlanDTOArraySchema,
} from "@/lib/types";
import StatsOverview from "@/components/dashboard/stats-overview";
import ActivePrograms from "@/components/dashboard/active-programs";
import RecentProjects from "@/components/dashboard/recent-projects";
import BudgetOverview from "@/components/dashboard/budget-overview";

export default function DashboardPage() {
  const [programs, setPrograms] = useState<ProgramDTO[]>([]);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [budgets, setBudgets] = useState<BudgetDTO[]>([]);
  const [costPlans, setCostPlans] = useState<CostPlanDTO[]>([]);
  const [mitarbeiter, setMitarbeiter] = useState<MitarbeiterDTO[]>([]);
  const [resourcePlans, setResourcePlans] = useState<ResourcePlanDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadDashboardData();
  }, []);

  const loadDashboardData = async () => {
    setIsLoading(true);
    try {
      const [programsData, projectsData, budgetsData, costPlansData, mitarbeiterData, resourcePlansData] = await Promise.all([
        fetchAPI<ProgramDTO[]>("/api/programs", ProgramDTOArraySchema),
        fetchAPI<ProjectDTO[]>("/api/projects", ProjectDTOArraySchema),
        fetchAPI<BudgetDTO[]>("/api/budgets", BudgetDTOArraySchema),
        fetchAPI<CostPlanDTO[]>("/api/cost-plans", CostPlanDTOArraySchema),
        fetchAPI<MitarbeiterDTO[]>("/api/mitarbeiter", MitarbeiterDTOArraySchema),
        fetchAPI<ResourcePlanDTO[]>("/api/resource-plans-v2", ResourcePlanDTOArraySchema),
      ]);

      console.log('🔍 Dashboard Daten geladen:', {
        programs: programsData.length,
        programNames: programsData.map(p => ({ id: p.id, name: p.name })),
        projects: projectsData.length,
        resourcePlans: resourcePlansData.length,
        costPlans: costPlansData.length,
      });

      setPrograms(programsData);
      setProjects(projectsData);
      setBudgets(budgetsData);
      setCostPlans(costPlansData);
      setMitarbeiter(mitarbeiterData);
      setResourcePlans(resourcePlansData);
    } catch (error) {
      console.error("Fehler beim Laden der Dashboard-Daten:", error);
    }
    setIsLoading(false);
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

  return (
    
      <div className="min-h-screen gradient-bg p-6">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
            <div>
              <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-2">
                Dashboard
              </h1>
              <p className="text-gray-600 text-lg">
                Überblick über Ihre Programme und Projekte
              </p>
            </div>
            <div className="flex gap-3 w-full md:w-auto">
              <Link href="/programme" className="flex-1 md:flex-none">
                <Button variant="outline" className="w-full hover-lift">
                  <FolderOpen className="w-4 h-4 mr-2" />
                  Programme verwalten
                </Button>
              </Link>
              <Link href="/projekte" className="flex-1 md:flex-none">
                <Button className="w-full bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 hover-lift">
                  <Plus className="w-4 h-4 mr-2" />
                  Neues Projekt
                </Button>
              </Link>
            </div>
          </div>

          <StatsOverview
            programs={programs}
            projects={projects}
            budgets={budgets}
            costPlans={costPlans}
            resourcePlans={resourcePlans}
            isLoading={isLoading}
          />

          <div className="grid lg:grid-cols-3 gap-6 mt-8">
            <div className="lg:col-span-2 space-y-6">
              <ActivePrograms
                programs={programs}
                isLoading={isLoading}
                getStatusColor={getStatusColor}
                getStatusText={getStatusText}
              />
              <RecentProjects
                projects={projects}
                programs={programs}
                mitarbeiter={mitarbeiter}
                isLoading={isLoading}
                getStatusColor={getStatusColor}
                getStatusText={getStatusText}
              />
            </div>

            <div className="space-y-6">
              <BudgetOverview
                budgets={budgets}
                costPlans={costPlans}
                resourcePlans={resourcePlans}
                isLoading={isLoading}
              />
              <Card className="glass-effect hover-lift">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <AlertCircle className="w-5 h-5 text-orange-500" />
                    Benachrichtigungen
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    <div className="p-3 bg-blue-50 rounded-lg border-l-4 border-blue-500">
                      <p className="text-sm font-medium text-blue-900">
                        System bereit
                      </p>
                      <p className="text-xs text-blue-700 mt-1">
                        KPFS ist einsatzbereit und wartet auf Ihre Daten
                      </p>
                    </div>
                    <div className="p-3 bg-green-50 rounded-lg border-l-4 border-green-500">
                      <p className="text-sm font-medium text-green-900">
                        Willkommen!
                      </p>
                      <p className="text-xs text-green-700 mt-1">
                        Beginnen Sie mit der Erstellung Ihres ersten Programms
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </div>
    
  );
}
