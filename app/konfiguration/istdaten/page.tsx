"use client";

import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Switch } from "@/components/ui/switch";
import {
  BarChart3, Clock, Upload, FileSpreadsheet, X, Users, Save,
  Loader2, Database, Search, Building2, FolderKanban, BookOpen,
  ChevronLeft, ChevronRight, AlertTriangle, XCircle, CalendarRange,
  ArrowUpDown, ArrowUp, ArrowDown,
} from "lucide-react";
import { format } from "date-fns";
import { de } from "date-fns/locale";
import { fetchAPI } from "@/lib/api";
import { ActualHourDTOArraySchema } from "@/lib/types";
import * as XLSX from "xlsx";
import { toast } from "sonner";

// ============================================================================
// Interfaces
// ============================================================================

type SortDirection = 'asc' | 'desc' | null;

interface SortConfig {
  column: string | null;
  direction: SortDirection;
}

interface ActualHour {
  id?: string;
  program_id?: string | null;
  project_id?: string | null;
  booking_date: string;
  employee_name?: string | null;
  personnel_number?: string | null;
  psp_element?: string | null;
  epic_name?: string | null;
  service_type?: string | null;
  service_type_code?: string | null;
  role_name?: string | null;
  fte_type?: string | null;
  sender_cost_center?: string | null;
  accounting_text?: string | null;
  short_text?: string | null;
  long_text?: string | null;
  hours?: number | null;
  calculated_costs?: number | null;
  has_errors?: boolean;
  status?: string | null;
  import_date?: string | null;
}

interface IstPersonalaufwandRow {
  personalnummer: string;
  name: string;
  datum: string;
  datumRaw: Date | null;
  senderkostenstelle: string;
  leistungsartKurztext: string;
  leistungsartCode: string;
  empfaenger: string;
  kontierungstext: string;
  kurztext: string;
  langtext: string;
  stunden: number;
  status: string;
  outOfRange: boolean;
}

interface FilterState {
  search: string;
  mitarbeiter: string;
  kostenstelle: string;
  leistungsart: string;
  pspElement: string;
  datumVon: string;
  datumBis: string;
}

interface DashboardData {
  gesamtstunden: number;
  mitarbeiterAnzahl: number;
  buchungen: number;
  projekte: number;
  kostenstellen: number;
}

interface ImportValidationError {
  row: number;
  rows?: number[]; // Multiple rows with same error
  field: string;
  message: string;
  value?: string;
  severity?: "critical" | "warning";
}

interface ImportErrorState {
  mainMessage: string;
  errors: ImportValidationError[];
  stats?: {
    totalRows: number;
    criticalErrors: number;
    warnings: number;
    validRows: number;
  };
}

// ============================================================================
// Helpers
// ============================================================================

const ITEMS_PER_BATCH = 50; // For infinity scroll

/**
 * Scrollable table with a sticky header.
 *
 * Uses a single scroll container with overflow auto + max-height.
 * Inside that container the <thead> has position:sticky; top:0, which works because
 * sticky is relative to the nearest scrolling ancestor.
 *
 * The infinity-scroll sentinel is placed INSIDE the scroll container (via the
 * `footer` prop) so IntersectionObserver with root=viewport works correctly.
 */
