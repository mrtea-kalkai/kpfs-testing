"use client";

import * as React from "react"
import { Check, ChevronsUpDown, User } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { MitarbeiterDTO } from "@/lib/types"

interface MitarbeiterComboboxProps {
  mitarbeiter: MitarbeiterDTO[];
  value: string | null;
  onChange: (value: string | null) => void;
  disabled?: boolean;
  className?: string;
  buttonClassName?: string;
}

export function MitarbeiterCombobox({
  mitarbeiter,
  value,
  onChange,
  disabled,
  className,
  buttonClassName
}: MitarbeiterComboboxProps) {
  const [open, setOpen] = React.useState(false)
  const [searchQuery, setSearchQuery] = React.useState("")

  const selectedMitarbeiter = value ? mitarbeiter.find((m) => m.id === value) : null

  // Filter mitarbeiter based on search query (only active ones)
  const filteredMitarbeiter = React.useMemo(() => {
    if (!searchQuery) {
      // Show only first 50 when no search query
      return mitarbeiter.filter(m => m.is_active !== false).slice(0, 50);
    }

    const query = searchQuery.toLowerCase();
    return mitarbeiter
      .filter(m => m.is_active !== false)
      .filter(m => {
        const searchText = `${m.personal_number} ${m.last_name} ${m.first_name} ${m.email || ''}`.toLowerCase();
        return searchText.includes(query);
      })
      .slice(0, 100); // Limit to 100 results even with search
  }, [mitarbeiter, searchQuery]);

  const displayText = selectedMitarbeiter 
    ? `${selectedMitarbeiter.personal_number} - ${selectedMitarbeiter.last_name} ${selectedMitarbeiter.first_name}`
    : "# (Generische Rolle)";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn("w-full justify-between font-normal text-sm bg-transparent", buttonClassName || "h-7", className)}
        >
          <span className="truncate flex items-center gap-1">
            {!selectedMitarbeiter && <User className="h-3 w-3" />}
            {displayText}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[400px] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput 
            placeholder="Suche: Personalnr., Name, Vorname..." 
            value={searchQuery}
            onValueChange={setSearchQuery}
          />
          <CommandList>
            <CommandEmpty>
              {searchQuery ? "Kein Mitarbeiter gefunden." : "Bitte Suchbegriff eingeben..."}
            </CommandEmpty>
            <CommandGroup>
              {/* Generic Role Option */}
              <CommandItem
                value="none"
                onSelect={() => {
                  onChange(null)
                  setOpen(false)
                  setSearchQuery("")
                }}
              >
                <Check
                  className={cn(
                    "mr-2 h-4 w-4",
                    !value ? "opacity-100" : "opacity-0"
                  )}
                />
                <User className="mr-2 h-4 w-4 text-gray-400" />
                <span className="font-medium"># (Generische Rolle)</span>
              </CommandItem>
              
              {/* Mitarbeiter Options */}
              {filteredMitarbeiter.map((m) => (
                <CommandItem
                  key={m.id}
                  value={m.id!}
                  keywords={[m.personal_number || '', m.last_name || '', m.first_name || '']}
                  onSelect={(currentValue) => {
                    onChange(currentValue === value ? null : currentValue)
                    setOpen(false)
                    setSearchQuery("")
                  }}
                >
                  <Check
                    className={cn(
                      "mr-2 h-4 w-4",
                      value === m.id ? "opacity-100" : "opacity-0"
                    )}
                  />
                  <div className="flex flex-col">
                    <span className="text-sm">
                      {m.personal_number} - {m.last_name} {m.first_name}
                    </span>
                    {m.email && (
                      <span className="text-xs text-gray-500">{m.email}</span>
                    )}
                  </div>
                </CommandItem>
              ))}
              
              {/* Show hint if results are limited */}
              {!searchQuery && mitarbeiter.filter(m => m.is_active !== false).length > 50 && (
                <div className="px-2 py-2 text-xs text-gray-500 italic border-t">
                  Zeige erste 50 von {mitarbeiter.filter(m => m.is_active !== false).length} Mitarbeitern. Bitte Suche nutzen.
                </div>
              )}
              
              {searchQuery && filteredMitarbeiter.length === 100 && (
                <div className="px-2 py-2 text-xs text-gray-500 italic border-t">
                  Zeige erste 100 Ergebnisse. Bitte Suche verfeinern.
                </div>
              )}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
