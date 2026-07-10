"use client";

import React, { useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { DashboardProject } from "@/lib/steuerung-dashboard-types";
import { getEffectivePhase } from "@/lib/project-phase";

interface ProjekteChartsProps {
  /**
   * The projects currently displayed in the table (already filtered by
   * status / phase). All charts are derived from exactly this set so the
   * graphics always match what is shown below.
   */
  projects: DashboardProject[];
  /**
   * Programm-Budget "Budget (Total)" — the sum of Eigen- + Fremdleistung of
   * the program-level budget records (project_id = null, period_type =
   * "total"). This value is intentionally INDEPENDENT of the status/phase
   * filter and always matches the "Programm-Budget" table on
   * /konfiguration/budgets (column "Budget (Total)").
   */
  programTotalBudget: number;
  /**
   * Programm-Budget "Freigeg. (Total)" — the released (approved) part of the
   * program-level budget. Like {@link programTotalBudget}, this is
   * INDEPENDENT of the status/phase filter and matches the "Programm-Budget"
   * table on /konfiguration/budgets (column "Freigeg. (Total)").
   */
  programReleasedBudget: number;
}

const STATUS_COLORS = {
  planning: "#93C5FD", // blue-300
  active: "#86EFAC", // green-300
  on_hold: "#FDE047", // yellow-300
  completed: "#D1D5DB", // gray-300
  cancelled: "#FCA5A5", // red-300
};

const STATUS_LABELS: Record<string, string> = {
  planning: "geplant",
  active: "laufend",
  on_hold: "pausiert",
  completed: "abgeschlossen",
  cancelled: "abgebrochen",
};

const PHASE_COLORS = {
  initialisierung: "#93C5FD", // blue-300
  umsetzung: "#FDE047", // yellow-300
  abschluss: "#86EFAC", // green-300
  keine: "#D1D5DB", // gray-300 (projects without a phase)
};

const PHASE_LABELS: Record<string, string> = {
  initialisierung: "Initialisierung",
  umsetzung: "Umsetzung",
  abschluss: "Abschluss",
  keine: "Ohne Phase",
};

export function ProjekteCharts({
  projects,
  programTotalBudget,
  programReleasedBudget,
}: ProjekteChartsProps) {
  // Derive every chart from exactly the projects passed in (already filtered),
  // so the graphics always reflect what the table shows.
  const stats = useMemo(() => {
    const byStatus = {
      planning: 0,
      active: 0,
      on_hold: 0,
      completed: 0,
      cancelled: 0,
    };
    const byPhase = {
      initialisierung: 0,
      umsetzung: 0,
      abschluss: 0,
      keine: 0,
    };
    for (const p of projects) {
      if (p.status in byStatus) {
        byStatus[p.status as keyof typeof byStatus] += 1;
      }
      const phase = getEffectivePhase(p) ?? "keine";
      if (phase in byPhase) {
        byPhase[phase as keyof typeof byPhase] += 1;
      }
    }
    return { byStatus, byPhase, total: projects.length };
  }, [projects]);

  const budget = useMemo(() => {
    return projects.reduce(
      (acc, p) => {
        acc.totalForecast += p.forecast || 0;
        acc.personalCosts += p.personal_costs || 0;
        acc.materialCosts += p.material_costs || 0;
        return acc;
      },
      {
        totalForecast: 0,
        personalCosts: 0,
        materialCosts: 0,
      }
    );
  }, [projects]);

  // Calculate donut chart segments for Status
  const statusData = Object.entries(stats.byStatus).filter(([_, v]) => v > 0);
  const statusTotal = stats.total;

  // Calculate donut chart segments for Phase
  const phaseData = Object.entries(stats.byPhase).filter(([_, v]) => v > 0);
  const phaseTotal = stats.total;

  // Budget comparison calculations - now only 3 bars.
  // Programmbudget und Freigegebenes Budget stammen aus den Programm-Budget-
  // Werten (project_id = null, period_type = "total") und sind bewusst
  // UNABHÄNGIG vom Status-/Phasen-Filter. Sie entsprechen exakt den Spalten
  // "Budget (Total)" und "Freigeg. (Total)" der Tabelle "Programm-Budget" auf
  // /konfiguration/budgets (Tab "Programm"). Nur der Forecast folgt weiterhin
  // den aktuell gefilterten Projekten.
  const totalBudget = programTotalBudget;
  const releasedBudget = programReleasedBudget;
  const totalForecast = budget.totalForecast;
  const maxBudgetValue = Math.max(totalBudget, releasedBudget, totalForecast);

  // Personal vs Sach costs (as pie chart)
  const personalCosts = budget.personalCosts;
  const sachCosts = budget.materialCosts;

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat("de-CH", {
      style: "decimal",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(value);
  };

  return (
    <div className="grid grid-cols-4 gap-6">
      {/* Status Donut Chart */}
      <Card className="glass-effect">
        <CardContent className="pt-6">
          <div className="flex justify-center items-center mb-4">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger>
                  <svg width="140" height="140" viewBox="0 0 140 140">
                    <DonutChart
                      data={statusData}
                      colors={STATUS_COLORS}
                      total={statusTotal}
                    />
                    <text
                      x="70"
                      y="70"
                      textAnchor="middle"
                      dominantBaseline="middle"
                      className="text-2xl font-bold"
                      fill="currentColor"
                    >
                      {statusTotal}
                    </text>
                  </svg>
                </TooltipTrigger>
                <TooltipContent className="bg-white border shadow-lg p-3 text-black">
                  <p className="font-semibold mb-2 text-black">Status und Anzahl Projekte pro Status</p>
                  <ul className="space-y-1 text-sm text-black">
                    {Object.entries(stats.byStatus).map(([status, count]) => (
                      <li key={status} className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full"
                          style={{
                            backgroundColor:
                              STATUS_COLORS[status as keyof typeof STATUS_COLORS],
                          }}
                        />
                        {STATUS_LABELS[status]} ({count})
                      </li>
                    ))}
                  </ul>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
          <p className="text-center text-gray-600 font-medium">Status</p>
        </CardContent>
      </Card>

      {/* Phase Donut Chart */}
      <Card className="glass-effect">
        <CardContent className="pt-6">
          <div className="flex justify-center items-center mb-4">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger>
                  <svg width="140" height="140" viewBox="0 0 140 140">
                    <DonutChart
                      data={phaseData}
                      colors={PHASE_COLORS}
                      total={phaseTotal}
                    />
                  </svg>
                </TooltipTrigger>
                <TooltipContent className="bg-white border shadow-lg p-3 text-black">
                  <p className="font-semibold mb-2 text-black">Phase und Anzahl Projekte pro Phase</p>
                  <ul className="space-y-1 text-sm text-black">
                    {Object.entries(stats.byPhase).map(([phase, count]) => (
                      <li key={phase} className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full"
                          style={{
                            backgroundColor:
                              PHASE_COLORS[phase as keyof typeof PHASE_COLORS],
                          }}
                        />
                        {PHASE_LABELS[phase]} ({count})
                      </li>
                    ))}
                  </ul>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
          <p className="text-center text-gray-600 font-medium">Phase</p>
        </CardContent>
      </Card>

      {/* Budget vs Forecast Bar Chart */}
      <Card className="glass-effect">
        <CardContent className="pt-6">
          <div className="flex justify-center items-end gap-2 h-[140px] mb-4">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger className="flex items-end h-full">
                  <div className="flex items-end gap-4 h-full">
                    {/* Budget Bar */}
                    <div className="flex flex-col items-center">
                      <div
                        className="w-14 bg-blue-500 rounded-t"
                        style={{
                          height: `${maxBudgetValue > 0 ? (totalBudget / maxBudgetValue) * 100 : 0}px`,
                          minHeight: totalBudget > 0 ? "10px" : "0",
                        }}
                      />
                    </div>
                    {/* Released Budget Bar (Freigegebenes Budget) */}
                    <div className="flex flex-col items-center">
                      <div
                        className="w-14 bg-green-500 rounded-t"
                        style={{
                          height: `${maxBudgetValue > 0 ? (releasedBudget / maxBudgetValue) * 100 : 0}px`,
                          minHeight: releasedBudget > 0 ? "10px" : "0",
                        }}
                      />
                    </div>
                    {/* Forecast Bar */}
                    <div className="flex flex-col items-center">
                      <div
                        className="w-14 bg-orange-400 rounded-t"
                        style={{
                          height: `${maxBudgetValue > 0 ? (totalForecast / maxBudgetValue) * 100 : 0}px`,
                          minHeight: totalForecast > 0 ? "10px" : "0",
                        }}
                      />
                    </div>
                  </div>
                </TooltipTrigger>
                <TooltipContent className="bg-white border shadow-lg p-3 text-black">
                  <p className="font-semibold mb-2 text-black">Budget vs. Forecast</p>
                  <ul className="space-y-1 text-sm text-black">
                    <li className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded bg-blue-500" />
                      Programmbudget: CHF {formatCurrency(totalBudget)}
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded bg-green-500" />
                      Freigegebenes Budget: CHF {formatCurrency(releasedBudget)}
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded bg-orange-400" />
                      Forecast: CHF {formatCurrency(totalForecast)}
                    </li>
                  </ul>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
          <p className="text-center text-gray-600 font-medium">Budget vs. Forecast</p>
        </CardContent>
      </Card>

      {/* Personal- vs. Sachkosten Pie Chart */}
      <Card className="glass-effect">
        <CardContent className="pt-6">
          <div className="flex justify-center items-center mb-4">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger>
                  <svg width="140" height="140" viewBox="0 0 140 140">
                    <PieChart
                      personalCosts={personalCosts}
                      sachCosts={sachCosts}
                    />
                  </svg>
                </TooltipTrigger>
                <TooltipContent className="bg-white border shadow-lg p-3 text-black">
                  <p className="font-semibold mb-2 text-black">Kosten pro Kuchenstück</p>
                  <ul className="space-y-1 text-sm text-black">
                    <li className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded bg-blue-500" />
                      Personalkosten: CHF {formatCurrency(personalCosts)}
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded bg-yellow-400" />
                      Sachkosten: CHF {formatCurrency(sachCosts)}
                    </li>
                  </ul>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
          <p className="text-center text-gray-600 font-medium">Personal- vs. Sachkosten</p>
        </CardContent>
      </Card>
    </div>
  );
}

// Donut Chart Component
interface DonutChartProps {
  data: [string, number][];
  colors: Record<string, string>;
  total: number;
}

function DonutChart({ data, colors, total }: DonutChartProps) {
  if (total === 0) {
    return (
      <circle
        cx="70"
        cy="70"
        r="50"
        fill="none"
        stroke="#E5E7EB"
        strokeWidth="20"
      />
    );
  }

  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  let cumulativePercentage = 0;

  return (
    <g>
      {data.map(([key, value], index) => {
        const percentage = value / total;
        const strokeDasharray = `${percentage * circumference} ${circumference}`;
        const rotation = cumulativePercentage * 360;
        cumulativePercentage += percentage;

        return (
          <circle
            key={key}
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke={colors[key as keyof typeof colors] || "#9CA3AF"}
            strokeWidth="20"
            strokeDasharray={strokeDasharray}
            transform={`rotate(${rotation - 90} 70 70)`}
          />
        );
      })}
    </g>
  );
}

// Pie Chart Component for Personal vs Sach costs
interface PieChartProps {
  personalCosts: number;
  sachCosts: number;
}

function PieChart({ personalCosts, sachCosts }: PieChartProps) {
  const total = personalCosts + sachCosts;
  
  // No data - show gray circle
  if (total === 0) {
    return (
      <circle
        cx="70"
        cy="70"
        r="55"
        fill="#E5E7EB"
      />
    );
  }

  // Only personal costs - show full blue circle
  if (sachCosts === 0) {
    return (
      <circle
        cx="70"
        cy="70"
        r="55"
        fill="#3B82F6"
      />
    );
  }

  // Only sach costs - show full yellow circle
  if (personalCosts === 0) {
    return (
      <circle
        cx="70"
        cy="70"
        r="55"
        fill="#FBBF24"
      />
    );
  }

  // Both costs present - show pie chart
  const personalPercentage = personalCosts / total;
  const personalAngle = personalPercentage * 360;
  
  // Create arc path for costs
  const createArc = (startAngle: number, endAngle: number, color: string) => {
    const startRad = (startAngle - 90) * Math.PI / 180;
    const endRad = (endAngle - 90) * Math.PI / 180;
    
    const x1 = 70 + 55 * Math.cos(startRad);
    const y1 = 70 + 55 * Math.sin(startRad);
    const x2 = 70 + 55 * Math.cos(endRad);
    const y2 = 70 + 55 * Math.sin(endRad);
    
    const largeArc = endAngle - startAngle > 180 ? 1 : 0;
    
    return (
      <path
        d={`M 70 70 L ${x1} ${y1} A 55 55 0 ${largeArc} 1 ${x2} ${y2} Z`}
        fill={color}
      />
    );
  };

  return (
    <g>
      {createArc(0, personalAngle, "#3B82F6")}
      {createArc(personalAngle, 360, "#FBBF24")}
    </g>
  );
}
