"use client";

import * as React from "react";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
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

interface SupplierComboboxProps {
  suppliers: Array<{ id: string; name: string }>;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

export function SupplierCombobox({
  suppliers,
  value,
  onChange,
  placeholder = "Lieferant wählen oder eingeben...",
  disabled,
  className,
}: SupplierComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [searchValue, setSearchValue] = React.useState("");

  // Find selected supplier by ID or name
  const selectedSupplier = React.useMemo(() => {
    return suppliers.find((s) => s.id === value || s.name === value);
  }, [suppliers, value]);

  // Filter suppliers based on search
  const filteredSuppliers = React.useMemo(() => {
    if (!searchValue) return suppliers;
    const search = searchValue.toLowerCase();
    return suppliers.filter((supplier) =>
      supplier.name.toLowerCase().includes(search)
    );
  }, [suppliers, searchValue]);

  // Check if search value is a new supplier (not in the list)
  const isNewSupplier = React.useMemo(() => {
    if (!searchValue.trim()) return false;
    return !suppliers.some(
      (s) => s.name.toLowerCase() === searchValue.toLowerCase().trim()
    );
  }, [suppliers, searchValue]);

  const handleSelect = (supplierName: string) => {
    onChange(supplierName);
    setOpen(false);
    setSearchValue("");
  };

  const handleCreateNew = () => {
    if (searchValue.trim()) {
      onChange(searchValue.trim());
      setOpen(false);
      setSearchValue("");
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn(
            "w-full justify-between h-9 font-normal",
            !value && "text-muted-foreground",
            className
          )}
        >
          <span className="truncate">
            {selectedSupplier?.name || value || placeholder}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Suchen oder eingeben..."
            value={searchValue}
            onValueChange={setSearchValue}
          />
          <CommandList>
            {filteredSuppliers.length === 0 && !isNewSupplier && (
              <CommandEmpty>Keine Lieferanten gefunden.</CommandEmpty>
            )}
            {filteredSuppliers.length > 0 && (
              <CommandGroup heading="Bestehende Lieferanten">
                {filteredSuppliers.map((supplier) => (
                  <CommandItem
                    key={supplier.id}
                    value={supplier.name}
                    onSelect={() => handleSelect(supplier.name)}
                  >
                    <Check
                      className={cn(
                        "mr-2 h-4 w-4",
                        (value === supplier.id || value === supplier.name)
                          ? "opacity-100"
                          : "opacity-0"
                      )}
                    />
                    {supplier.name}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {isNewSupplier && searchValue.trim() && (
              <CommandGroup heading="Neu erstellen">
                <CommandItem
                  onSelect={handleCreateNew}
                  className="text-green-600"
                >
                  <Plus className="mr-2 h-4 w-4" />
                  <span>
                    Neuer Lieferant: <strong>{searchValue.trim()}</strong>
                  </span>
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
