"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Check, ChevronsUpDown } from "lucide-react";

export interface ProjectOption {
  id: string;
  name: string;
}

interface ProjectMultiSelectProps {
  /** All selectable projects (already scoped to the current program). */
  projects: ProjectOption[];
  /** Currently selected project IDs. */
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  /** Optional trigger width class (defaults to a sensible dashboard width). */
  className?: string;
}

/**
 * Multi-select project filter modeled on the one used in /steuerung/berichte.
 * Shows a popover with checkboxes, an "Alle Projekte auswählen" toggle and a
 * footer count.
 */
export function ProjectMultiSelect({
  projects,
  selectedIds,
  onChange,
  className,
}: ProjectMultiSelectProps) {
  const [open, setOpen] = useState(false);

  const toggleProject = (id: string) => {
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((x) => x !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  const isAllSelected =
    projects.length > 0 && projects.every((p) => selectedIds.includes(p.id));

  const toggleAll = () => {
    if (isAllSelected) {
      const ids = new Set(projects.map((p) => p.id));
      onChange(selectedIds.filter((id) => !ids.has(id)));
    } else {
      const merged = new Set([...selectedIds, ...projects.map((p) => p.id)]);
      onChange(Array.from(merged));
    }
  };

  const selectedCount = selectedIds.filter((id) =>
    projects.some((p) => p.id === id)
  ).length;

  const label = (): string => {
    if (selectedCount === 0) return "Keine Auswahl";
    if (selectedCount === projects.length) return "Alle Projekte";
    if (selectedCount === 1) {
      const proj = projects.find((p) => p.id === selectedIds[0]);
      return proj?.name ?? "1 Projekt";
    }
    return `${selectedCount} Projekte`;
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={`justify-between text-left font-normal ${className ?? "w-full md:w-80"}`}
        >
          <span className="truncate">{label()}</span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[300px] p-0" align="start">
        <div className="p-2 border-b">
          <button
            type="button"
            className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-gray-100 transition-colors"
            onClick={toggleAll}
          >
            <Checkbox checked={isAllSelected} className="pointer-events-none" />
            <span className="font-medium">Alle Projekte auswählen</span>
            {isAllSelected && (
              <Check className="ml-auto h-4 w-4 text-primary" />
            )}
          </button>
        </div>
        <div className="max-h-[300px] overflow-y-auto p-1">
          {projects.map((project) => {
            const isSelected = selectedIds.includes(project.id);
            return (
              <button
                type="button"
                key={project.id}
                className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-gray-100 transition-colors"
                onClick={() => toggleProject(project.id)}
              >
                <Checkbox
                  checked={isSelected}
                  className="pointer-events-none"
                />
                <span className="truncate">{project.name}</span>
              </button>
            );
          })}
          {projects.length === 0 && (
            <div className="px-2 py-4 text-sm text-gray-500 text-center">
              Keine Projekte verfügbar
            </div>
          )}
        </div>
        {selectedCount > 0 && (
          <div className="p-2 border-t text-xs text-gray-500 text-center">
            {selectedCount} von {projects.length} ausgewählt
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
