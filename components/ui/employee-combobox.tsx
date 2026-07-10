"use client";

import * as React from "react"
import { Check, ChevronsUpDown, Loader2 } from "lucide-react"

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
import { MitarbeiterDTO, MitarbeiterDTOArraySchema } from "@/lib/types"
import { fetchAPI } from "@/lib/api"

interface EmployeeComboboxProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
}

const PAGE_SIZE = 10;

export function EmployeeCombobox({
  value,
  onChange,
  placeholder,
  searchPlaceholder,
  emptyText,
  disabled,
  className
}: EmployeeComboboxProps) {
  const [open, setOpen] = React.useState(false)
  const [search, setSearch] = React.useState("")
  const [allEmployees, setAllEmployees] = React.useState<MitarbeiterDTO[]>([])
  const [displayedEmployees, setDisplayedEmployees] = React.useState<MitarbeiterDTO[]>([])
  const [filteredEmployees, setFilteredEmployees] = React.useState<MitarbeiterDTO[]>([])
  const [isLoading, setIsLoading] = React.useState(false)
  const [isLoadingMore, setIsLoadingMore] = React.useState(false)
  const [currentPage, setCurrentPage] = React.useState(0)
  const listRef = React.useRef<HTMLDivElement>(null)

  // Load all employees once (for search functionality)
  React.useEffect(() => {
    const loadEmployees = async () => {
      setIsLoading(true)
      try {
        const employees = await fetchAPI("/api/mitarbeiter?is_active=true", MitarbeiterDTOArraySchema)
        setAllEmployees(employees)
        
        // Show first page initially
        setDisplayedEmployees(employees.slice(0, PAGE_SIZE))
        setFilteredEmployees(employees)
        setCurrentPage(0)
      } catch (error) {
        console.error("Error loading employees:", error)
      } finally {
        setIsLoading(false)
      }
    }

    loadEmployees()
  }, [])

  // Filter employees based on search
  React.useEffect(() => {
    if (!search) {
      setFilteredEmployees(allEmployees)
      setDisplayedEmployees(allEmployees.slice(0, PAGE_SIZE))
      setCurrentPage(0)
    } else {
      const searchLower = search.toLowerCase()
      const filtered = allEmployees.filter(emp => 
        `${emp.first_name} ${emp.last_name}`.toLowerCase().includes(searchLower) ||
        emp.personal_number.toLowerCase().includes(searchLower)
      )
      setFilteredEmployees(filtered)
      setDisplayedEmployees(filtered.slice(0, PAGE_SIZE))
      setCurrentPage(0)
    }
  }, [search, allEmployees])

  // Handle scroll to load more
  const handleScroll = React.useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const target = e.target as HTMLDivElement
    const scrollTop = target.scrollTop
    const scrollHeight = target.scrollHeight
    const clientHeight = target.clientHeight

    // Load more when user is near bottom (within 50px)
    if (scrollHeight - scrollTop - clientHeight < 50) {
      const nextPage = currentPage + 1
      const startIndex = nextPage * PAGE_SIZE
      const endIndex = startIndex + PAGE_SIZE

      if (startIndex < filteredEmployees.length && !isLoadingMore) {
        setIsLoadingMore(true)
        
        // Simulate a small delay for smooth UX
        setTimeout(() => {
          const moreEmployees = filteredEmployees.slice(startIndex, endIndex)
          setDisplayedEmployees(prev => [...prev, ...moreEmployees])
          setCurrentPage(nextPage)
          setIsLoadingMore(false)
        }, 100)
      }
    }
  }, [currentPage, filteredEmployees, isLoadingMore])

  const selectedEmployee = allEmployees.find(
    (emp) => `${emp.first_name} ${emp.last_name}` === value
  )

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
          {selectedEmployee
            ? `${selectedEmployee.first_name} ${selectedEmployee.last_name}`
            : value || placeholder || "Mitarbeiter wählen..."}
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] p-0">
        <Command shouldFilter={false}>
          <CommandInput 
            placeholder={searchPlaceholder || "Suche Mitarbeiter..."} 
            value={search}
            onValueChange={setSearch}
          />
          <CommandList onScroll={handleScroll} ref={listRef}>
            {isLoading ? (
              <div className="flex items-center justify-center py-6">
                <Loader2 className="h-4 w-4 animate-spin text-gray-400" />
              </div>
            ) : displayedEmployees.length === 0 ? (
              <CommandEmpty>{emptyText || "Kein Mitarbeiter gefunden."}</CommandEmpty>
            ) : (
              <CommandGroup>
                {displayedEmployees.map((emp) => {
                  const fullName = `${emp.first_name} ${emp.last_name}`
                  return (
                    <CommandItem
                      key={emp.id}
                      value={fullName}
                      onSelect={() => {
                        onChange(fullName === value ? "" : fullName)
                        setOpen(false)
                      }}
                    >
                      <Check
                        className={cn(
                          "mr-2 h-4 w-4",
                          value === fullName ? "opacity-100" : "opacity-0"
                        )}
                      />
                      <div className="flex flex-col">
                        <span>{fullName}</span>
                        <span className="text-xs text-gray-500">{emp.personal_number}</span>
                      </div>
                    </CommandItem>
                  )
                })}
                {isLoadingMore && (
                  <div className="flex items-center justify-center py-2">
                    <Loader2 className="h-4 w-4 animate-spin text-gray-400" />
                  </div>
                )}
                {displayedEmployees.length < filteredEmployees.length && !isLoadingMore && (
                  <div className="text-center py-2 text-xs text-gray-500">
                    Scrollen für mehr... ({displayedEmployees.length} von {filteredEmployees.length})
                  </div>
                )}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
