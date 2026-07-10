"use client";

import React from "react";
import { Card, CardContent } from "@/components/ui/card";
import {
  FolderOpen,
  FileText,
  TrendingUp,
  Calculator,
  PieChart,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { ProgramDTO, ProjectDTO, BudgetDTO, CostPlanDTO, ResourcePlanDTO } from "@/lib/types";

interface StatsOverviewProps {
  programs: ProgramDTO[];
  projects: ProjectDTO[];
  budgets: BudgetDTO[];
  costPlans: CostPlanDTO[];
  resourcePlans: ResourcePlanDTO[];
  isLoading: boolean;
}

export default function StatsOverview({
  programs,
  projects,
  budgets,
  costPlans,
  resourcePlans,
  isLoading,
}: StatsOverviewProps) {
  const calculateTotalBudget = () => {
    // Only sum program budgets, not project budgets (they're included in program budgets)
    return budgets
      .filter((budget) => budget.program_id && !budget.project_id)
      .reduce((sum, budget) => sum + (budget.amount || 0), 0);
  };

  const calculateTotalPlannedCosts = () => {
    // Sum ACTIVE resource plans (Personalkosten) + cost plans (Sachkosten)
    // Only count DETAILED planning level (matching Ressourcenplanung view)
    
    // 1. Personnel costs from active DETAILED resource plans
    const activeDetailedPlans = resourcePlans.filter(
      (plan) => plan.is_active !== false && plan.planning_level === 'detailed'
    );
    
    const personnelCosts = activeDetailedPlans
      .reduce((sum, plan) => sum + (plan.calculated_costs || 0), 0);
    
    // 2. Material costs from cost plans (planned amounts)
    const materialCosts = costPlans
      .filter((plan) => plan.status === 'planned' && plan.is_active !== false)
      .reduce((sum, plan) => sum + (plan.amount || 0), 0);
    
    return personnelCosts + materialCosts;
  };

  const getActivePrograms = () => {
    return programs.filter((p) => p.is_active !== false).length;
  };

  const getActiveProjects = () => {
    return projects.filter((p) => p.status === "active").length;
  };

  const stats = [
    {
      title: "Aktive Programme",
      value: getActivePrograms(),
      total: programs.length,
      icon: FolderOpen,
      color: "bg-blue-500",
      bgColor: "bg-blue-50",
    },
    {
      title: "Laufende Projekte",
      value: getActiveProjects(),
      total: projects.length,
      icon: FileText,
      color: "bg-green-500",
      bgColor: "bg-green-50",
    },
    {
      title: "Gesamtbudget",
      value: `CHF ${calculateTotalBudget().toLocaleString('de-CH')}`,
      icon: PieChart,
      color: "bg-purple-500",
      bgColor: "bg-purple-50",
    },
    {
      title: "Geplante Kosten",
      value: `CHF ${calculateTotalPlannedCosts().toLocaleString('de-CH')}`,
      icon: Calculator,
      color: "bg-orange-500",
      bgColor: "bg-orange-50",
    },
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
      {stats.map((stat, index) => (
        <Card key={index} className="glass-effect hover-lift">
          <CardContent className="p-6">
            {isLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-12 w-12 rounded-xl" />
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-8 w-16" />
              </div>
            ) : (
              <>
                <div className="flex justify-between items-start mb-4">
                  <div className={`p-3 rounded-xl ${stat.bgColor}`}>
                    <stat.icon
                      className={`w-6 h-6 ${stat.color.replace("bg-", "text-")}`}
                    />
                  </div>
                  {stat.total !== undefined && (
                    <div className="flex items-center text-sm text-gray-500">
                      <TrendingUp className="w-4 h-4 mr-1" />
                      von {stat.total}
                    </div>
                  )}
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-600 mb-1">
                    {stat.title}
                  </p>
                  <p className="text-2xl font-bold text-gray-900">{stat.value}</p>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
