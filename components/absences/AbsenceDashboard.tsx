"use client";

import React, { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { ABSENCE_STATUSES } from "@/components/absences/absence-constants";

interface AbsenceLike {
  status: string;
}

interface AbsenceDashboardProps {
  absences: AbsenceLike[];
  isLoading?: boolean;
}

// Colours aligned with the status badge colours used across the absence UI.
const STATUS_COLORS: Record<string, string> = {
  Eingereicht: "#93C5FD", // blue-300
  Genehmigt: "#86EFAC", // green-300
  Abgelehnt: "#D1D5DB", // gray-300
};

interface DonutChartProps {
  data: [string, number][];
  total: number;
}

function DonutChart({ data, total }: DonutChartProps) {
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
            stroke={STATUS_COLORS[key] || "#9CA3AF"}
            strokeWidth="20"
            strokeDasharray={strokeDasharray}
            transform={`rotate(${rotation - 90} 70 70)`}
          />
        );
      })}
    </g>
  );
}

export default function AbsenceDashboard({
  absences,
  isLoading = false,
}: AbsenceDashboardProps) {
  const { byStatus, total, statusData } = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const status of ABSENCE_STATUSES) counts[status] = 0;
    for (const a of absences) {
      counts[a.status] = (counts[a.status] ?? 0) + 1;
    }
    const data = Object.entries(counts).filter(([, v]) => v > 0) as [
      string,
      number,
    ][];
    return {
      byStatus: counts,
      total: absences.length,
      statusData: data,
    };
  }, [absences]);

  if (isLoading) {
    return (
      <Card className="glass-effect h-full">
        <CardHeader>
          <CardTitle>Abwesenheiten-Übersicht</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Skeleton className="h-[140px] w-[140px] rounded-full mx-auto" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="glass-effect h-full">
      <CardHeader>
        <CardTitle>Abwesenheiten-Übersicht</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col items-center">
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <svg
                  width="160"
                  height="160"
                  viewBox="0 0 140 140"
                  className="cursor-pointer"
                >
                  <DonutChart data={statusData} total={total} />
                  <text
                    x="70"
                    y="70"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    className="text-2xl font-bold"
                    fill="currentColor"
                  >
                    {total}
                  </text>
                </svg>
              </TooltipTrigger>
              <TooltipContent className="bg-white border shadow-lg p-3 text-black">
                <p className="font-semibold mb-2 text-black">
                  Anzahl Abwesenheiten pro Status
                </p>
                <ul className="space-y-1 text-sm text-black">
                  {ABSENCE_STATUSES.map((status) => (
                    <li key={status} className="flex items-center gap-2">
                      <span
                        className="w-3 h-3 rounded-full"
                        style={{ backgroundColor: STATUS_COLORS[status] }}
                      />
                      {status} ({byStatus[status] ?? 0})
                    </li>
                  ))}
                </ul>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>

          <p className="text-center text-gray-600 font-medium mt-2">
            Gesamt: {total} Abwesenheiten
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
