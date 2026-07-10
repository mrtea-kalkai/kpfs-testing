"use client";

import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PieChart, AlertTriangle } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { BudgetDTO, CostPlanDTO, ResourcePlanDTO } from "@/lib/types";

interface BudgetOverviewProps {
  budgets: BudgetDTO[];
  costPlans: CostPlanDTO[];
  resourcePlans: ResourcePlanDTO[];
  isLoading: boolean;
}

export default function BudgetOverview({
  budgets,
  costPlans,
  resourcePlans,
  isLoading,
}: BudgetOverviewProps) {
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
    const personnelCosts = resourcePlans
      .filter((plan) => plan.is_active !== false && plan.planning_level === 'detailed')
      .reduce((sum, plan) => sum + (plan.calculated_costs || 0), 0);
    
    // 2. Material costs from cost plans (planned amounts)
    const materialCosts = costPlans
      .filter((plan) => plan.status === 'planned' && plan.is_active !== false)
      .reduce((sum, plan) => sum + (plan.amount || 0), 0);
    
    return personnelCosts + materialCosts;
  };

  const totalBudget = calculateTotalBudget();
  const totalPlannedCosts = calculateTotalPlannedCosts();
  const budgetUtilization =
    totalBudget > 0 ? (totalPlannedCosts / totalBudget) * 100 : 0;

  return (
    <Card className="glass-effect hover-lift">
      <CardHeader>
        <CardTitle className="text-lg flex items-center gap-2">
          <PieChart className="w-5 h-5 text-purple-600" />
          Budget-Übersicht
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-6 w-full" />
            <Skeleton className="h-6 w-3/4" />
            <Skeleton className="h-6 w-1/2" />
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <div className="flex justify-between items-center mb-1">
                <span className="text-sm text-gray-600">Gesamtbudget</span>
                <span className="font-semibold">
                  CHF {totalBudget.toLocaleString("de-CH")}
                </span>
              </div>
              <div className="flex justify-between items-center mb-1">
                <span className="text-sm text-gray-600">Geplante Kosten</span>
                <span className="font-semibold text-orange-600">
                  CHF {totalPlannedCosts.toLocaleString("de-CH")}
                </span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2 mb-2">
                <div
                  className={`h-2 rounded-full transition-all ${
                    budgetUtilization > 100
                      ? "bg-red-500"
                      : budgetUtilization > 80
                      ? "bg-yellow-500"
                      : "bg-green-500"
                  }`}
                  style={{ width: `${Math.min(budgetUtilization, 100)}%` }}
                ></div>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-xs text-gray-500">
                  Auslastung: {budgetUtilization.toFixed(1)}%
                </span>
                {budgetUtilization > 100 && (
                  <div className="flex items-center text-red-600">
                    <AlertTriangle className="w-4 h-4 mr-1" />
                    <span className="text-xs">Überbudget!</span>
                  </div>
                )}
              </div>
            </div>

            {budgets.length === 0 && costPlans.length === 0 ? (
              <div className="text-center py-4">
                <PieChart className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                <p className="text-sm text-gray-500">
                  Noch keine Budget- oder Kostendaten erfasst
                </p>
              </div>
            ) : (
              <div className="pt-2 border-t">
                <div className="flex justify-between items-center text-sm">
                  <span className="text-gray-600">Verfügbares Budget</span>
                  <span
                    className={`font-medium ${
                      totalBudget - totalPlannedCosts < 0
                        ? "text-red-600"
                        : "text-green-600"
                    }`}
                  >
                    CHF{" "}
                    {(totalBudget - totalPlannedCosts).toLocaleString("de-CH")}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
