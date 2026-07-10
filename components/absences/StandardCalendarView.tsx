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
import type { StandardCalendarEntryDTO } from "@/lib/types";
import { cn } from "@/lib/utils";

interface StandardCalendarViewProps {
  entries: StandardCalendarEntryDTO[];
  onDayClick?: (date: Date) => void;
}

interface DayEntry {
  date: Date;
  inMonth: boolean;
  matched: StandardCalendarEntryDTO[];
}

export default function StandardCalendarView({
  entries,
  onDayClick,
}: StandardCalendarViewProps) {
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
      const matched = entries.filter((e) => {
        const s = new Date(e.start_date);
        const en = new Date(e.end_date);
        // Normalize to date-only comparison
        const ds = new Date(
          Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate())
        );
        const de2 = new Date(
          Date.UTC(en.getUTCFullYear(), en.getUTCMonth(), en.getUTCDate())
        );
        const dd = new Date(
          Date.UTC(
            dayDate.getFullYear(),
            dayDate.getMonth(),
            dayDate.getDate()
          )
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
  }, [currentMonth, entries]);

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
            // Priority: Feiertag has higher priority than Abwesenheit. When both
            // exist on a day, only the higher-priority type (Feiertag) is marked.
            const hasFeiertag = d.matched.some(
              (e) => e.entry_type === "Feiertag"
            );
            const hasAbwesenheitRaw = d.matched.some(
              (e) => e.entry_type === "Abwesenheit"
            );
            const showFeiertag = hasFeiertag;
            const showAbwesenheit = hasAbwesenheitRaw && !hasFeiertag;
            const isToday = isSameDay(d.date, today);

            const tooltipText = d.matched
              .map(
                (e) =>
                  `${e.entry_type}${e.description ? `: ${e.description}` : ""}`
              )
              .join("\n");

            const cell = (
              <button
                type="button"
                onClick={() => onDayClick?.(d.date)}
                className={cn(
                  "aspect-square w-full rounded-md text-sm flex flex-col items-center justify-center transition-colors",
                  d.inMonth ? "text-gray-900" : "text-gray-300",
                  !showFeiertag &&
                    !showAbwesenheit &&
                    "hover:bg-slate-100 bg-white",
                  showFeiertag &&
                    "bg-red-100 hover:bg-red-200 text-red-900 font-medium",
                  showAbwesenheit &&
                    "bg-blue-100 hover:bg-blue-200 text-blue-900 font-medium",
                  isToday && "ring-2 ring-offset-1 ring-blue-500"
                )}
              >
                <span>{format(d.date, "d")}</span>
                {(showFeiertag || showAbwesenheit) && (
                  <div className="flex gap-0.5 mt-0.5">
                    {showFeiertag && (
                      <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                    )}
                    {showAbwesenheit && (
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                    )}
                  </div>
                )}
              </button>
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

        <div className="flex items-center gap-4 mt-4 text-xs text-gray-600">
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-red-100 border border-red-300" />
            <span>Feiertag</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-blue-100 border border-blue-300" />
            <span>Abwesenheit</span>
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}
