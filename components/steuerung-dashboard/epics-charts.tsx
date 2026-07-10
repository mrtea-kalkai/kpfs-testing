"use client";

import React, { useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { DashboardEpic } from "@/lib/steuerung-dashboard-types";

interface EpicsChartsProps {
  /**
   * Die Epics, die aktuell in der Tabelle angezeigt werden (bereits nach
   * Status/Typ/Projekt gefiltert). Alle Grafiken werden ausschliesslich aus
   * dieser Liste berechnet, damit sie exakt das abbilden, was unten in der
   * Tabelle angezeigt wird.
   */
  epics: DashboardEpic[];
}

const STATUS_COLORS = {
  backlog: "#93C5FD", // blue-300
  implementing: "#FDE047", // yellow-300
  done: "#86EFAC", // green-300
};

const STATUS_LABELS: Record<string, string> = {
  backlog: "Backlog",
  implementing: "Implementing",
  done: "Done",
};

const TYPE_COLORS = {
  personal_team: "#3B82F6", // blue-500
  personal_management: "#22C55E", // green-500
  material: "#9CA3AF", // gray-400
};

const TYPE_LABELS: Record<string, string> = {
  personal_team: "Personal (Team)",
  personal_management: "Personal (Führung)",
  material: "Sachmittel",
};

export function EpicsCharts({
  epics,
}: EpicsChartsProps) {
  // Derive all chart stats from exactly the epics passed in (already
  // filtered by Status/Typ/Projekt), so the graphics always match what the
  // table shows.
  const stats = useMemo(() => {
    const byStatus = { backlog: 0, implementing: 0, done: 0 };
    const byType = { personal_team: 0, personal_management: 0, material: 0 };
    let totalBudget = 0;
    let implementingBudget = 0;
    let completed = 0;
    for (const epic of epics) {
      if (epic.release_status in byStatus) {
        byStatus[epic.release_status as keyof typeof byStatus] += 1;
      }
      if (epic.type in byType) {
        byType[epic.type as keyof typeof byType] += 1;
      } else {
        byType.material += 1;
      }
      totalBudget += epic.budget || 0;
      // Freigegebenes Epic-Budget: Budget der Epics, die "implementing" oder
      // "done" sind (gleiche Logik wie die API).
      if (
        epic.release_status === "implementing" ||
        epic.release_status === "done"
      ) {
        implementingBudget += epic.budget || 0;
      }
      if (epic.release_status === "done") {
        completed += 1;
      }
    }
    return {
      byStatus,
      byType,
      total: epics.length,
      totalBudget,
      implementingBudget,
      completed,
    };
  }, [epics]);

  // Calculate donut chart segments for Status
  const statusData = Object.entries(stats.byStatus).filter(([_, v]) => v > 0);
  const statusTotal = stats.total;

  // Calculate donut chart segments for Type
  const typeData = Object.entries(stats.byType).filter(([_, v]) => v > 0);
  const typeTotal = stats.total;

  // Budget comparison calculations
  const totalBudget = stats.totalBudget;
  const implementingBudget = stats.implementingBudget;
  // Der grüne "Istkosten"-Balken muss exakt der Summe der Ist-Kosten in der
  // Budgetverbrauch-Tabelle entsprechen. Die Tabelle stellt pro Zeile
  // `actual_costs_to_deadline` (den persistierten Snapshot-Wert) dar. Wir
  // summieren den Balken daher aus derselben (gefilterten) Liste, mit
  // derselben Quelle. So bleibt der Balken automatisch mit der
  // Tabellen-Gesamtsumme synchron.
  const actualCosts = epics.reduce(
    (sum, epic) => sum + (epic.actual_costs_to_deadline ?? 0),
    0,
  );
  const maxBudgetValue = Math.max(totalBudget, implementingBudget, actualCosts);

  // Completion percentage
  const completionPercentage =
    statusTotal > 0 ? Math.round((stats.completed / statusTotal) * 100) : 0;

  const formatCurrency = (value: number) => {
    const safeValue = Number.isFinite(value) ? value : 0;
    return new Intl.NumberFormat("de-CH", {
      style: "decimal",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(safeValue);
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
                  <p className="font-semibold mb-2 text-black">
                    Status und Anzahl Epics pro Status
                  </p>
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

      {/* Type Donut Chart */}
      <Card className="glass-effect">
        <CardContent className="pt-6">
          <div className="flex justify-center items-center mb-4">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger>
                  <svg width="140" height="140" viewBox="0 0 140 140">
                    <DonutChart
                      data={typeData}
                      colors={TYPE_COLORS}
                      total={typeTotal}
                    />
                  </svg>
                </TooltipTrigger>
                <TooltipContent className="bg-white border shadow-lg p-3 text-black">
                  <p className="font-semibold mb-2 text-black">
                    Typ und Anzahl Epics pro Typ
                  </p>
                  <ul className="space-y-1 text-sm text-black">
                    {Object.entries(stats.byType).map(([type, count]) => (
                      <li key={type} className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full"
                          style={{
                            backgroundColor:
                              TYPE_COLORS[type as keyof typeof TYPE_COLORS],
                          }}
                        />
                        {TYPE_LABELS[type]} ({count})
                      </li>
                    ))}
                  </ul>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
          <p className="text-center text-gray-600 font-medium">Typ</p>
        </CardContent>
      </Card>

      {/* Budget vs Verbrauch Bar Chart */}
      <Card className="glass-effect">
        <CardContent className="pt-6">
          <div className="flex justify-center items-end gap-4 h-[140px] mb-4">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger className="flex items-end h-full">
                  <div className="flex items-end gap-4 h-full">
                    {/* Budget Bar */}
                    <div className="flex flex-col items-center">
                      <div
                        className="w-12 bg-blue-500 rounded-t"
                        style={{
                          height: `${maxBudgetValue > 0 ? (totalBudget / maxBudgetValue) * 100 : 0}px`,
                          minHeight: totalBudget > 0 ? "10px" : "0",
                        }}
                      />
                    </div>
                    {/* Implementing Epics Budget Bar */}
                    <div className="flex flex-col items-center">
                      <div
                        className="w-12 bg-yellow-400 rounded-t"
                        style={{
                          height: `${maxBudgetValue > 0 ? (implementingBudget / maxBudgetValue) * 100 : 0}px`,
                          minHeight: implementingBudget > 0 ? "10px" : "0",
                        }}
                      />
                    </div>
                    {/* Actual Costs Bar */}
                    <div className="flex flex-col items-center">
                      <div
                        className="w-12 bg-green-500 rounded-t"
                        style={{
                          height: `${maxBudgetValue > 0 ? (actualCosts / maxBudgetValue) * 100 : 0}px`,
                          minHeight: actualCosts > 0 ? "10px" : "0",
                        }}
                      />
                    </div>
                  </div>
                </TooltipTrigger>
                <TooltipContent className="bg-white border shadow-lg p-3 text-black">
                  <p className="font-semibold mb-2 text-black">Kosten pro Balken</p>
                  <ul className="space-y-1 text-sm text-black">
                    <li className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded bg-blue-500" />
                      Epic-Budget: CHF {formatCurrency(totalBudget)}
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded bg-yellow-400" />
                      Freig. Epic-Budget: CHF {formatCurrency(implementingBudget)}
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded bg-green-500" />
                      Istkosten: CHF {formatCurrency(actualCosts)}
                    </li>
                  </ul>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
          <p className="text-center text-gray-600 font-medium">Budget vs. Verbrauch</p>
        </CardContent>
      </Card>

      {/* Completion Percentage */}
      <Card className="glass-effect">
        <CardContent className="pt-6">
          <div className="flex justify-center items-center h-[140px] mb-4">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger>
                  <div className="text-5xl font-bold text-gray-900">
                    {completionPercentage}%
                  </div>
                </TooltipTrigger>
                <TooltipContent className="bg-white border shadow-lg p-3 text-black">
                  <p className="font-semibold mb-2 text-black">
                    # abgeschlossener Epics / # Epics total
                  </p>
                  <ul className="space-y-1 text-sm text-black">
                    <li>Epics abgeschlossen: {stats.completed}</li>
                    <li>Epics total: {statusTotal}</li>
                  </ul>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
          <p className="text-center text-gray-600 font-medium">Epics abgeschlossen</p>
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
      {data.map(([key, value]) => {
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
