"use client";

import * as React from "react";
import { Check, ChevronsUpDown, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

const PAGE_SIZE = 30;

interface SearchableSelectProps {
  options: string[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  className?: string;
  /** When true, the dropdown width is calculated based on the longest option */
  autoWidth?: boolean;
}

export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = "Alle",
  searchPlaceholder = "Suchen...",
  emptyText = "Keine Ergebnisse.",
  className,
  autoWidth = false,
}: SearchableSelectProps) {
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [visibleCount, setVisibleCount] = React.useState(PAGE_SIZE);
  const listRef = React.useRef<HTMLDivElement>(null);
  const [calculatedWidth, setCalculatedWidth] = React.useState<number | null>(null);

  // Calculate the width based on the longest option
  React.useEffect(() => {
    if (!autoWidth) return;

    // Create an off-screen span to measure text width
    const measureSpan = document.createElement("span");
    measureSpan.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap;font-size:14px;font-family:inherit;";
    document.body.appendChild(measureSpan);

    let maxWidth = 0;
    
    // Measure placeholder
    measureSpan.textContent = placeholder;
    maxWidth = Math.max(maxWidth, measureSpan.offsetWidth);

    // Measure all options
    for (const opt of options) {
      measureSpan.textContent = opt;
      maxWidth = Math.max(maxWidth, measureSpan.offsetWidth);
    }

    document.body.removeChild(measureSpan);

    // Add padding for the icons (clear button + chevron) and button padding
    // Approximately: 8px left padding + text + 4px gap + 16px X icon + 14px chevron + 8px right padding = ~50px extra
    const extraPadding = 60;
    setCalculatedWidth(maxWidth + extraPadding);
  }, [options, placeholder, autoWidth]);

  // Filter options by search term
  const filtered = React.useMemo(() => {
    if (!search) return options;
    const lower = search.toLowerCase();
    return options.filter((o) => o.toLowerCase().includes(lower));
  }, [options, search]);

  // Slice for infinite scroll
  const visible = React.useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount]);
  const hasMore = visibleCount < filtered.length;

  // Reset visible count when search changes or popover opens
  React.useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [search]);

  React.useEffect(() => {
    if (open) {
      setSearch("");
      setVisibleCount(PAGE_SIZE);
    }
  }, [open]);

  // Infinite scroll handler
  const handleScroll = React.useCallback(() => {
    const el = listRef.current;
    if (!el || !hasMore) return;
    const { scrollTop, scrollHeight, clientHeight } = el;
    if (scrollTop + clientHeight >= scrollHeight - 40) {
      setVisibleCount((prev) => prev + PAGE_SIZE);
    }
  }, [hasMore]);

  const handleSelect = React.useCallback(
    (opt: string) => {
      onChange(opt === value ? "" : opt);
      setOpen(false);
    },
    [value, onChange],
  );

  const handleClear = React.useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      onChange("");
    },
    [onChange],
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn("justify-between h-9 font-normal text-sm", autoWidth ? "" : "w-full", className)}
          style={autoWidth && calculatedWidth ? { width: calculatedWidth, minWidth: calculatedWidth } : undefined}
        >
          <span className={autoWidth ? "whitespace-nowrap" : "truncate"}>{value || placeholder}</span>
          <div className="flex items-center gap-0.5 ml-1 shrink-0">
            {value && (
              <span
                role="button"
                tabIndex={0}
                onClick={handleClear}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") handleClear(e as unknown as React.MouseEvent); }}
                className="rounded-sm p-0.5 hover:bg-muted"
              >
                <X className="h-3 w-3 text-muted-foreground" />
              </span>
            )}
            <ChevronsUpDown className="h-3.5 w-3.5 text-muted-foreground" />
          </div>
        </Button>
      </PopoverTrigger>
      <PopoverContent 
        className="p-0" 
        align="start"
        style={autoWidth && calculatedWidth ? { width: calculatedWidth, minWidth: calculatedWidth } : undefined}
      >
        {/* Search input */}
        <div className="flex items-center border-b px-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={searchPlaceholder}
            className="flex h-9 w-full bg-transparent py-2 text-sm outline-none placeholder:text-muted-foreground"
            autoFocus
          />
          {search && (
            <button type="button" onClick={() => setSearch("")} className="p-0.5 rounded-sm hover:bg-muted shrink-0">
              <X className="h-3.5 w-3.5 text-muted-foreground" />
            </button>
          )}
        </div>
        {/* Scrollable list */}
        <div
          ref={listRef}
          onScroll={handleScroll}
          className="max-h-[240px] overflow-y-auto overflow-x-hidden p-1"
        >
          {/* "Alle" option */}
          <button
            type="button"
            onClick={() => { onChange(""); setOpen(false); }}
            className={cn(
              "relative flex w-full cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none hover:bg-accent hover:text-accent-foreground",
              !value && "bg-accent text-accent-foreground",
            )}
          >
            <Check className={cn("mr-2 h-4 w-4 shrink-0", !value ? "opacity-100" : "opacity-0")} />
            <span className="text-muted-foreground italic">Alle</span>
          </button>

          {visible.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => handleSelect(opt)}
              className={cn(
                "relative flex w-full cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none hover:bg-accent hover:text-accent-foreground",
                value === opt && "bg-accent text-accent-foreground",
              )}
            >
              <Check className={cn("mr-2 h-4 w-4 shrink-0", value === opt ? "opacity-100" : "opacity-0")} />
              <span className={autoWidth ? "whitespace-nowrap" : "truncate"}>{opt}</span>
            </button>
          ))}

          {visible.length === 0 && (
            <div className="py-4 text-center text-sm text-muted-foreground">{emptyText}</div>
          )}

          {hasMore && (
            <div className="py-2 text-center text-xs text-muted-foreground">
              {filtered.length - visibleCount} weitere...
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
