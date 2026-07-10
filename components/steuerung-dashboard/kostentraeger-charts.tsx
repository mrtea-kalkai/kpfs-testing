"use client";

import React, { useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { DashboardCostCenter } from "@/lib/steuerung-dashboard-types";

interface KostentraegerChartsProps {
  /**
   * Die Kostenträger, die aktuell in der Tabelle angezeigt werden (bereits
   * nach Status/Typ/Projekt gefiltert). Alle Grafiken werden ausschliesslich
   * aus dieser Liste berechnet, damit sie exakt das abbilden, was unten
   * angezeigt wird.
   */
  costCenters: DashboardCostCenter[];
}

const STATUS_COLORS = {
  offen: "#93C5FD", // blue-300
  freigegeben: "#FDE047", // yellow-300
  abgeschlossen: "#86EFAC", // green-300
};

const STATUS_LABELS: Record<string, string> = {
  offen: "Offen",
  freigegeben: "Freigegeben",
  abgeschlossen: "Abgeschlossen",
};

const TYPE_COLORS = {
  LBC: "#3B82F6", // blue-500
  SLA: "#22C55E", // green-500
  Sonstiges: "#9CA3AF", // gray-400
};

export function KostentraegerCharts({
  costCenters,
}: KostentraegerChartsProps) {
  // Derive all chart stats from exactly the cost centers passed in (already
  // filtered), so the graphics always match what the table shows.
  const stats = useMemo(() => {
    const byStatus = { offen: 0, freigegeben: 0, abgeschlossen: 0 };
    const byType = { LBC: 0, SLA: 0, Sonstiges: 0 };
    let totalBudget = 0;
    let releasedBudget = 0;
    let completed = 0;
    for (const cc of costCenters) {
      if (cc.approval_status in byStatus) {
        byStatus[cc.approval_status as keyof typeof byStatus] += 1;
      }
      if (cc.type in byType) {
        byType[cc.type as keyof typeof byType] += 1;
      } else {
        byType.Sonstiges += 1;
      }
      totalBudget += cc.budget || 0;
      // Freigegebenes Kostenträger-Budget: Budget der Kostenträger, die
      // freigegeben oder abgeschlossen sind (gleiche Logik wie die API).
      if (
        cc.approval_status === "freigegeben" ||
        cc.approval_status === "abgeschlossen"
      ) {
        releasedBudget += cc.budget || 0;
      }
      if (cc.approval_status === "abgeschlossen") {
        completed += 1;
      }
    }
    return {
      byStatus,
      byType,
      total: costCenters.length,
      totalBudget,
      releasedBudget,
      completed,
    };
  }, [costCenters]);

  // Calculate donut chart segments for Status
  const statusData = Object.entries(stats.byStatus).filter(([_, v]) => v > 0);
  const statusTotal = stats.total;

  // Calculate donut chart segments for Type
  const typeData = Object.entries(stats.byType).filter(([_, v]) => v > 0);
  const typeTotal = stats.total;

  // Budget comparison calculations
  const totalBudget = stats.totalBudget;
  const releasedBudget = stats.releasedBudget;
  // Der grüne "Istkosten"-Balken entspricht exakt der Summe der Ist-Kosten
  // (actual_costs_to_deadline) der aktuell angezeigten Kostenträger.
  const actualCosts = costCenters.reduce(
    (sum, cc) => sum + (cc.actual_costs_to_deadline ?? 0),
    0,
  );
  const maxBudgetValue = Math.max(totalBudget, releasedBudget, actualCosts);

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
                    Status und Anzahl Kostenträger pro Status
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
                    Typ und Anzahl Kostenträger pro Typ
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
                        {type} ({count})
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
                    {/* Released Cost Center Budget Bar */}
                    <div className="flex flex-col items-center">
                      <div
                        className="w-12 bg-yellow-400 rounded-t"
                        style={{
                          height: `${maxBudgetValue > 0 ? (releasedBudget / maxBudgetValue) * 100 : 0}px`,
                          minHeight: releasedBudget > 0 ? "10px" : "0",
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
                      Kostenträger-Budget: CHF {formatCurrency(totalBudget)}
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded bg-yellow-400" />
                      Freig. Kostenträger-Budget: CHF {formatCurrency(releasedBudget)}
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
                    # abgeschlossener Kostenträger / # Kostenträger total
                  </p>
                  <ul className="space-y-1 text-sm text-black">
                    <li>Kostenträger abgeschlossen: {stats.completed}</li>
                    <li>Kostenträger total: {statusTotal}</li>
                  </ul>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
          <p className="text-center text-gray-600 font-medium">
            Kostenträger abgeschlossen
          </p>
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
