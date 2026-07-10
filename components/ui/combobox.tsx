"use client";

import * as React from "react";
import { Check, ChevronsUpDown } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

interface ComboboxOption {
  value: string;
  label: string;
}

interface ComboboxProps {
  options: ComboboxOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
  /** Width of the dropdown popover (e.g., "300px", "400px"). If not set, auto-fits content with min trigger width. */
  popoverWidth?: string;
}

export function Combobox({
  options,
  value,
  onChange,
  placeholder,
  searchPlaceholder,
  emptyText,
  disabled,
  className,
  popoverWidth,
}: ComboboxProps) {
  const [open, setOpen] = React.useState(false);

  const selectedOption = options.find((option) => option.value === value);

  // Create a lookup map from the combined search key back to the original value
  const optionKeyToValue = React.useMemo(() => {
    const map = new Map<string, string>();
    options.forEach((option) => {
      // The search key combines value and label for comprehensive searching
      const searchKey = `${option.value} ${option.label}`.toLowerCase();
      map.set(searchKey, option.value);
    });
    return map;
  }, [options]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn("w-full justify-between h-9 font-normal", className)}
        >
          <span className="truncate">
            {selectedOption
              ? selectedOption.label
              : placeholder || "Select option..."}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="p-0 w-auto min-w-[--radix-popover-trigger-width]"
        style={popoverWidth ? { width: popoverWidth } : undefined}
        align="start"
      >
        <Command>
          <CommandInput placeholder={searchPlaceholder || "Search..."} />
          <CommandList>
            <CommandEmpty>{emptyText || "No option found."}</CommandEmpty>
            <CommandGroup>
              {options.map((option) => {
                // Use a combined key of value and label for searching
                // This enables searching by both the code (e.g., "1234567") and the name
                const searchKey = `${option.value} ${option.label}`.toLowerCase();
                
                return (
                  <CommandItem
                    key={option.value}
                    value={searchKey}
                    onSelect={(selectedSearchKey) => {
                      // Look up the original value from the search key
                      const originalValue = optionKeyToValue.get(selectedSearchKey) ?? "";
                      onChange(originalValue === value ? "" : originalValue);
                      setOpen(false);
                    }}
                    className="whitespace-nowrap pr-8"
                  >
                    <Check
                      className={cn(
                        "mr-2 h-4 w-4 shrink-0",
                        value === option.value ? "opacity-100" : "opacity-0"
                      )}
                    />
                    <span className="whitespace-nowrap">{option.label}</span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
