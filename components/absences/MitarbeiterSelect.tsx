"use client";

/**
 * Mitarbeiter-Auswahl für die Abwesenheitsverwaltung.
 *
 * Zeigt alle aktiven Mitarbeiter mit Suchfeld (Name + Personalnummer +
 * E-Mail) und Infinite Scroll an – analog zur `MitarbeiterEmailCombobox`
 * in der Benutzerverwaltung.
 *
 * Liefert nach aussen die Mitarbeiter-Id sowie den vollen Namen, damit die
 * Abwesenheiten korrekt auf den ausgewählten Mitarbeiter referenziert
 * werden können.
 */

import * as React from "react";
import { Check, ChevronsUpDown, Loader2 } from "lucide-react";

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
import { MitarbeiterDTOArraySchema, type MitarbeiterDTO } from "@/lib/types";
import { fetchAPI } from "@/lib/api";

export interface MitarbeiterOption {
  id: string;
  fullName: string;
}

interface MitarbeiterSelectProps {
  /** Currently selected Mitarbeiter-Id. */
  value: string | null;
  /**
   * Optional label for the currently selected Mitarbeiter. Used to render the
   * selected name immediately (e.g. when restored from the session) before the
   * full employee list has been fetched – this avoids a visible flash where the
   * placeholder is shown first and then replaced by the actual name.
   */
  valueLabel?: string | null;
  /** Called when the user picks an entry (or clears it). */
  onChange: (selection: MitarbeiterOption | null) => void;
  disabled?: boolean;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  className?: string;
}

const PAGE_SIZE = 10;

export function MitarbeiterSelect({
  value,
  valueLabel,
  onChange,
  disabled,
  placeholder = "Mitarbeiter wählen...",
  searchPlaceholder = "Suche Mitarbeiter...",
  emptyText = "Kein Mitarbeiter gefunden.",
  className,
}: MitarbeiterSelectProps) {
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [allEmployees, setAllEmployees] = React.useState<MitarbeiterDTO[]>([]);
  const [displayedEmployees, setDisplayedEmployees] = React.useState<
    MitarbeiterDTO[]
  >([]);
  const [filteredEmployees, setFilteredEmployees] = React.useState<
    MitarbeiterDTO[]
  >([]);
  const [isLoading, setIsLoading] = React.useState(false);
  const [isLoadingMore, setIsLoadingMore] = React.useState(false);
  const [currentPage, setCurrentPage] = React.useState(0);
  const listRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const loadEmployees = async () => {
      setIsLoading(true);
      try {
        const employees = await fetchAPI(
          "/api/mitarbeiter?is_active=true",
          MitarbeiterDTOArraySchema,
        );
        setAllEmployees(employees);
        setDisplayedEmployees(employees.slice(0, PAGE_SIZE));
        setFilteredEmployees(employees);
        setCurrentPage(0);
      } catch (error) {
        console.error("Error loading employees:", error);
      } finally {
        setIsLoading(false);
      }
    };

    loadEmployees();
  }, []);

  React.useEffect(() => {
    if (!search) {
      setFilteredEmployees(allEmployees);
      setDisplayedEmployees(allEmployees.slice(0, PAGE_SIZE));
      setCurrentPage(0);
    } else {
      const searchLower = search.toLowerCase();
      const filtered = allEmployees.filter(
        (emp) =>
          `${emp.first_name} ${emp.last_name}`
            .toLowerCase()
            .includes(searchLower) ||
          emp.personal_number.toLowerCase().includes(searchLower) ||
          (emp.email?.toLowerCase().includes(searchLower) ?? false),
      );
      setFilteredEmployees(filtered);
      setDisplayedEmployees(filtered.slice(0, PAGE_SIZE));
      setCurrentPage(0);
    }
  }, [search, allEmployees]);

  const handleWheel = React.useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      const el = listRef.current;
      if (!el) return;
      if (el.scrollHeight <= el.clientHeight) return;
      e.preventDefault();
      e.stopPropagation();
      el.scrollTop += e.deltaY;
    },
    [],
  );

  const handleScroll = React.useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      const target = e.target as HTMLDivElement;
      const scrollTop = target.scrollTop;
      const scrollHeight = target.scrollHeight;
      const clientHeight = target.clientHeight;

      if (scrollHeight - scrollTop - clientHeight < 50) {
        const nextPage = currentPage + 1;
        const startIndex = nextPage * PAGE_SIZE;
        const endIndex = startIndex + PAGE_SIZE;

        if (startIndex < filteredEmployees.length && !isLoadingMore) {
          setIsLoadingMore(true);

          setTimeout(() => {
            const moreEmployees = filteredEmployees.slice(startIndex, endIndex);
            setDisplayedEmployees((prev) => [...prev, ...moreEmployees]);
            setCurrentPage(nextPage);
            setIsLoadingMore(false);
          }, 100);
        }
      }
    },
    [currentPage, filteredEmployees, isLoadingMore],
  );

  const selectedEmployee = allEmployees.find(
    (emp) => !!value && emp.id === value,
  );

  // Label shown on the trigger button. Prefer the (already loaded) employee
  // record, but fall back to the externally provided `valueLabel` so the name
  // is shown immediately when the selection was restored from the session –
  // before the employee list has finished loading. Only show the placeholder
  // when there is genuinely no selection.
  const triggerLabel = selectedEmployee
    ? `${selectedEmployee.first_name} ${selectedEmployee.last_name}`
    : value && valueLabel
      ? valueLabel
      : placeholder;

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
          <span className="truncate text-left">{triggerLabel}</span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] p-0">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder={searchPlaceholder}
            value={search}
            onValueChange={setSearch}
          />
          <CommandList
            onScroll={handleScroll}
            onWheel={handleWheel}
            ref={listRef}
          >
            {isLoading ? (
              <div className="flex items-center justify-center py-6">
                <Loader2 className="h-4 w-4 animate-spin text-gray-400" />
              </div>
            ) : displayedEmployees.length === 0 ? (
              <CommandEmpty>{emptyText}</CommandEmpty>
            ) : (
              <CommandGroup>
                {displayedEmployees.map((emp) => {
                  const fullName =
                    `${emp.first_name ?? ""} ${emp.last_name ?? ""}`.trim();
                  const email = emp.email?.trim() ?? "";
                  const isSelected = !!emp.id && emp.id === value;
                  return (
                    <CommandItem
                      key={emp.id ?? emp.personal_number}
                      value={`${fullName} ${emp.personal_number} ${email}`}
                      onSelect={() => {
                        if (isSelected) {
                          onChange(null);
                        } else if (emp.id) {
                          onChange({ id: emp.id, fullName });
                        }
                        setOpen(false);
                      }}
                    >
                      <Check
                        className={cn(
                          "mr-2 h-4 w-4",
                          isSelected ? "opacity-100" : "opacity-0",
                        )}
                      />
                      <div className="flex flex-col">
                        <span>{fullName || emp.personal_number}</span>
                        <span className="text-xs text-gray-500">
                          {emp.personal_number}
                          {email ? ` · ${email}` : " · keine E-Mail"}
                        </span>
                      </div>
                    </CommandItem>
                  );
                })}
                {isLoadingMore && (
                  <div className="flex items-center justify-center py-2">
                    <Loader2 className="h-4 w-4 animate-spin text-gray-400" />
                  </div>
                )}
                {displayedEmployees.length < filteredEmployees.length &&
                  !isLoadingMore && (
                    <div className="text-center py-2 text-xs text-gray-500">
                      Scrollen für mehr... ({displayedEmployees.length} von{" "}
                      {filteredEmployees.length})
                    </div>
                  )}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
