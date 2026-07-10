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

export interface MultiSelectOption {
  value: string;
  label: string;
}

interface OptionMultiSelectProps {
  /** All selectable options. */
  options: MultiSelectOption[];
  /** Currently selected option values. */
  selectedValues: string[];
  onChange: (values: string[]) => void;
  /** Singular noun used in labels, e.g. "Status", "Phase", "Typ". */
  noun: string;
  /** Plural label shown when everything is selected, e.g. "Alle Status". */
  allLabel: string;
  /** Label for the "select all" toggle, e.g. "Alle Status auswählen". */
  selectAllLabel: string;
  /** Optional trigger width class. */
  className?: string;
}

/**
 * Generic multi-select filter modeled on ProjectMultiSelect, but driven by
 * {value,label} option pairs instead of {id,name} projects. Used for the
 * Status-, Phasen- und Typ-Filter on the Steuerung-Dashboard.
 */
export function OptionMultiSelect({
  options,
  selectedValues,
  onChange,
  noun,
  allLabel,
  selectAllLabel,
  className,
}: OptionMultiSelectProps) {
  const [open, setOpen] = useState(false);

  const toggleOption = (value: string) => {
    if (selectedValues.includes(value)) {
      onChange(selectedValues.filter((x) => x !== value));
    } else {
      onChange([...selectedValues, value]);
    }
  };

  const isAllSelected =
    options.length > 0 && options.every((o) => selectedValues.includes(o.value));

  const toggleAll = () => {
    if (isAllSelected) {
      const values = new Set(options.map((o) => o.value));
      onChange(selectedValues.filter((v) => !values.has(v)));
    } else {
      const merged = new Set([...selectedValues, ...options.map((o) => o.value)]);
      onChange(Array.from(merged));
    }
  };

  const selectedCount = selectedValues.filter((v) =>
    options.some((o) => o.value === v)
  ).length;

  const label = (): string => {
    if (selectedCount === 0) return "Keine Auswahl";
    if (selectedCount === options.length) return allLabel;
    if (selectedCount === 1) {
      const opt = options.find((o) => o.value === selectedValues[0]);
      return opt?.label ?? `1 ${noun}`;
    }
    return `${selectedCount} ${noun}`;
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={`justify-between text-left font-normal ${className ?? "h-9 w-44"}`}
        >
          <span className="truncate">{label()}</span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[260px] p-0" align="start">
        <div className="p-2 border-b">
          <button
            type="button"
            className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-gray-100 transition-colors"
            onClick={toggleAll}
          >
            <Checkbox checked={isAllSelected} className="pointer-events-none" />
            <span className="font-medium">{selectAllLabel}</span>
            {isAllSelected && <Check className="ml-auto h-4 w-4 text-primary" />}
          </button>
        </div>
        <div className="max-h-[300px] overflow-y-auto p-1">
          {options.map((option) => {
            const isSelected = selectedValues.includes(option.value);
            return (
              <button
                type="button"
                key={option.value}
                className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-gray-100 transition-colors"
                onClick={() => toggleOption(option.value)}
              >
                <Checkbox
                  checked={isSelected}
                  className="pointer-events-none"
                />
                <span className="truncate">{option.label}</span>
              </button>
            );
          })}
          {options.length === 0 && (
            <div className="px-2 py-4 text-sm text-gray-500 text-center">
              Keine Optionen verfügbar
            </div>
          )}
        </div>
        {selectedCount > 0 && (
          <div className="p-2 border-t text-xs text-gray-500 text-center">
            {selectedCount} von {options.length} ausgewählt
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