function StickyScrollTable({
  headerContent,
  children,
  footer,
  className = "",
}: {
  headerContent: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-md bg-white ${className}`}>
      <div
        className="overflow-auto border border-gray-200 rounded-md"
        style={{ maxHeight: "calc(100vh - 120px)" }}
      >
        <table className="w-full caption-bottom text-sm">
          <thead className="[&_tr]:border-b sticky top-0 z-10 bg-white shadow-[0_2px_6px_-1px_rgba(0,0,0,0.12)]">
            {headerContent}
          </thead>
          <tbody className="[&_tr:last-child]:border-0">{children}</tbody>
        </table>
        {footer}
      </div>
    </div>
  );
}

function excelSerialToDate(serial: number): Date | null {
  if (!serial || serial < 1) return null;
  const excelEpoch = new Date(1899, 11, 30);
  const msPerDay = 24 * 60 * 60 * 1000;
  return new Date(excelEpoch.getTime() + serial * msPerDay);
}

function cleanStatus(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  const str = String(raw);
  const match = str.match(/\\Q(.+?)@/);
  if (match) return match[1];
  return str.replace(/@/g, "").replace(/\\[A-Z0-9]+/g, "").trim() || str;
}

/**
 * Wandelt einen 0-basierten Datenzeilen-Index in die in der Excel-Datei
 * sichtbare Zeilennummer um. In der Datei steht in Zeile 1 die Titelzeile,
 * die ersten Daten beginnen also bei Zeile 2. Ein Daten-Index `i` entspricht
 * daher der Dateizeile `i + 2`.
 */
function excelDisplayRow(index: number): number {
  return index + 2;
}

function getIsoFromRow(row: IstPersonalaufwandRow): string {
  if (row.datumRaw) {
    // TZ-frei: lokales Datum als yyyy-MM-dd ausgeben (kein toISOString, das nach UTC shiftet)
    const d = row.datumRaw;
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }
  if (row.datum) {
    const parts = row.datum.split(".");
    if (parts.length === 3) return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return "";
}

// Sorting helper for ActualHour
function sortActualHours(data: ActualHour[], sortConfig: SortConfig): ActualHour[] {
  if (!sortConfig.column || !sortConfig.direction) return data;
  
  return [...data].sort((a, b) => {
    let aVal: any, bVal: any;
    
    switch (sortConfig.column) {
      case 'personnel_number': 
        aVal = a.personnel_number || ''; 
        bVal = b.personnel_number || ''; 
        break;
      case 'employee_name': 
        aVal = a.employee_name || ''; 
        bVal = b.employee_name || ''; 
        break;
      case 'booking_date': 
        aVal = a.booking_date || ''; 
        bVal = b.booking_date || ''; 
        break;
      case 'sender_cost_center': 
        aVal = a.sender_cost_center || ''; 
        bVal = b.sender_cost_center || ''; 
        break;
      case 'service_type': 
        aVal = a.service_type || ''; 
        bVal = b.service_type || ''; 
        break;
      case 'service_type_code': 
        aVal = a.service_type_code || ''; 
        bVal = b.service_type_code || ''; 
        break;
      case 'psp_element': 
        aVal = a.psp_element || ''; 
        bVal = b.psp_element || ''; 
        break;
      case 'accounting_text': 
        aVal = a.accounting_text || ''; 
        bVal = b.accounting_text || ''; 
        break;
      case 'short_text': 
        aVal = a.short_text || ''; 
        bVal = b.short_text || ''; 
        break;
      case 'long_text': 
        aVal = a.long_text || ''; 
        bVal = b.long_text || ''; 
        break;
      case 'hours': 
        aVal = a.hours || 0; 
        bVal = b.hours || 0; 
        break;
      case 'status': 
        aVal = a.status || ''; 
        bVal = b.status || ''; 
        break;
      default: 
        return 0;
    }
    
    if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
    if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
    return 0;
  });
}

// Sorting helper for IstPersonalaufwandRow
function sortExcelRows(data: IstPersonalaufwandRow[], sortConfig: SortConfig): IstPersonalaufwandRow[] {
  if (!sortConfig.column || !sortConfig.direction) return data;
  
  return [...data].sort((a, b) => {
    let aVal: any, bVal: any;
    
    switch (sortConfig.column) {
      case 'personalnummer': 
        aVal = a.personalnummer || ''; 
        bVal = b.personalnummer || ''; 
        break;
      case 'name': 
        aVal = a.name || ''; 
        bVal = b.name || ''; 
        break;
      case 'datum': 
        aVal = getIsoFromRow(a); 
        bVal = getIsoFromRow(b); 
        break;
      case 'senderkostenstelle': 
        aVal = a.senderkostenstelle || ''; 
        bVal = b.senderkostenstelle || ''; 
        break;
      case 'leistungsartKurztext': 
        aVal = a.leistungsartKurztext || ''; 
        bVal = b.leistungsartKurztext || ''; 
        break;
      case 'leistungsartCode': 
        aVal = a.leistungsartCode || ''; 
        bVal = b.leistungsartCode || ''; 
        break;
      case 'empfaenger': 
        aVal = a.empfaenger || ''; 
        bVal = b.empfaenger || ''; 
        break;
      case 'kontierungstext': 
        aVal = a.kontierungstext || ''; 
        bVal = b.kontierungstext || ''; 
        break;
      case 'kurztext': 
        aVal = a.kurztext || ''; 
        bVal = b.kurztext || ''; 
        break;
      case 'langtext': 
        aVal = a.langtext || ''; 
        bVal = b.langtext || ''; 
        break;
      case 'stunden': 
        aVal = a.stunden || 0; 
        bVal = b.stunden || 0; 
        break;
      case 'status': 
        aVal = a.status || ''; 
        bVal = b.status || ''; 
        break;
      default: 
        return 0;
    }
    
    if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
    if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
    return 0;
  });
}

const emptyFilter: FilterState = {
  search: "",
  mitarbeiter: "",
  kostenstelle: "",
  leistungsart: "",
  pspElement: "",
  datumVon: "",
  datumBis: "",
};

// ============================================================================
// Sub-Components
// ============================================================================

function DashboardCards({ data }: { data: DashboardData }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
      <Card className="glass-effect">
        <CardContent className="p-4">
          <div className="flex items-center gap-3">
            <Clock className="w-7 h-7 text-blue-600 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs text-gray-500">Gesamtstunden</p>
              <p className="text-xl font-bold truncate">
                {data.gesamtstunden.toLocaleString("de-CH", { maximumFractionDigits: 1 })}h
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
      <Card className="glass-effect">
        <CardContent className="p-4">
          <div className="flex items-center gap-3">
            <Users className="w-7 h-7 text-green-600 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs text-gray-500">Mitarbeiter</p>
              <p className="text-xl font-bold">{data.mitarbeiterAnzahl}</p>
            </div>
          </div>
        </CardContent>
      </Card>
      <Card className="glass-effect">
        <CardContent className="p-4">
          <div className="flex items-center gap-3">
            <BookOpen className="w-7 h-7 text-purple-600 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs text-gray-500">Buchungen</p>
              <p className="text-xl font-bold">{data.buchungen.toLocaleString("de-CH")}</p>
            </div>
          </div>
        </CardContent>
      </Card>
      <Card className="glass-effect">
        <CardContent className="p-4">
          <div className="flex items-center gap-3">
            <FolderKanban className="w-7 h-7 text-orange-600 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs text-gray-500">Projekte (PSP)</p>
              <p className="text-xl font-bold">{data.projekte}</p>
            </div>
          </div>
        </CardContent>
      </Card>
      <Card className="glass-effect">
        <CardContent className="p-4">
          <div className="flex items-center gap-3">
            <Building2 className="w-7 h-7 text-red-600 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs text-gray-500">Kostenstellen</p>
              <p className="text-xl font-bold">{data.kostenstellen}</p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function FilterBar({
  filter,
  onChange,
  onReset,
  mitarbeiterOptions,
  kostenstellenOptions,
  leistungsartOptions,
  pspOptions,
}: {
  filter: FilterState;
  onChange: (f: FilterState) => void;
  onReset: () => void;
  mitarbeiterOptions: string[];
  kostenstellenOptions: string[];
  leistungsartOptions: string[];
  pspOptions: string[];
}) {
  const hasActive = Object.values(filter).some((v) => v !== "");

  return (
    <Card className="glass-effect mb-6">
      <CardContent className="p-4">
        <div className="flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-[220px]">
            <label className="text-xs font-medium text-gray-500 mb-1 block">Suche</label>
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-gray-400" />
              <Input
                placeholder="Name, Pers.Nr, Kurztext..."
                value={filter.search}
                onChange={(e) => onChange({ ...filter, search: e.target.value })}
                className="pl-9 h-9"
              />
            </div>
          </div>
          <div className="min-w-[180px]">
            <label className="text-xs font-medium text-gray-500 mb-1 block">Mitarbeiter</label>
            <SearchableSelect
              options={mitarbeiterOptions}
              value={filter.mitarbeiter}
              onChange={(v) => onChange({ ...filter, mitarbeiter: v })}
              placeholder="Alle"
              searchPlaceholder="Mitarbeiter suchen..."
              emptyText="Kein Mitarbeiter gefunden."
            />
          </div>
          <div className="min-w-[150px]">
            <label className="text-xs font-medium text-gray-500 mb-1 block">Kostenstelle</label>
            <SearchableSelect
              options={kostenstellenOptions}
              value={filter.kostenstelle}
              onChange={(v) => onChange({ ...filter, kostenstelle: v })}
              placeholder="Alle"
              searchPlaceholder="Kostenstelle suchen..."
              emptyText="Keine Kostenstelle gefunden."
            />
          </div>
          <div className="min-w-[170px]">
            <label className="text-xs font-medium text-gray-500 mb-1 block">Leistungsart</label>
            <SearchableSelect
              options={leistungsartOptions}
              value={filter.leistungsart}
              onChange={(v) => onChange({ ...filter, leistungsart: v })}
              placeholder="Alle"
              searchPlaceholder="Leistungsart suchen..."
              emptyText="Keine Leistungsart gefunden."
            />
          </div>
          <div className="min-w-[170px]">
            <label className="text-xs font-medium text-gray-500 mb-1 block">PSP / Empfänger</label>
            <SearchableSelect
              options={pspOptions}
              value={filter.pspElement}
              onChange={(v) => onChange({ ...filter, pspElement: v })}
              placeholder="Alle"
              searchPlaceholder="PSP / Empfänger suchen..."
              emptyText="Kein Empfänger gefunden."
            />
          </div>
          <div className="min-w-[140px]">
            <label className="text-xs font-medium text-gray-500 mb-1 block">Datum von</label>
            <Input type="date" value={filter.datumVon} onChange={(e) => onChange({ ...filter, datumVon: e.target.value })} className="h-9" />
          </div>
          <div className="min-w-[140px]">
            <label className="text-xs font-medium text-gray-500 mb-1 block">Datum bis</label>
            <Input type="date" value={filter.datumBis} onChange={(e) => onChange({ ...filter, datumBis: e.target.value })} className="h-9" />
          </div>
          {hasActive && (
            <Button variant="ghost" size="sm" onClick={onReset} className="h-9 text-red-600 hover:text-red-700 hover:bg-red-50">
              <X className="w-4 h-4 mr-1" /> Zurücksetzen
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function SortableTableHead({ 
  column, 
  children, 
  sortConfig, 
  onSort, 
  className = "" 
}: { 
  column: string; 
  children: React.ReactNode; 
  sortConfig: SortConfig;
  onSort: (column: string) => void;
  className?: string;
}) {
  const isActive = sortConfig.column === column;
  const isAsc = isActive && sortConfig.direction === 'asc';
  const isDesc = isActive && sortConfig.direction === 'desc';
  
  return (
    <TableHead 
      className={`bg-slate-100 whitespace-nowrap cursor-pointer hover:bg-slate-200 transition-colors select-none ${className}`}
      onClick={() => onSort(column)}
    >
      <div className="flex items-center gap-1">
        {children}
        <span className="ml-auto">
          {!isActive && <ArrowUpDown className="w-3 h-3 text-gray-400" />}
          {isAsc && <ArrowUp className="w-3 h-3 text-blue-600" />}
          {isDesc && <ArrowDown className="w-3 h-3 text-blue-600" />}
        </span>
      </div>
    </TableHead>
  );
}

function ImportErrorPanel({ errorState, onDismiss }: { errorState: ImportErrorState; onDismiss: () => void }) {
  const [expanded, setExpanded] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [severityFilter, setSeverityFilter] = useState<"all" | "critical" | "warning">("all");
  const [fieldFilter, setFieldFilter] = useState<string>("all");
  
  const criticalErrors = errorState.errors.filter(e => e.severity === "critical");
  const warnings = errorState.errors.filter(e => e.severity === "warning");
  const hasCritical = criticalErrors.length > 0;
  
  // Count total affected rows
  const totalAffectedRows = errorState.errors.reduce((sum, err) => {
    return sum + (err.rows?.length ?? 1);
  }, 0);
  
  // Group errors by field for summary
  const errorsByField = useMemo(() => {
    const fieldCounts: Record<string, { critical: number; warning: number; rows: number }> = {};
    for (const err of errorState.errors) {
      if (!fieldCounts[err.field]) {
        fieldCounts[err.field] = { critical: 0, warning: 0, rows: 0 };
      }
      if (err.severity === "critical") {
        fieldCounts[err.field].critical++;
      } else {
        fieldCounts[err.field].warning++;
      }
      fieldCounts[err.field].rows += err.rows?.length ?? 1;
    }
    return fieldCounts;
  }, [errorState.errors]);

  // Unique field names for the dropdown
  const fieldNames = useMemo(() => {
    const names = new Set<string>();
    for (const err of errorState.errors) {
      names.add(err.field);
    }
    return Array.from(names).sort();
  }, [errorState.errors]);

  // Filtered errors
  const filteredErrors = useMemo(() => {
    let result = errorState.errors;

    if (severityFilter !== "all") {
      result = result.filter(e => e.severity === severityFilter);
    }

    if (fieldFilter !== "all") {
      result = result.filter(e => e.field === fieldFilter);
    }

    if (searchTerm.trim()) {
      const lower = searchTerm.toLowerCase();
      result = result.filter(e =>
        e.message.toLowerCase().includes(lower) ||
        e.field.toLowerCase().includes(lower) ||
        (e.value && e.value.toLowerCase().includes(lower)) ||
        String(e.row).includes(lower) ||
        (e.rows && e.rows.some(r => String(r).includes(lower)))
      );
    }

    return result;
  }, [errorState.errors, severityFilter, fieldFilter, searchTerm]);

  const hasActiveFilters = severityFilter !== "all" || fieldFilter !== "all" || searchTerm.trim() !== "";

  // Color scheme based on whether there are critical errors
  const borderColor = hasCritical ? "border-red-300" : "border-yellow-300";
  const bgColor = hasCritical ? "bg-red-50" : "bg-yellow-50";
  const iconColor = hasCritical ? "text-red-600" : "text-yellow-600";
  const titleColor = hasCritical ? "text-red-800" : "text-yellow-800";
  const textColor = hasCritical ? "text-red-600" : "text-yellow-600";

  // Helper to format row numbers
  const formatRows = (err: ImportValidationError): string => {
    if (!err.rows || err.rows.length === 0) {
      return err.row > 0 ? `#${err.row}` : "–";
    }
    if (err.rows.length === 1) {
      return `#${err.rows[0]}`;
    }
    if (err.rows.length <= 5) {
      return err.rows.map(r => `#${r}`).join(", ");
    }
    // More than 5 rows - show first 3 and count
    const first3 = err.rows.slice(0, 3).map(r => `#${r}`).join(", ");
    return `${first3} (+${err.rows.length - 3} weitere)`;
  };

  return (
    <Card className={`${borderColor} ${bgColor} mb-6`}>
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <XCircle className={`w-6 h-6 ${iconColor} shrink-0`} />
            <div>
              <CardTitle className={`${titleColor} text-base`}>{errorState.mainMessage}</CardTitle>
              <div className="flex items-center gap-3 mt-1 text-sm flex-wrap">
                {criticalErrors.length > 0 && (
                  <span className="flex items-center gap-1 text-red-700 font-medium">
                    <span className="w-3 h-3 rounded-full bg-red-500 inline-block" />
                    {criticalErrors.length} kritische Fehler
                  </span>
                )}
                {warnings.length > 0 && (
                  <span className="flex items-center gap-1 text-yellow-700 font-medium">
                    <span className="w-3 h-3 rounded-full bg-yellow-500 inline-block" />
                    {warnings.length} Warnungen
                  </span>
                )}
                {errorState.stats && (
                  <span className="text-gray-600">
                    ({errorState.stats.validRows} von {errorState.stats.totalRows} Zeilen gültig)
                  </span>
                )}
                {totalAffectedRows > errorState.errors.length && (
                  <span className="text-gray-500 text-xs">
                    ({totalAffectedRows} Zeilen betroffen)
                  </span>
                )}
              </div>
              
              {/* Field-specific error counts */}
              <div className="flex flex-wrap gap-2 mt-2">
                {Object.entries(errorsByField).map(([field, counts]) => {
                  const isCriticalField = counts.critical > 0;
                  return (
                    <Badge 
                      key={field} 
                      variant="outline" 
                      className={`text-xs cursor-pointer transition-colors ${
                        fieldFilter === field 
                          ? 'ring-2 ring-offset-1 ring-blue-400 bg-blue-50 text-blue-800 border-blue-300'
                          : isCriticalField 
                            ? 'border-red-300 bg-red-100 text-red-700 hover:bg-red-200' 
                            : 'border-yellow-300 bg-yellow-100 text-yellow-700 hover:bg-yellow-200'
                      }`}
                      onClick={() => setFieldFilter(fieldFilter === field ? "all" : field)}
                    >
                      {field}: {counts.critical + counts.warning}
                      {counts.rows > 1 && <span className="ml-1 opacity-70">({counts.rows} Zeilen)</span>}
                    </Badge>
                  );
                })}
              </div>
              
              {hasCritical && (
                <p className="text-sm text-red-600 mt-2">
                  Kritische Fehler müssen behoben werden, bevor der Import möglich ist.
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={() => setExpanded(!expanded)} className={`${textColor} hover:${titleColor} hover:bg-opacity-10 text-xs`}>
              {expanded ? "Einklappen" : "Details anzeigen"}
            </Button>
            <Button variant="ghost" size="icon" onClick={onDismiss} className={`h-7 w-7 ${textColor} hover:${titleColor} hover:bg-opacity-10`}>
              <X className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </CardHeader>
      {expanded && (
        <CardContent className="pt-2 pb-4">
          {/* Search and filter bar */}
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <div className="relative flex-1 min-w-[200px] max-w-md">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <Input
                type="text"
                placeholder="Suche in Fehlern (Zeile, Feld, Text…)"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 h-8 text-sm bg-white"
              />
            </div>
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value as "all" | "critical" | "warning")}
              className="h-8 rounded-md border border-gray-300 bg-white px-3 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-400"
            >
              <option value="all">Alle Schweregrade</option>
              <option value="critical">Nur kritische Fehler ({criticalErrors.length})</option>
              <option value="warning">Nur Warnungen ({warnings.length})</option>
            </select>
            <select
              value={fieldFilter}
              onChange={(e) => setFieldFilter(e.target.value)}
              className="h-8 rounded-md border border-gray-300 bg-white px-3 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-400"
            >
              <option value="all">Alle Felder</option>
              {fieldNames.map(name => (
                <option key={name} value={name}>{name} ({(errorsByField[name]?.critical ?? 0) + (errorsByField[name]?.warning ?? 0)})</option>
              ))}
            </select>
            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => { setSearchTerm(""); setSeverityFilter("all"); setFieldFilter("all"); }}
                className="h-8 text-xs text-gray-600 hover:text-gray-900"
              >
                <X className="w-3 h-3 mr-1" />
                Filter zurücksetzen
              </Button>
            )}
            {hasActiveFilters && (
              <span className="text-xs text-gray-500">
                {filteredErrors.length} von {errorState.errors.length} Fehlern
              </span>
            )}
          </div>

          {filteredErrors.length === 0 ? (
            <div className="text-center py-6 text-gray-500 bg-white border border-gray-200 rounded-md">
              <Search className="w-8 h-8 text-gray-300 mx-auto mb-2" />
              <p className="text-sm font-medium">Keine Fehler gefunden</p>
              <p className="text-xs mt-1">Passen Sie die Suchkriterien oder Filter an.</p>
            </div>
          ) : (
            <div className="overflow-auto border border-gray-200 rounded-md bg-white" style={{ maxHeight: 400 }}>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="bg-gray-100 text-gray-800 w-[140px] sticky top-0 z-10">Zeile(n)</TableHead>
                    <TableHead className="bg-gray-100 text-gray-800 w-[100px] sticky top-0 z-10">Schwere</TableHead>
                    <TableHead className="bg-gray-100 text-gray-800 w-[180px] sticky top-0 z-10">Feld</TableHead>
                    <TableHead className="bg-gray-100 text-gray-800 sticky top-0 z-10">Fehlerbeschreibung</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredErrors.map((err, idx) => {
                    const isCritical = err.severity === "critical";
                    const rowBg = isCritical 
                      ? (idx % 2 === 0 ? "bg-red-50/50" : "bg-red-50/30")
                      : (idx % 2 === 0 ? "bg-yellow-50/50" : "bg-yellow-50/30");
                    const rowCount = err.rows?.length ?? 1;
                    
                    return (
                      <TableRow key={idx} className={rowBg}>
                        <TableCell className="font-mono text-sm font-medium text-gray-700">
                          <div className="flex items-center gap-1">
                            <span>{formatRows(err)}</span>
                            {rowCount > 1 && (
                              <Badge variant="outline" className="ml-1 text-xs px-1.5 py-0 h-5 bg-gray-100">
                                {rowCount}×
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          {isCritical ? (
                            <Badge className="bg-red-100 text-red-800 border-red-300">
                              <XCircle className="w-3 h-3 mr-1" />
                              Kritisch
                            </Badge>
                          ) : (
                            <Badge className="bg-yellow-100 text-yellow-800 border-yellow-300">
                              <AlertTriangle className="w-3 h-3 mr-1" />
                              Warnung
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge 
                            variant="outline" 
                            className={isCritical 
                              ? "border-red-300 text-red-700 bg-red-50" 
                              : "border-yellow-300 text-yellow-700 bg-yellow-50"
                            }
                          >
                            {err.field}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm text-gray-800">{err.message}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}

// ============================================================================
// Main Component
// ============================================================================

export default function IstDaten() {
  const [activeTab, setActiveTab] = useState("ansicht");
  const [actualHours, setActualHours] = useState<ActualHour[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [lastImportDate, setLastImportDate] = useState<string | null>(null);

  // Sorting states
  const [dbSortConfig, setDbSortConfig] = useState<SortConfig>({ column: null, direction: null });
  const [excelSortConfig, setExcelSortConfig] = useState<SortConfig>({ column: null, direction: null });

  // Infinity scroll states
  const [dbDisplayCount, setDbDisplayCount] = useState(ITEMS_PER_BATCH);
  const [excelDisplayCount, setExcelDisplayCount] = useState(ITEMS_PER_BATCH);
  
  // Refs for infinity scroll
  const dbObserverRef = useRef<IntersectionObserver | null>(null);
  const excelObserverRef = useRef<IntersectionObserver | null>(null);
  const dbSentinelRef = useRef<HTMLDivElement>(null);
  const excelSentinelRef = useRef<HTMLDivElement>(null);

  // Import time window – defaults: Jan 1 of current year → today
  const currentYear = new Date().getFullYear();
  const defaultDateFrom = `${currentYear}-01-01`;
  const defaultDateTo = new Date().toISOString().split("T")[0];
  const [importDateFrom, setImportDateFrom] = useState(defaultDateFrom);
  const [importDateTo, setImportDateTo] = useState(defaultDateTo);
  const [allowPreviousYear, setAllowPreviousYear] = useState(false);

  // Min date for the date inputs
  const minDateAllowed = allowPreviousYear ? "" : `${currentYear}-01-01`;

  // When switch is turned off, clamp dates back to current year if needed
  const handleAllowPreviousYearChange = useCallback((checked: boolean) => {
    setAllowPreviousYear(checked);
    if (!checked) {
      const minDate = `${currentYear}-01-01`;
      if (importDateFrom && importDateFrom < minDate) {
        setImportDateFrom(minDate);
      }
      if (importDateTo && importDateTo < minDate) {
        setImportDateTo(minDate);
      }
    }
  }, [currentYear, importDateFrom, importDateTo]);

  // Excel state
  const [excelRows, setExcelRows] = useState<IstPersonalaufwandRow[]>([]);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Import error state
  const [importError, setImportError] = useState<ImportErrorState | null>(null);
  const [isValidating, setIsValidating] = useState(false);

  // Session storage keys
  const SESSION_KEYS = {
    excelRows: 'istdaten_excel_rows',
    fileName: 'istdaten_file_name',
    importDateFrom: 'istdaten_import_date_from',
    importDateTo: 'istdaten_import_date_to',
    allowPreviousYear: 'istdaten_allow_previous_year',
    activeTab: 'istdaten_active_tab',
    excelFilter: 'istdaten_excel_filter',
    excelSort: 'istdaten_excel_sort',
  };

  // Track if data was restored from session
  const [restoredFromSession, setRestoredFromSession] = useState(false);

  // Filter states
  const [dbFilter, setDbFilter] = useState<FilterState>({ ...emptyFilter });
  const [excelFilter, setExcelFilter] = useState<FilterState>({ ...emptyFilter });

  // Reset display counts when filters change
  useEffect(() => { setDbDisplayCount(ITEMS_PER_BATCH); }, [dbFilter]);
  useEffect(() => { setExcelDisplayCount(ITEMS_PER_BATCH); }, [excelFilter]);

  // Sorting handlers
  const handleDbSort = useCallback((column: string) => {
    setDbSortConfig(prev => {
      if (prev.column === column) {
        if (prev.direction === 'asc') return { column, direction: 'desc' };
        if (prev.direction === 'desc') return { column: null, direction: null };
      }
      return { column, direction: 'asc' };
    });
  }, []);

  const handleExcelSort = useCallback((column: string) => {
    setExcelSortConfig(prev => {
      if (prev.column === column) {
        if (prev.direction === 'asc') return { column, direction: 'desc' };
        if (prev.direction === 'desc') return { column: null, direction: null };
      }
      return { column, direction: 'asc' };
    });
  }, []);

  // Is the time window valid?
  const timeWindowValid = importDateFrom !== "" && importDateTo !== "" && importDateFrom <= importDateTo;

  // ============================================================================
  // Server-side validation against database
  // ============================================================================

  const validateAgainstDatabase = useCallback(async (
    rows: IstPersonalaufwandRow[], 
    from: string, 
    to: string
  ): Promise<{ errors: ImportValidationError[]; stats?: ImportErrorState['stats'] }> => {
    try {
      setIsValidating(true);
      
      // Prepare data for server validation
      const validationData = rows.map((row, index) => ({
        rowIndex: index,
        personalnummer: row.personalnummer,
        name: row.name,
        datum: getIsoFromRow(row),
        senderkostenstelle: row.senderkostenstelle,
        leistungsartKurztext: row.leistungsartKurztext,
        leistungsartCode: row.leistungsartCode,
        empfaenger: row.empfaenger,
      }));

      const response = await fetch("/api/actual-hours/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: validationData, dateFrom: from, dateTo: to }),
      });

      if (!response.ok) {
        throw new Error("Validierungs-API nicht erreichbar");
      }

      const result = await response.json();
      return { errors: result.errors || [], stats: result.stats };
    } catch (error) {
      console.error("Server validation error:", error);
      return { 
        errors: [{
          row: 0,
          field: "System",
          message: error instanceof Error ? error.message : "Fehler bei der Server-Validierung",
          severity: "critical" as const,
        }],
        stats: undefined,
      };
    } finally {
      setIsValidating(false);
    }
  }, []);

  // ============================================================================
  // Session Storage: Save and Restore
  // ============================================================================

  // Restore data from sessionStorage on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const restoreSession = async () => {
      try {
        // Restore active tab
        const savedTab = sessionStorage.getItem(SESSION_KEYS.activeTab);
        if (savedTab) setActiveTab(savedTab);

        // Restore date settings first
        const savedDateFrom = sessionStorage.getItem(SESSION_KEYS.importDateFrom);
        const savedDateTo = sessionStorage.getItem(SESSION_KEYS.importDateTo);
        const savedAllowPreviousYear = sessionStorage.getItem(SESSION_KEYS.allowPreviousYear);
        
        if (savedDateFrom) setImportDateFrom(savedDateFrom);
        if (savedDateTo) setImportDateTo(savedDateTo);
        if (savedAllowPreviousYear) setAllowPreviousYear(savedAllowPreviousYear === 'true');

        // Restore excel data
        const savedExcelRows = sessionStorage.getItem(SESSION_KEYS.excelRows);
        const savedFileName = sessionStorage.getItem(SESSION_KEYS.fileName);
        
        if (savedExcelRows && savedFileName && savedDateFrom && savedDateTo) {
          const parsedRows = JSON.parse(savedExcelRows) as IstPersonalaufwandRow[];
          // Restore Date objects
          const rowsWithDates = parsedRows.map(row => ({
            ...row,
            datumRaw: row.datumRaw ? new Date(row.datumRaw) : null,
          }));
          
          // Set data first (so UI shows loading state)
          setExcelRows(rowsWithDates);
          setUploadedFileName(savedFileName);
          setRestoredFromSession(true);
          
          toast.info(`Sitzung wiederhergestellt: ${savedFileName} – Validierung läuft...`);
          
          // Perform full validation including database checks
          const { updatedRows, allErrors, stats } = await performFullValidation(rowsWithDates, savedDateFrom, savedDateTo);
          
          setExcelRows(updatedRows);
          
          // Show results
          const criticalCount = allErrors.filter(e => e.severity === "critical").length;
          const warningCount = allErrors.filter(e => e.severity === "warning").length;
          
          if (criticalCount > 0 || warningCount > 0) {
            const mainMessage = criticalCount > 0 
              ? `Validierungsfehler: ${criticalCount} kritische Fehler${warningCount > 0 ? `, ${warningCount} Warnungen` : ""}`
              : `Validierung: ${warningCount} Warnungen`;
            
            setImportError({
              mainMessage,
              errors: allErrors,
              stats,
            });
            
            if (criticalCount > 0) {
              toast.error(`${criticalCount} kritische Fehler – Import nicht möglich`);
            } else {
              toast.warning(`${warningCount} Warnungen – Import möglich, aber prüfen empfohlen`);
            }
            window.scrollTo({ top: 0, behavior: 'smooth' });
          } else {
            toast.success(`Validierung erfolgreich: Alle ${rowsWithDates.length} Zeilen gültig`);
            setImportError(null);
          }
        }

        // Restore excel filter
        const savedExcelFilter = sessionStorage.getItem(SESSION_KEYS.excelFilter);
        if (savedExcelFilter) {
          setExcelFilter(JSON.parse(savedExcelFilter));
        }

        // Restore excel sort
        const savedExcelSort = sessionStorage.getItem(SESSION_KEYS.excelSort);
        if (savedExcelSort) {
          setExcelSortConfig(JSON.parse(savedExcelSort));
        }
      } catch (error) {
        console.error('Error restoring session data:', error);
        toast.error('Fehler beim Wiederherstellen der vorherigen Sitzung');
      }
    };

    restoreSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Run only once on mount

  // Save excel data to sessionStorage whenever it changes
  useEffect(() => {
    if (typeof window === 'undefined') return;

    try {
      if (excelRows.length > 0 && uploadedFileName) {
        sessionStorage.setItem(SESSION_KEYS.excelRows, JSON.stringify(excelRows));
        sessionStorage.setItem(SESSION_KEYS.fileName, uploadedFileName);
      } else {
        sessionStorage.removeItem(SESSION_KEYS.excelRows);
        sessionStorage.removeItem(SESSION_KEYS.fileName);
      }
    } catch (error) {
      console.error('Error saving excel data to session:', error);
    }
  }, [excelRows, uploadedFileName, SESSION_KEYS.excelRows, SESSION_KEYS.fileName]);

  // Save active tab to sessionStorage
  useEffect(() => {
    if (typeof window === 'undefined') return;
    sessionStorage.setItem(SESSION_KEYS.activeTab, activeTab);
  }, [activeTab, SESSION_KEYS.activeTab]);

  // Save date settings to sessionStorage
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (importDateFrom) sessionStorage.setItem(SESSION_KEYS.importDateFrom, importDateFrom);
    if (importDateTo) sessionStorage.setItem(SESSION_KEYS.importDateTo, importDateTo);
  }, [importDateFrom, importDateTo, SESSION_KEYS.importDateFrom, SESSION_KEYS.importDateTo]);

  // Save allowPreviousYear to sessionStorage
  useEffect(() => {
    if (typeof window === 'undefined') return;
    sessionStorage.setItem(SESSION_KEYS.allowPreviousYear, String(allowPreviousYear));
  }, [allowPreviousYear, SESSION_KEYS.allowPreviousYear]);

  // Save excel filter to sessionStorage
  useEffect(() => {
    if (typeof window === 'undefined') return;
    sessionStorage.setItem(SESSION_KEYS.excelFilter, JSON.stringify(excelFilter));
  }, [excelFilter, SESSION_KEYS.excelFilter]);

  // Save excel sort config to sessionStorage
  useEffect(() => {
    if (typeof window === 'undefined') return;
    sessionStorage.setItem(SESSION_KEYS.excelSort, JSON.stringify(excelSortConfig));
  }, [excelSortConfig, SESSION_KEYS.excelSort]);

  // ============================================================================
  // Validate excel rows against time window (client-side) + server validation
  // ============================================================================

  const validateExcelRows = useCallback((rows: IstPersonalaufwandRow[], from: string, to: string): { updatedRows: IstPersonalaufwandRow[]; errors: ImportValidationError[] } => {
    const errors: ImportValidationError[] = [];

    const updatedRows = rows.map((row, i) => {
      const iso = getIsoFromRow(row);
      let isOutOfRange = false;

      if (!row.personalnummer || row.personalnummer.trim() === "") {
        errors.push({ row: excelDisplayRow(i), field: "Personalnummer", message: "Personalnummer ist leer oder fehlt.", severity: "critical" });
        isOutOfRange = true;
      }

      if (!iso) {
        errors.push({ row: excelDisplayRow(i), field: "Datum", message: "Datum ist leer oder ungültig.", severity: "critical" });
        isOutOfRange = true;
      } else if (iso < from || iso > to) {
        errors.push({
          row: excelDisplayRow(i),
          field: "Zeitraum",
          message: `Datum ${row.datum} liegt ausserhalb des Import-Zeitfensters (${format(new Date(from + "T00:00:00"), "dd.MM.yyyy", { locale: de })} – ${format(new Date(to + "T00:00:00"), "dd.MM.yyyy", { locale: de })}).`,
          value: row.datum,
          severity: "critical",
        });
        isOutOfRange = true;
      }

      if (row.stunden < 0) {
        errors.push({ row: excelDisplayRow(i), field: "Anzahl (Stunden)", message: `Negativer Stundenwert: ${row.stunden}.`, severity: "critical" });
        isOutOfRange = true;
      }

      return { ...row, outOfRange: isOutOfRange };
    });

    // Check duplicates within file
    // Ein Duplikat liegt nur vor, wenn WIRKLICH alle Felder identisch sind –
    // inklusive der "Anzahl Masseinheit" (Stunden). Zwei sonst gleiche Zeilen
    // mit unterschiedlicher Menge sind also KEIN Duplikat.
    const seen = new Map<string, number>();
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const key = [
        row.personalnummer ?? "", getIsoFromRow(row), row.senderkostenstelle ?? "",
        row.leistungsartKurztext ?? "", row.leistungsartCode ?? "", row.empfaenger ?? "",
        row.kontierungstext ?? "", row.kurztext ?? "", row.langtext ?? "",
        row.status ?? "", String(row.stunden ?? ""),
      ].join("||");
      const prev = seen.get(key);
      if (prev !== undefined) {
        errors.push({ row: excelDisplayRow(i), field: "Duplikat", message: `Duplikat innerhalb der Datei: identisch mit Zeile ${prev}.`, severity: "warning" });
        updatedRows[i] = { ...updatedRows[i], outOfRange: true };
      } else {
        seen.set(key, excelDisplayRow(i));
      }
    }

    return { updatedRows, errors };
  }, []);

  // Full validation including server-side database checks
  const performFullValidation = useCallback(async (
    rows: IstPersonalaufwandRow[], 
    from: string, 
    to: string
  ): Promise<{ updatedRows: IstPersonalaufwandRow[]; allErrors: ImportValidationError[]; stats?: ImportErrorState['stats'] }> => {
    // First: client-side validation
    const { updatedRows, errors: clientErrors } = validateExcelRows(rows, from, to);
    
    // Second: server-side validation against database
    const { errors: serverErrors, stats } = await validateAgainstDatabase(rows, from, to);
    
    // Combine all errors
    const combinedErrors = [...clientErrors, ...serverErrors];
    
    // Group errors by field+message+severity to consolidate duplicates
    // Key: field|message|severity
    const groupedErrors = new Map<string, ImportValidationError>();
    
    for (const err of combinedErrors) {
      // Create a key based on field, message content (without row-specific parts), and severity
      const key = `${err.field}|${err.severity}|${err.message}`;
      
      const existing = groupedErrors.get(key);
      if (existing) {
        // Add this row to the existing error's rows array
        if (!existing.rows) {
          existing.rows = [existing.row];
        }
        if (!existing.rows.includes(err.row)) {
          existing.rows.push(err.row);
        }
      } else {
        // New unique error
        groupedErrors.set(key, { ...err, rows: [err.row] });
      }
    }
    
    // Convert to array and sort
    const allErrors = Array.from(groupedErrors.values());
    
    // Sort errors: critical first, then by first row number
    allErrors.sort((a, b) => {
      if (a.severity === "critical" && b.severity !== "critical") return -1;
      if (a.severity !== "critical" && b.severity === "critical") return 1;
      const aFirstRow = a.rows?.[0] ?? a.row;
      const bFirstRow = b.rows?.[0] ?? b.row;
      return aFirstRow - bFirstRow;
    });
    
    // Update row outOfRange flags based on all errors
    const rowsWithCriticalErrors = new Set<number>();
    for (const err of allErrors) {
      if (err.severity === "critical") {
        if (err.rows) {
          err.rows.forEach(r => rowsWithCriticalErrors.add(r));
        } else {
          rowsWithCriticalErrors.add(err.row);
        }
      }
    }
    
    const finalRows = updatedRows.map((row, i) => ({
      ...row,
      outOfRange: rowsWithCriticalErrors.has(i + 1),
    }));
    
    return { updatedRows: finalRows, allErrors, stats };
  }, [validateExcelRows, validateAgainstDatabase]);

  // Re-validate whenever time window changes AND we have data
  useEffect(() => {
    if (excelRows.length === 0 || !timeWindowValid) return;
    
    const revalidate = async () => {
      const { updatedRows, allErrors, stats } = await performFullValidation(excelRows, importDateFrom, importDateTo);
      
      // Only update if outOfRange flags changed to avoid infinite loop
      const changed = updatedRows.some((r, i) => r.outOfRange !== excelRows[i].outOfRange);
      if (changed) {
        setExcelRows(updatedRows);
      }
      
      const criticalCount = allErrors.filter(e => e.severity === "critical").length;
      const warningCount = allErrors.filter(e => e.severity === "warning").length;
      
      if (criticalCount > 0 || warningCount > 0) {
        setImportError({
          mainMessage: criticalCount > 0 
            ? `Validierungsfehler: ${criticalCount} kritische Fehler${warningCount > 0 ? `, ${warningCount} Warnungen` : ""}`
            : `Validierung: ${warningCount} Warnungen`,
          errors: allErrors,
          stats,
        });
      } else {
        setImportError(null);
      }
    };
    
    // Debounce to avoid too many API calls
    const timeoutId = setTimeout(revalidate, 300);
    return () => clearTimeout(timeoutId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [importDateFrom, importDateTo, timeWindowValid]);

  const hasValidationErrors = importError !== null && importError.errors.some(e => e.severity === "critical");

  // ============================================================================
  // Data Loading
  // ============================================================================

  const loadActualHours = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await fetchAPI("/api/actual-hours", ActualHourDTOArraySchema);
      setActualHours(data);
      if (data.length > 0) {
        const lastImport = data.reduce((latest: ActualHour, current: ActualHour) => {
          if (!current.import_date) return latest;
          if (!latest.import_date) return current;
          return new Date(current.import_date) > new Date(latest.import_date) ? current : latest;
        });
        setLastImportDate(lastImport.import_date || null);
      } else {
        setLastImportDate(null);
      }
    } catch (error) {
      console.error("Fehler beim Laden der Ist-Daten:", error);
    }
    setIsLoading(false);
  }, []);

  useEffect(() => { loadActualHours(); }, [loadActualHours]);

  // ============================================================================
  // Excel Upload
  // ============================================================================

  const handleFileUpload = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    setUploadedFileName(file.name);
    setImportError(null);
    setRestoredFromSession(false); // Reset flag on new upload

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const arrayData = e.target?.result;
        const workbook = XLSX.read(arrayData, { type: "array" });

        const targetSheet = workbook.SheetNames.find(
          (name) => name.toLowerCase().includes("ist-personalaufwand") || name.toLowerCase().includes("ist_personalaufwand")
        ) || workbook.SheetNames[0];
        const worksheet = workbook.Sheets[targetSheet];
        const rawData = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: "" });

        if (rawData.length > 0) {
          const columns = Object.keys(rawData[0]);
          const parsed: IstPersonalaufwandRow[] = rawData.map((row) => {
            const vals = columns.map((col) => row[col]);
            const rawDatum = vals[2];
            let parsedDate: Date | null = null;
            let datumStr = "";
            if (typeof rawDatum === "number") {
              parsedDate = excelSerialToDate(rawDatum);
              if (parsedDate) datumStr = format(parsedDate, "dd.MM.yyyy", { locale: de });
            } else if (rawDatum) {
              datumStr = String(rawDatum);
            }
            const rawHours = vals[10];
            const stunden = typeof rawHours === "number" ? rawHours : parseFloat(String(rawHours)) || 0;
            return {
              personalnummer: String(vals[0] ?? ""),
              name: String(vals[1] ?? ""),
              datum: datumStr,
              datumRaw: parsedDate,
              senderkostenstelle: String(vals[3] ?? ""),
              leistungsartKurztext: String(vals[4] ?? ""),
              leistungsartCode: String(vals[5] ?? ""),
              empfaenger: String(vals[6] ?? ""),
              kontierungstext: String(vals[7] ?? ""),
              kurztext: String(vals[8] ?? ""),
              langtext: String(vals[9] ?? ""),
              stunden,
              status: cleanStatus(vals[11]),
              outOfRange: false,
            };
          });

          // Set data first to show in UI
          setExcelRows(parsed);
          setIsUploading(false);

          // Perform full validation including database checks
          if (timeWindowValid) {
            toast.info(`${parsed.length} Zeilen geladen – Validierung läuft...`);
            
            const { updatedRows, allErrors, stats } = await performFullValidation(parsed, importDateFrom, importDateTo);
            setExcelRows(updatedRows);
            
            const criticalCount = allErrors.filter(e => e.severity === "critical").length;
            const warningCount = allErrors.filter(e => e.severity === "warning").length;
            
            if (criticalCount > 0 || warningCount > 0) {
              setImportError({
                mainMessage: criticalCount > 0 
                  ? `Validierungsfehler: ${criticalCount} kritische Fehler${warningCount > 0 ? `, ${warningCount} Warnungen` : ""}`
                  : `Validierung: ${warningCount} Warnungen`,
                errors: allErrors,
                stats,
              });
              
              if (criticalCount > 0) {
                toast.error(`${criticalCount} kritische Fehler gefunden – Import nicht möglich`);
              } else {
                toast.warning(`${warningCount} Warnungen – Import möglich`);
              }
              window.scrollTo({ top: 0, behavior: 'smooth' });
            } else {
              toast.success(`Alle ${parsed.length} Zeilen erfolgreich validiert`);
            }
          }
        } else {
          setExcelRows([]);
          setIsUploading(false);
        }
      } catch (error) {
        console.error("Fehler beim Lesen der Excel-Datei:", error);
        toast.error("Fehler beim Lesen der Excel-Datei");
        setExcelRows([]);
        setUploadedFileName(null);
        setIsUploading(false);
      }
    };
    reader.onerror = () => {
      toast.error("Fehler beim Lesen der Datei");
      setIsUploading(false);
      setUploadedFileName(null);
    };
    reader.readAsArrayBuffer(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, [timeWindowValid, importDateFrom, importDateTo, performFullValidation]);

  const handleClearUpload = useCallback(() => {
    setExcelRows([]);
    setUploadedFileName(null);
    setExcelFilter({ ...emptyFilter });
    setImportError(null);
    setRestoredFromSession(false);
    
    // Clear from sessionStorage
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(SESSION_KEYS.excelRows);
      sessionStorage.removeItem(SESSION_KEYS.fileName);
      sessionStorage.removeItem(SESSION_KEYS.excelFilter);
      sessionStorage.removeItem(SESSION_KEYS.excelSort);
    }
  }, [SESSION_KEYS.excelRows, SESSION_KEYS.fileName, SESSION_KEYS.excelFilter, SESSION_KEYS.excelSort]);

  // Manual re-validation handler
  const handleRevalidate = useCallback(async () => {
    if (excelRows.length === 0 || !timeWindowValid) return;
    
    toast.info("Validierung wird durchgeführt...");
    
    const { updatedRows, allErrors, stats } = await performFullValidation(excelRows, importDateFrom, importDateTo);
    
    setExcelRows(updatedRows);
    
    const criticalCount = allErrors.filter(e => e.severity === "critical").length;
    const warningCount = allErrors.filter(e => e.severity === "warning").length;
    
    if (criticalCount > 0 || warningCount > 0) {
      setImportError({
        mainMessage: criticalCount > 0 
          ? `Validierungsfehler: ${criticalCount} kritische Fehler${warningCount > 0 ? `, ${warningCount} Warnungen` : ""}`
          : `Validierung: ${warningCount} Warnungen`,
        errors: allErrors,
        stats,
      });
      
      if (criticalCount > 0) {
        toast.error(`${criticalCount} kritische Fehler – Import nicht möglich`);
      } else {
        toast.warning(`${warningCount} Warnungen – Import möglich`);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      setImportError(null);
      toast.success(`Alle ${excelRows.length} Zeilen erfolgreich validiert`);
    }
  }, [excelRows, timeWindowValid, importDateFrom, importDateTo, performFullValidation]);

  // ============================================================================
  // Save to DB: delete range + insert all
  // ============================================================================

  const handleSaveToDb = useCallback(async () => {
    if (excelRows.length === 0 || !timeWindowValid || hasValidationErrors) return;

    setIsSaving(true);
    setImportError(null);

    try {
      const rows = excelRows.map((row) => ({
        personnel_number: row.personalnummer,
        employee_name: row.name || null,
        booking_date: getIsoFromRow(row),
        sender_cost_center: row.senderkostenstelle || null,
        service_type: row.leistungsartKurztext || null,
        service_type_code: row.leistungsartCode || null,
        psp_element: row.empfaenger || null,
        accounting_text: row.kontierungstext || null,
        short_text: row.kurztext || null,
        long_text: row.langtext || null,
        hours: row.stunden || null,
        status: row.status || null,
      }));

      const response = await fetch("/api/actual-hours/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows, date_from: importDateFrom, date_to: importDateTo }),
      });

      const result = await response.json();

      if (!response.ok || result.success === false) {
        setImportError({
          mainMessage: result.error || "Import fehlgeschlagen – Es wurden keine Daten gespeichert.",
          errors: (result.details || []).map((d: { field: string; message: string }) => ({ row: 0, field: d.field, message: d.message })),
        });
        toast.error("Import fehlgeschlagen – Bitte prüfen Sie die Fehlerdetails.");
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      toast.success(
        `Import abgeschlossen: ${result.deleted} alte Einträge im Zeitraum entfernt, ${result.created} neue Einträge eingefügt.`
      );

      setExcelRows([]);
      setUploadedFileName(null);
      setExcelFilter({ ...emptyFilter });
      setImportError(null);
      setRestoredFromSession(false);
      
      // Clear from sessionStorage after successful save
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem(SESSION_KEYS.excelRows);
        sessionStorage.removeItem(SESSION_KEYS.fileName);
        sessionStorage.removeItem(SESSION_KEYS.excelFilter);
        sessionStorage.removeItem(SESSION_KEYS.excelSort);
      }
      
      await loadActualHours();
      setActiveTab("ansicht");
    } catch (error) {
      console.error("Fehler beim Speichern:", error);
      setImportError({
        mainMessage: error instanceof Error ? error.message : "Unbekannter Fehler beim Speichern.",
        errors: [],
      });
      toast.error("Import fehlgeschlagen");
    } finally {
      setIsSaving(false);
    }
  }, [excelRows, timeWindowValid, hasValidationErrors, importDateFrom, importDateTo, loadActualHours]);

  // ============================================================================
  // Filtering & Sorting: DB Data
  // ============================================================================

  const filteredAndSortedDbData = useMemo(() => {
    let data = actualHours;
    const f = dbFilter;
    if (f.search) {
      const s = f.search.toLowerCase();
      data = data.filter((r) =>
        (r.employee_name?.toLowerCase().includes(s)) || (r.personnel_number?.toLowerCase().includes(s)) ||
        (r.short_text?.toLowerCase().includes(s)) || (r.accounting_text?.toLowerCase().includes(s)) ||
        (r.psp_element?.toLowerCase().includes(s))
      );
    }
    if (f.mitarbeiter) data = data.filter((r) => r.employee_name === f.mitarbeiter);
    if (f.kostenstelle) data = data.filter((r) => r.sender_cost_center === f.kostenstelle);
    if (f.leistungsart) data = data.filter((r) => r.service_type === f.leistungsart);
    if (f.pspElement) data = data.filter((r) => r.psp_element === f.pspElement);
    if (f.datumVon) data = data.filter((r) => r.booking_date >= f.datumVon);
    if (f.datumBis) data = data.filter((r) => r.booking_date <= f.datumBis);
    
    // Apply sorting
    return sortActualHours(data, dbSortConfig);
  }, [actualHours, dbFilter, dbSortConfig]);

  const dbDashboard: DashboardData = useMemo(() => ({
    gesamtstunden: filteredAndSortedDbData.reduce((sum, r) => sum + (r.hours || 0), 0),
    mitarbeiterAnzahl: new Set(filteredAndSortedDbData.map((r) => r.personnel_number).filter(Boolean)).size,
    buchungen: filteredAndSortedDbData.length,
    projekte: new Set(filteredAndSortedDbData.map((r) => r.psp_element).filter(Boolean)).size,
    kostenstellen: new Set(filteredAndSortedDbData.map((r) => r.sender_cost_center).filter(Boolean)).size,
  }), [filteredAndSortedDbData]);

  const dbFilterOptions = useMemo(() => ({
    mitarbeiter: Array.from(new Set(actualHours.map((r) => r.employee_name).filter(Boolean) as string[])).sort(),
    kostenstellen: Array.from(new Set(actualHours.map((r) => r.sender_cost_center).filter(Boolean) as string[])).sort(),
    leistungsart: Array.from(new Set(actualHours.map((r) => r.service_type).filter(Boolean) as string[])).sort(),
    psp: Array.from(new Set(actualHours.map((r) => r.psp_element).filter(Boolean) as string[])).sort(),
  }), [actualHours]);

  // Data to display with infinity scroll
  const dbPageData = filteredAndSortedDbData.slice(0, dbDisplayCount);

  // ============================================================================
  // Filtering & Sorting: Excel Data
  // ============================================================================

  const filteredAndSortedExcelData = useMemo(() => {
    let data = excelRows;
    const f = excelFilter;
    if (f.search) {
      const s = f.search.toLowerCase();
      data = data.filter((r) =>
        r.name.toLowerCase().includes(s) || r.personalnummer.toLowerCase().includes(s) ||
        r.kurztext.toLowerCase().includes(s) || r.kontierungstext.toLowerCase().includes(s) ||
        r.empfaenger.toLowerCase().includes(s)
      );
    }
    if (f.mitarbeiter) data = data.filter((r) => r.name === f.mitarbeiter);
    if (f.kostenstelle) data = data.filter((r) => r.senderkostenstelle === f.kostenstelle);
    if (f.leistungsart) data = data.filter((r) => r.leistungsartKurztext === f.leistungsart);
    if (f.pspElement) data = data.filter((r) => r.empfaenger === f.pspElement);
    if (f.datumVon || f.datumBis) {
      data = data.filter((r) => {
        if (!r.datumRaw) return true;
        const isoDate = getIsoFromRow(r);
        if (f.datumVon && isoDate < f.datumVon) return false;
        if (f.datumBis && isoDate > f.datumBis) return false;
        return true;
      });
    }
    
    // Apply sorting
    return sortExcelRows(data, excelSortConfig);
  }, [excelRows, excelFilter, excelSortConfig]);

  const excelDashboard: DashboardData = useMemo(() => ({
    gesamtstunden: filteredAndSortedExcelData.reduce((sum, r) => sum + r.stunden, 0),
    mitarbeiterAnzahl: new Set(filteredAndSortedExcelData.map((r) => r.personalnummer).filter(Boolean)).size,
    buchungen: filteredAndSortedExcelData.length,
    projekte: new Set(filteredAndSortedExcelData.map((r) => r.empfaenger).filter(Boolean)).size,
    kostenstellen: new Set(filteredAndSortedExcelData.map((r) => r.senderkostenstelle).filter(Boolean)).size,
  }), [filteredAndSortedExcelData]);

  const excelFilterOptions = useMemo(() => ({
    mitarbeiter: Array.from(new Set(excelRows.map((r) => r.name).filter(Boolean))).sort(),
    kostenstellen: Array.from(new Set(excelRows.map((r) => r.senderkostenstelle).filter(Boolean))).sort(),
    leistungsart: Array.from(new Set(excelRows.map((r) => r.leistungsartKurztext).filter(Boolean))).sort(),
    psp: Array.from(new Set(excelRows.map((r) => r.empfaenger).filter(Boolean))).sort(),
  }), [excelRows]);

  // Data to display with infinity scroll
  const excelPageData = filteredAndSortedExcelData.slice(0, excelDisplayCount);

  const hasExcelData = excelRows.length > 0;
  const outOfRangeCount = excelRows.filter((r) => r.outOfRange).length;

  // ============================================================================
  // Infinity Scroll Setup
  // ============================================================================

  // DB Infinity Scroll
  useEffect(() => {
    const sentinel = dbSentinelRef.current;
    if (!sentinel) return;

    const hasMore = dbDisplayCount < filteredAndSortedDbData.length;
    if (!hasMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setDbDisplayCount(prev => {
            const next = Math.min(prev + ITEMS_PER_BATCH, filteredAndSortedDbData.length);
            return next === prev ? prev : next;
          });
        }
      },
      { root: null, rootMargin: '300px', threshold: 0 }
    );

    observer.observe(sentinel);
    dbObserverRef.current = observer;

    return () => observer.disconnect();
  }, [dbDisplayCount, filteredAndSortedDbData.length]);

  // Excel Infinity Scroll
  useEffect(() => {
    const sentinel = excelSentinelRef.current;
    if (!sentinel) return;

    const hasMore = excelDisplayCount < filteredAndSortedExcelData.length;
    if (!hasMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setExcelDisplayCount(prev => {
            const next = Math.min(prev + ITEMS_PER_BATCH, filteredAndSortedExcelData.length);
            return next === prev ? prev : next;
          });
        }
      },
      { root: null, rootMargin: '300px', threshold: 0 }
    );

    observer.observe(sentinel);
    excelObserverRef.current = observer;

    return () => observer.disconnect();
  }, [excelDisplayCount, filteredAndSortedExcelData.length]);

  // ============================================================================
  // Render
  // ============================================================================

  return (
    <TooltipProvider>
      <div className="min-h-screen gradient-bg p-6">
        <div className="max-w-[1600px] mx-auto">
          {/* Header */}
          <div className="mb-6">
            <h1 className="text-3xl font-bold text-gray-900 mb-1 flex items-center gap-2">
              <BarChart3 className="w-8 h-8" />
              Ist-Daten Zeiterfassung
            </h1>
            <p className="text-gray-600">Übersicht der aus CATS integrierten Ist-Stunden</p>
            {lastImportDate && (
              <p className="text-sm text-gray-500 mt-1">
                Letzte Aktualisierung: {format(new Date(lastImportDate), "dd.MM.yyyy HH:mm", { locale: de })}
              </p>
            )}
          </div>

          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList className="mb-6 h-11 grid w-full grid-cols-2">
              <TabsTrigger value="ansicht" className="gap-2 px-5 py-2">
                <Database className="w-4 h-4" /> Gespeicherte Ist-Daten
              </TabsTrigger>
              <TabsTrigger value="import" className="gap-2 px-5 py-2">
                <Upload className="w-4 h-4" /> Neue Ist-Daten einfügen
                {hasExcelData && <Badge variant="secondary" className="ml-1 text-xs">{excelRows.length}</Badge>}
              </TabsTrigger>
            </TabsList>

            {/* ================================================================
                TAB 1: Gespeicherte Ist-Daten
                ================================================================ */}
            <TabsContent value="ansicht">
              <FilterBar filter={dbFilter} onChange={setDbFilter} onReset={() => setDbFilter({ ...emptyFilter })}
                mitarbeiterOptions={dbFilterOptions.mitarbeiter} kostenstellenOptions={dbFilterOptions.kostenstellen}
                leistungsartOptions={dbFilterOptions.leistungsart} pspOptions={dbFilterOptions.psp} />
              <DashboardCards data={dbDashboard} />

              <Card className="glass-effect">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <Database className="w-5 h-5" /> Ist-Daten
                    <Badge variant="secondary" className="ml-1">{filteredAndSortedDbData.length} Einträge</Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {isLoading ? (
                    <div className="space-y-3">{[1, 2, 3, 4, 5, 6, 7, 8].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
                  ) : filteredAndSortedDbData.length > 0 ? (
                    <div>
                      <StickyScrollTable
                        headerContent={
                          <TableRow>
                            <SortableTableHead column="personnel_number" sortConfig={dbSortConfig} onSort={handleDbSort}>
                              Personalnummer
                            </SortableTableHead>
                            <SortableTableHead column="employee_name" sortConfig={dbSortConfig} onSort={handleDbSort}>
                              Name Mitarb./Bewerb.
                            </SortableTableHead>
                            <SortableTableHead column="booking_date" sortConfig={dbSortConfig} onSort={handleDbSort}>
                              Datum
                            </SortableTableHead>
                            <SortableTableHead column="sender_cost_center" sortConfig={dbSortConfig} onSort={handleDbSort}>
                              Senderkostenstelle
                            </SortableTableHead>
                            <SortableTableHead column="service_type" sortConfig={dbSortConfig} onSort={handleDbSort}>
                              Leistungsart Kurztext
                            </SortableTableHead>
                            <SortableTableHead column="service_type_code" sortConfig={dbSortConfig} onSort={handleDbSort}>
                              Leistungsart
                            </SortableTableHead>
                            <SortableTableHead column="psp_element" sortConfig={dbSortConfig} onSort={handleDbSort}>
                              Allg. Empfänger
                            </SortableTableHead>
                            <SortableTableHead column="accounting_text" sortConfig={dbSortConfig} onSort={handleDbSort}>
                              Kontierungstext
                            </SortableTableHead>
                            <SortableTableHead column="short_text" sortConfig={dbSortConfig} onSort={handleDbSort} className="min-w-[180px]">
                              Kurztext
                            </SortableTableHead>
                            <SortableTableHead column="long_text" sortConfig={dbSortConfig} onSort={handleDbSort} className="min-w-[200px]">
                              Langtext
                            </SortableTableHead>
                            <SortableTableHead column="hours" sortConfig={dbSortConfig} onSort={handleDbSort} className="text-right">
                              Anzahl (h)
                            </SortableTableHead>
                            <SortableTableHead column="status" sortConfig={dbSortConfig} onSort={handleDbSort} className="text-center">
                              Status
                            </SortableTableHead>
                          </TableRow>
                        }
                        footer={
                          <>
                            {dbDisplayCount < filteredAndSortedDbData.length && (
                              <>
                                <div ref={dbSentinelRef} className="h-4" />
                                <div className="flex items-center justify-center py-4 text-sm text-gray-500">
                                  <p>Zeige {dbDisplayCount} von {filteredAndSortedDbData.length} Einträgen – weiter scrollen zum Laden</p>
                                </div>
                              </>
                            )}
                            {dbDisplayCount >= filteredAndSortedDbData.length && filteredAndSortedDbData.length > ITEMS_PER_BATCH && (
                              <div className="text-center py-3 text-sm text-gray-500">
                                Alle {filteredAndSortedDbData.length} Einträge werden angezeigt
                              </div>
                            )}
                          </>
                        }
                      >
                        {dbPageData.map((record, index) => (
                          <TableRow key={record.id || index} className={index % 2 === 0 ? "bg-white" : "bg-slate-50/50"}>
                            <TableCell className="font-mono text-sm">{record.personnel_number || "–"}</TableCell>
                            <TableCell className="whitespace-nowrap">{record.employee_name || "–"}</TableCell>
                            <TableCell className="whitespace-nowrap">{record.booking_date ? format(new Date(record.booking_date), "dd.MM.yyyy", { locale: de }) : "–"}</TableCell>
                            <TableCell className="font-mono text-sm">{record.sender_cost_center || "–"}</TableCell>
                            <TableCell className="whitespace-nowrap">{record.service_type || "–"}</TableCell>
                            <TableCell className="font-mono text-sm">{record.service_type_code || "–"}</TableCell>
                            <TableCell className="font-mono text-sm whitespace-nowrap">{record.psp_element || "–"}</TableCell>
                            <TableCell className="text-sm">{record.accounting_text || "–"}</TableCell>
                            <TableCell className="text-sm max-w-[250px]"><span className="line-clamp-2" title={record.short_text || ""}>{record.short_text || "–"}</span></TableCell>
                            <TableCell className="text-sm max-w-[300px]"><span className="line-clamp-2" title={record.long_text || ""}>{record.long_text || "–"}</span></TableCell>
                            <TableCell className="text-right font-medium tabular-nums">{record.hours != null ? record.hours.toLocaleString("de-CH", { minimumFractionDigits: 1, maximumFractionDigits: 2 }) : "–"}</TableCell>
                            <TableCell className="text-center">
                              {record.status ? (
                                <Badge className={record.status.toLowerCase().includes("genehmigt") ? "bg-green-100 text-green-800 border-green-200" : "bg-gray-100 text-gray-700 border-gray-200"}>{record.status}</Badge>
                              ) : record.has_errors ? (
                                <Badge variant="destructive">Fehler</Badge>
                              ) : (
                                <Badge className="bg-green-100 text-green-800 border-green-200">OK</Badge>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </StickyScrollTable>
                    </div>
                  ) : (
                    <div className="text-center py-12 text-gray-500">
                      <Database className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                      {actualHours.length > 0 ? (
                        <><p className="font-medium">Keine Ergebnisse für die aktuelle Filterauswahl.</p><p className="text-sm mt-1">Ändern oder setzen Sie die Filter zurück.</p></>
                      ) : (
                        <><p className="font-medium">Noch keine Ist-Daten in der Datenbank gespeichert.</p><p className="text-sm mt-1">Wechseln Sie zum Tab &quot;Neue Ist-Daten einfügen&quot;, um Daten zu importieren.</p></>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* ================================================================
                TAB 2: Neue Ist-Daten einfügen
                ================================================================ */}
            <TabsContent value="import">
              {/* Info banner about session persistence */}
              {!hasExcelData && (
                <Card className="mb-4 border-blue-200 bg-blue-50/50">
                  <CardContent className="p-3">
                    <div className="flex items-start gap-2 text-sm text-blue-800">
                      <Database className="w-4 h-4 mt-0.5 shrink-0" />
                      <div>
                        <p className="mb-1">
                          <strong>Hinweis:</strong> Hochgeladene Daten bleiben während Ihrer Browser-Sitzung erhalten.
                        </p>
                        <p className="text-blue-600">
                          Die Validierung prüft Ihre Daten gegen die Datenbank (Mitarbeiter, Kostenstellen, Projekte, Leistungsarten). 
                          Wenn Sie fehlende Stammdaten ergänzen, klicken Sie auf &quot;Erneut validieren&quot;.
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Error Panel */}
              {importError && importError.errors.length > 0 && (
                <ImportErrorPanel errorState={importError} onDismiss={() => setImportError(null)} />
              )}

              {hasExcelData ? (
                <>
                  <FilterBar filter={excelFilter} onChange={setExcelFilter} onReset={() => setExcelFilter({ ...emptyFilter })}
                    mitarbeiterOptions={excelFilterOptions.mitarbeiter} kostenstellenOptions={excelFilterOptions.kostenstellen}
                    leistungsartOptions={excelFilterOptions.leistungsart} pspOptions={excelFilterOptions.psp} />
                  <DashboardCards data={excelDashboard} />

                  {/* Time Window Card – after dashboard */}
                  <Card className={`mb-6 ${timeWindowValid ? "border-blue-200 bg-blue-50/30" : "border-orange-300 bg-orange-50/30"}`}>
                    <CardContent className="p-4">
                      <div className="flex flex-wrap items-end gap-4">
                        <div className="flex items-center gap-2 mr-2">
                          <CalendarRange className={`w-5 h-5 ${timeWindowValid ? "text-blue-600" : "text-orange-600"}`} />
                          <span className="text-sm font-semibold text-gray-700">Zeitfenster für den Import</span>
                        </div>
                        <div className="min-w-[160px]">
                          <label className="text-xs font-medium text-gray-500 mb-1 block">Datum von *</label>
                          <Input type="date" value={importDateFrom}
                            min={minDateAllowed || undefined}
                            onChange={(e) => setImportDateFrom(e.target.value)}
                            className={`h-9 ${!importDateFrom ? "border-orange-300" : ""}`} />
                        </div>
                        <div className="min-w-[160px]">
                          <label className="text-xs font-medium text-gray-500 mb-1 block">Datum bis *</label>
                          <Input type="date" value={importDateTo}
                            min={minDateAllowed || undefined}
                            onChange={(e) => setImportDateTo(e.target.value)}
                            className={`h-9 ${!importDateTo ? "border-orange-300" : ""}`} />
                        </div>
                        <div className="flex items-center gap-2 ml-2">
                          <Switch id="allow-prev-year" checked={allowPreviousYear} onCheckedChange={handleAllowPreviousYearChange} />
                          <label htmlFor="allow-prev-year" className="text-xs font-medium text-gray-600 cursor-pointer select-none">
                            Vorjahr / früher erlauben
                          </label>
                        </div>
                        {!timeWindowValid && (
                          <p className="text-sm text-orange-700 flex items-center gap-1">
                            <AlertTriangle className="w-4 h-4" />
                            {importDateFrom && importDateTo && importDateFrom > importDateTo
                              ? "\"Datum von\" muss vor oder gleich \"Datum bis\" sein."
                              : "Bitte definieren Sie ein gültiges Zeitfenster."}
                          </p>
                        )}
                        {timeWindowValid && outOfRangeCount > 0 && (
                          <p className="text-sm text-red-600 flex items-center gap-1">
                            <XCircle className="w-4 h-4" />
                            {outOfRangeCount} Einträge liegen ausserhalb des Zeitfensters oder sind fehlerhaft.
                          </p>
                        )}
                        {timeWindowValid && outOfRangeCount === 0 && (
                          <p className="text-sm text-green-600 flex items-center gap-1">
                            ✓ Alle {excelRows.length} Einträge sind im Zeitfenster.
                          </p>
                        )}
                      </div>
                    </CardContent>
                  </Card>

                  {/* File info + actions */}
                  <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
                    <div className="flex items-center gap-2 bg-green-50 border border-green-200 rounded-lg px-4 py-2">
                      <FileSpreadsheet className="w-5 h-5 text-green-600" />
                      <span className="text-sm text-green-800 font-medium">{uploadedFileName}</span>
                      <span className="text-sm text-green-600">({excelRows.length} Zeilen)</span>
                      {restoredFromSession && (
                        <Badge variant="outline" className="ml-2 text-xs border-blue-300 text-blue-700 bg-blue-50">
                          <Database className="w-3 h-3 mr-1" />
                          Wiederhergestellt & Validiert
                        </Badge>
                      )}
                      {isValidating && (
                        <Badge variant="outline" className="ml-2 text-xs border-purple-300 text-purple-700 bg-purple-50">
                          <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                          Validierung...
                        </Badge>
                      )}
                      <Button variant="ghost" size="icon" className="h-6 w-6 text-green-600 hover:text-red-600 hover:bg-red-50" onClick={handleClearUpload}>
                        <X className="w-4 h-4" />
                      </Button>
                    </div>
                    <div className="flex items-center gap-2">
                      <input ref={fileInputRef} type="file" accept=".xlsx,.xls" onChange={handleFileUpload} className="hidden" />
                      <Button 
                        onClick={handleRevalidate} 
                        variant="outline" 
                        disabled={isValidating || !timeWindowValid}
                        className="border-purple-300 text-purple-700 hover:bg-purple-50"
                      >
                        {isValidating ? (
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        ) : (
                          <Search className="w-4 h-4 mr-2" />
                        )}
                        Erneut validieren
                      </Button>
                      <Button onClick={() => fileInputRef.current?.click()} variant="outline" disabled={isUploading || !timeWindowValid}>
                        <Upload className="w-4 h-4 mr-2" /> Andere Datei wählen
                      </Button>
                      {hasValidationErrors ? (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span tabIndex={0}>
                              <Button disabled className="bg-gray-400 text-white cursor-not-allowed">
                                <Save className="w-4 h-4 mr-2" /> Daten speichern
                              </Button>
                            </span>
                          </TooltipTrigger>
                          <TooltipContent side="top" className="max-w-xs">
                            <p>Die Daten enthalten Fehler und können deshalb nicht gespeichert werden. Bitte korrigieren Sie die Datei oder passen Sie das Zeitfenster an.</p>
                          </TooltipContent>
                        </Tooltip>
                      ) : (
                        <Button onClick={handleSaveToDb} disabled={isSaving || !timeWindowValid}
                          className="bg-green-600 hover:bg-green-700 text-white">
                          {isSaving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                          {isSaving ? "Wird gespeichert..." : "Daten speichern"}
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Table */}
                  <Card className="glass-effect">
                    <CardHeader className="pb-3">
                      <CardTitle className="flex items-center gap-2 text-lg">
                        <FileSpreadsheet className="w-5 h-5" /> Vorschau der importierten Daten
                        <Badge variant="secondary" className="ml-1">{filteredAndSortedExcelData.length} Einträge</Badge>
                        {outOfRangeCount > 0 && (
                          <Badge variant="destructive" className="ml-1">{outOfRangeCount} fehlerhaft</Badge>
                        )}
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      {isUploading ? (
                        <div className="space-y-3">{[1, 2, 3, 4, 5, 6, 7, 8].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
                      ) : filteredAndSortedExcelData.length > 0 ? (
                        <div>
                          <StickyScrollTable
                            headerContent={
                              <TableRow>
                                <SortableTableHead column="personalnummer" sortConfig={excelSortConfig} onSort={handleExcelSort}>
                                  Personalnummer
                                </SortableTableHead>
                                <SortableTableHead column="name" sortConfig={excelSortConfig} onSort={handleExcelSort}>
                                  Name Mitarb./Bewerb.
                                </SortableTableHead>
                                <SortableTableHead column="datum" sortConfig={excelSortConfig} onSort={handleExcelSort}>
                                  Datum
                                </SortableTableHead>
                                <SortableTableHead column="senderkostenstelle" sortConfig={excelSortConfig} onSort={handleExcelSort}>
                                  Senderkostenstelle
                                </SortableTableHead>
                                <SortableTableHead column="leistungsartKurztext" sortConfig={excelSortConfig} onSort={handleExcelSort}>
                                  Leistungsart Kurztext
                                </SortableTableHead>
                                <SortableTableHead column="leistungsartCode" sortConfig={excelSortConfig} onSort={handleExcelSort}>
                                  Leistungsart
                                </SortableTableHead>
                                <SortableTableHead column="empfaenger" sortConfig={excelSortConfig} onSort={handleExcelSort}>
                                  Allg. Empfänger
                                </SortableTableHead>
                                <SortableTableHead column="kontierungstext" sortConfig={excelSortConfig} onSort={handleExcelSort}>
                                  Kontierungstext
                                </SortableTableHead>
                                <SortableTableHead column="kurztext" sortConfig={excelSortConfig} onSort={handleExcelSort} className="min-w-[180px]">
                                  Kurztext
                                </SortableTableHead>
                                <SortableTableHead column="langtext" sortConfig={excelSortConfig} onSort={handleExcelSort} className="min-w-[200px]">
                                  Langtext
                                </SortableTableHead>
                                <SortableTableHead column="stunden" sortConfig={excelSortConfig} onSort={handleExcelSort} className="text-right">
                                  Anzahl (h)
                                </SortableTableHead>
                                <SortableTableHead column="status" sortConfig={excelSortConfig} onSort={handleExcelSort} className="text-center">
                                  Status
                                </SortableTableHead>
                              </TableRow>
                            }
                            footer={
                              <>
                                {excelDisplayCount < filteredAndSortedExcelData.length && (
                                  <>
                                    <div ref={excelSentinelRef} className="h-4" />
                                    <div className="flex items-center justify-center py-4 text-sm text-gray-500">
                                      <p>Zeige {excelDisplayCount} von {filteredAndSortedExcelData.length} Einträgen – weiter scrollen zum Laden</p>
                                    </div>
                                  </>
                                )}
                                {excelDisplayCount >= filteredAndSortedExcelData.length && filteredAndSortedExcelData.length > ITEMS_PER_BATCH && (
                                  <div className="text-center py-3 text-sm text-gray-500">
                                    Alle {filteredAndSortedExcelData.length} Einträge werden angezeigt
                                  </div>
                                )}
                              </>
                            }
                          >
                            {excelPageData.map((row, idx) => (
                                <TableRow key={idx} className={idx % 2 === 0 ? "bg-white" : "bg-slate-50/50"}>
                                  <TableCell className="font-mono text-sm">{row.personalnummer}</TableCell>
                                  <TableCell className="whitespace-nowrap font-medium">{row.name}</TableCell>
                                  <TableCell className="whitespace-nowrap">{row.datum}</TableCell>
                                  <TableCell className="font-mono text-sm">{row.senderkostenstelle}</TableCell>
                                  <TableCell className="whitespace-nowrap">{row.leistungsartKurztext}</TableCell>
                                  <TableCell className="font-mono text-sm">{row.leistungsartCode}</TableCell>
                                  <TableCell className="font-mono text-sm whitespace-nowrap">{row.empfaenger}</TableCell>
                                  <TableCell className="text-sm">{row.kontierungstext}</TableCell>
                                  <TableCell className="text-sm max-w-[250px]"><span className="line-clamp-2" title={row.kurztext}>{row.kurztext}</span></TableCell>
                                  <TableCell className="text-sm max-w-[300px]"><span className="line-clamp-2" title={row.langtext}>{row.langtext}</span></TableCell>
                                  <TableCell className="text-right font-medium tabular-nums">
                                    {row.stunden.toLocaleString("de-CH", { minimumFractionDigits: 1, maximumFractionDigits: 2 })}
                                  </TableCell>
                                  <TableCell className="text-center">
                                    <Badge className={row.status.toLowerCase().includes("genehmigt") ? "bg-green-100 text-green-800 border-green-200" : "bg-gray-100 text-gray-700 border-gray-200"}>
                                      {row.status || "–"}
                                    </Badge>
                                  </TableCell>
                                </TableRow>
                            ))}
                          </StickyScrollTable>
                        </div>
                      ) : (
                        <div className="text-center py-8 text-gray-500">
                          <Search className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                          <p className="font-medium">Keine Ergebnisse für die aktuelle Filterauswahl.</p>
                          <p className="text-sm mt-1">Ändern oder setzen Sie die Filter zurück.</p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </>
              ) : (
                <>
                  <DashboardCards data={{ gesamtstunden: 0, mitarbeiterAnzahl: 0, buchungen: 0, projekte: 0, kostenstellen: 0 }} />

                  {/* Time Window Card – after dashboard */}
                  <Card className={`mb-6 ${timeWindowValid ? "border-blue-200 bg-blue-50/30" : "border-orange-300 bg-orange-50/30"}`}>
                    <CardContent className="p-4">
                      <div className="flex flex-wrap items-end gap-4">
                        <div className="flex items-center gap-2 mr-2">
                          <CalendarRange className={`w-5 h-5 ${timeWindowValid ? "text-blue-600" : "text-orange-600"}`} />
                          <span className="text-sm font-semibold text-gray-700">Zeitfenster für den Import</span>
                        </div>
                        <div className="min-w-[160px]">
                          <label className="text-xs font-medium text-gray-500 mb-1 block">Datum von *</label>
                          <Input type="date" value={importDateFrom}
                            min={minDateAllowed || undefined}
                            onChange={(e) => setImportDateFrom(e.target.value)}
                            className={`h-9 ${!importDateFrom ? "border-orange-300" : ""}`} />
                        </div>
                        <div className="min-w-[160px]">
                          <label className="text-xs font-medium text-gray-500 mb-1 block">Datum bis *</label>
                          <Input type="date" value={importDateTo}
                            min={minDateAllowed || undefined}
                            onChange={(e) => setImportDateTo(e.target.value)}
                            className={`h-9 ${!importDateTo ? "border-orange-300" : ""}`} />
                        </div>
                        <div className="flex items-center gap-2 ml-2">
                          <Switch id="allow-prev-year-empty" checked={allowPreviousYear} onCheckedChange={handleAllowPreviousYearChange} />
                          <label htmlFor="allow-prev-year-empty" className="text-xs font-medium text-gray-600 cursor-pointer select-none">
                            Vorjahr / früher erlauben
                          </label>
                        </div>
                        {!timeWindowValid && (
                          <p className="text-sm text-orange-700 flex items-center gap-1">
                            <AlertTriangle className="w-4 h-4" />
                            {importDateFrom && importDateTo && importDateFrom > importDateTo
                              ? "\"Datum von\" muss vor oder gleich \"Datum bis\" sein."
                              : "Bitte definieren Sie ein gültiges Zeitfenster."}
                          </p>
                        )}
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="glass-effect">
                    <CardContent className="py-16">
                      <div className="text-center">
                        <Upload className="w-16 h-16 text-gray-300 mx-auto mb-4" />
                        <h3 className="text-lg font-semibold text-gray-900 mb-2">Excel-Datei importieren</h3>
                        <p className="text-gray-500 mb-6 max-w-md mx-auto">
                          Laden Sie eine CATS-Istdaten-Datei (.xlsx) hoch, um die Daten zu prüfen und anschliessend in die Datenbank zu speichern.
                        </p>
                        <input ref={fileInputRef} type="file" accept=".xlsx,.xls" onChange={handleFileUpload} className="hidden" />
                        <Button onClick={() => fileInputRef.current?.click()} disabled={isUploading || !timeWindowValid} size="lg">
                          {isUploading ? <Loader2 className="w-5 h-5 mr-2 animate-spin" /> : <Upload className="w-5 h-5 mr-2" />}
                          {isUploading ? "Wird geladen..." : "Excel-Datei auswählen"}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                </>
              )}
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </TooltipProvider>
  );
}
