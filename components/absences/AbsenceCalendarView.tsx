"use client";

import React, { useMemo, useState } from "react";
import {
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  addDays,
  format,
  isSameMonth,
  isSameDay,
  addMonths,
  subMonths,
  isWithinInterval,
} from "date-fns";
import { de } from "date-fns/locale";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** A single occupied range to render on the calendar. */
export interface AbsenceCalendarItem {
  start_date: string;
  end_date: string;
  /**
   * Logical kind, used both for colouring and priority resolution:
   *   "Feiertag"   – highest priority (red)
   *   "Abwesenheit"– standard-calendar absence (blue)
   *   "Persoenlich"– personal absence (amber)
   */
  kind: "Feiertag" | "Abwesenheit" | "Persoenlich";
  label?: string | null;
}

interface AbsenceCalendarViewProps {
  items: AbsenceCalendarItem[];
  /** Optional cutoff date (YYYY-MM-DD). Days after it are marked as locked. */
  cutoffDate?: string | null;
}

interface DayEntry {
  date: Date;
  inMonth: boolean;
  matched: AbsenceCalendarItem[];
}

// Lower number = higher priority.
const PRIORITY: Record<AbsenceCalendarItem["kind"], number> = {
  Feiertag: 0,
  Abwesenheit: 1,
  Persoenlich: 2,
};

const KIND_LABEL: Record<AbsenceCalendarItem["kind"], string> = {
  Feiertag: "Feiertag",
  Abwesenheit: "Abwesenheit",
  Persoenlich: "Abwesenheit",
};

function dayCellClasses(kind: AbsenceCalendarItem["kind"]): string {
  switch (kind) {
    case "Feiertag":
      return "bg-red-100 hover:bg-red-200 text-red-900 font-medium";
    case "Abwesenheit":
      return "bg-blue-100 hover:bg-blue-200 text-blue-900 font-medium";
    case "Persoenlich":
      return "bg-amber-100 hover:bg-amber-200 text-amber-900 font-medium";
  }
}

function dotClass(kind: AbsenceCalendarItem["kind"]): string {
  switch (kind) {
    case "Feiertag":
      return "bg-red-500";
    case "Abwesenheit":
      return "bg-blue-500";
    case "Persoenlich":
      return "bg-amber-500";
  }
}

export default function AbsenceCalendarView({
  items,
  cutoffDate,
}: AbsenceCalendarViewProps) {
  const [currentMonth, setCurrentMonth] = useState<Date>(() => new Date());

  const days: DayEntry[] = useMemo(() => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(currentMonth);
    const gridStart = startOfWeek(monthStart, { weekStartsOn: 1 });
    const gridEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });

    const result: DayEntry[] = [];
    let cursor = gridStart;
    while (cursor <= gridEnd) {
      const dayDate = cursor;
      const matched = items.filter((e) => {
        const s = new Date(e.start_date);
        const en = new Date(e.end_date);
        const ds = new Date(
          Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate())
        );
        const de2 = new Date(
          Date.UTC(en.getUTCFullYear(), en.getUTCMonth(), en.getUTCDate())
        );
        const dd = new Date(
          Date.UTC(dayDate.getFullYear(), dayDate.getMonth(), dayDate.getDate())
        );
        return isWithinInterval(dd, { start: ds, end: de2 });
      });
      result.push({
        date: dayDate,
        inMonth: isSameMonth(dayDate, currentMonth),
        matched,
      });
      cursor = addDays(cursor, 1);
    }
    return result;
  }, [currentMonth, items]);

  const weekdays = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
  const today = new Date();

  return (
    <TooltipProvider delayDuration={150}>
      <div className="border rounded-lg bg-white p-4">
        <div className="flex items-center justify-between mb-4">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setCurrentMonth((m) => subMonths(m, 1))}
            aria-label="Vorheriger Monat"
          >
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <div className="font-semibold text-gray-800">
            {format(currentMonth, "MMMM yyyy", { locale: de })}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setCurrentMonth((m) => addMonths(m, 1))}
            aria-label="Nächster Monat"
          >
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>

        <div className="grid grid-cols-7 gap-1 text-xs font-medium text-gray-500 mb-1">
          {weekdays.map((d) => (
            <div key={d} className="text-center py-1">
              {d}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {days.map((d) => {
            // Resolve the highest-priority kind for this day. Only that kind is
            // marked, in line with the standard-calendar priority rule.
            const top =
              d.matched.length > 0
                ? d.matched.reduce((best, cur) =>
                    PRIORITY[cur.kind] < PRIORITY[best.kind] ? cur : best
                  )
                : null;

            const isToday = isSameDay(d.date, today);

            const iso = format(d.date, "yyyy-MM-dd");
            const isLocked = !!cutoffDate && iso > cutoffDate;

            const tooltipText = d.matched
              .map(
                (e) =>
                  `${KIND_LABEL[e.kind]}${e.label ? `: ${e.label}` : ""}`
              )
              .join("\n");

            const cell = (
              <div
                className={cn(
                  "aspect-square w-full rounded-md text-sm flex flex-col items-center justify-center transition-colors relative",
                  d.inMonth ? "text-gray-900" : "text-gray-300",
                  !top && "bg-white",
                  top && dayCellClasses(top.kind),
                  isLocked && !top && "bg-slate-100",
                  isToday && "ring-2 ring-offset-1 ring-blue-500"
                )}
              >
                <span className={cn(isLocked && "text-gray-400")}>
                  {format(d.date, "d")}
                </span>
                {top && (
                  <div className="flex gap-0.5 mt-0.5">
                    <span
                      className={cn(
                        "w-1.5 h-1.5 rounded-full",
                        dotClass(top.kind)
                      )}
                    />
                  </div>
                )}
              </div>
            );

            if (d.matched.length === 0) {
              return (
                <div key={d.date.toISOString()} className="h-full">
                  {cell}
                </div>
              );
            }

            return (
              <Tooltip key={d.date.toISOString()}>
                <TooltipTrigger asChild>{cell}</TooltipTrigger>
                <TooltipContent>
                  <div className="whitespace-pre-line text-xs">
                    {tooltipText}
                  </div>
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>

        <div className="flex items-center gap-4 mt-4 text-xs text-gray-600 flex-wrap">
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-red-100 border border-red-300" />
            <span>Feiertag</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-amber-100 border border-amber-300" />
            <span>Meine Abwesenheit</span>
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}
