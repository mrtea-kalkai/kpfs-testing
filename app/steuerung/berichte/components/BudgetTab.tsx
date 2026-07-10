"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Tabs as InnerTabs,
  TabsList as InnerTabsList,
  TabsTrigger as InnerTabsTrigger,
  TabsContent as InnerTabsContent,
} from "@/components/ui/tabs";
import {
  Database,
  FileSpreadsheet,
  RefreshCw,
  Info,
  Check,
  ChevronsUpDown,
  Loader2,
} from "lucide-react";
import { fetchAPI } from "@/lib/api";
import { ProgramDTO, ProgramDTOArraySchema } from "@/lib/types";
import { usePermissions } from "@/hooks/use-permissions";
import { format } from "date-fns";
import { de } from "date-fns/locale";
import {
  BudgetDumpData,
  BudgetDumpResponse,
} from "@/lib/budget-dump-types";

export default function BudgetTab() {
  const { isProgramLocked, assignedProgramId } = usePermissions();
  const [programs, setPrograms] = useState<ProgramDTO[]>([]);
  const [selectedProgramIds, setSelectedProgramIds] = useState<string[]>([]);
  const [programPopoverOpen, setProgramPopoverOpen] = useState(false);

  const [data, setData] = useState<BudgetDumpData | null>(null);
  const [loading, setLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activePreviewTab, setActivePreviewTab] = useState<
    "programme" | "projekte" | "kostentraeger" | "epics"
  >("programme");

  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const data = await fetchAPI<ProgramDTO[]>(
          "/api/programs",
          ProgramDTOArraySchema
        );
        const allPrograms = data
          .filter((p) => p.is_active !== false)
          .filter((p) =>
            isProgramLocked && assignedProgramId
              ? p.id === assignedProgramId
              : true,
          );
        setPrograms(allPrograms);
        setSelectedProgramIds(
          allPrograms.map((p) => p.id).filter((id): id is string => Boolean(id))
        );
      } catch (e) {
        console.error("Fehler beim Laden der Programme:", e);
      }
    };
    load();
  }, [isProgramLocked, assignedProgramId]);

  const toggleProgram = (programId: string) => {
    setSelectedProgramIds((prev) =>
      prev.includes(programId)
        ? prev.filter((id) => id !== programId)
        : [...prev, programId]
    );
  };

  const toggleAllPrograms = () => {
    if (selectedProgramIds.length === programs.length) {
      setSelectedProgramIds([]);
    } else {
      setSelectedProgramIds(
        programs.map((p) => p.id).filter((id): id is string => Boolean(id))
      );
    }
  };

  const isAllProgramsSelected =
    programs.length > 0 && selectedProgramIds.length === programs.length;

  const programSelectionLabel = (): string => {
    if (selectedProgramIds.length === 0) return "Keine Auswahl";
    if (selectedProgramIds.length === programs.length) return "Alle Programme";
    if (selectedProgramIds.length === 1) {
      const prog = programs.find((p) => p.id === selectedProgramIds[0]);
      return prog?.name ?? "1 Programm";
    }
    return `${selectedProgramIds.length} Programme`;
  };

  const buildProgramIdParam = useCallback((): string => {
    if (
      selectedProgramIds.length === programs.length &&
      programs.length > 0
    ) {
      return "__all__";
    }
    return selectedProgramIds.join(",");
  }, [selectedProgramIds, programs.length]);

  const loadData = useCallback(async () => {
    if (selectedProgramIds.length === 0) return;

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        programId: buildProgramIdParam(),
      });
      const response = await fetch(
        `/api/reports/budget-dump?${params.toString()}`,
        { signal: controller.signal }
      );
      const json: BudgetDumpResponse = await response.json();
      if (json.success && json.data) {
        setData(json.data);
      } else {
        setError(json.error ?? "Unbekannter Fehler");
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      setError(e instanceof Error ? e.message : "Fehler beim Laden");
    } finally {
      setLoading(false);
    }
  }, [selectedProgramIds, buildProgramIdParam]);

  const downloadXlsx = async () => {
    if (selectedProgramIds.length === 0) return;
    setExportLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        programId: buildProgramIdParam(),
        format: "xlsx",
      });
      const response = await fetch(
        `/api/reports/budget-dump?${params.toString()}`
      );
      if (!response.ok) {
        const ct = response.headers.get("content-type");
        if (ct?.includes("application/json")) {
          const err = await response.json();
          throw new Error(err.error ?? `HTTP ${response.status}`);
        }
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      const blob = await response.blob();
      const contentDisposition = response.headers.get("content-disposition");
      let filename = `KPFS_Budget-Dump_${new Date()
        .toISOString()
        .slice(0, 10)
        .replace(/-/g, "")}.xlsx`;
      if (contentDisposition) {
        const m = contentDisposition.match(/filename="?([^";\n]+)"?/);
        if (m && m[1]) filename = m[1];
      }
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (e) {
      setError(
        e instanceof Error
          ? `Export fehlgeschlagen: ${e.message}`
          : "Export fehlgeschlagen: Unbekannter Fehler"
      );
    } finally {
      setExportLoading(false);
    }
  };

  const formatCell = (v: string | number | null | undefined): string => {
    if (v === null || v === undefined || v === "") return "-";
    if (typeof v === "number") {
      if (Number.isInteger(v)) return v.toLocaleString("de-CH");
      return v.toLocaleString("de-CH", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    }
    return v;
  };

  const formatDateCell = (v: string | null | undefined): string => {
    if (!v) return "-";
    const m = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[3]}.${m[2]}.${m[1]}`;
    return v;
  };

  const totalDataRows = data
    ? data.programme.length +
      data.projekte.length +
      data.kostentraeger.length +
      data.epics.length
    : 0;

  return (
    <div className="space-y-6">
      {/* Export Settings */}
      <Card className="glass-effect">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5" />
            Export-Einstellungen
          </CardTitle>
          <CardDescription>
            Budget-Datenexport mit vier Registern: Programme, Projekte,
            Kostenträger und Epics. Wählen Sie ein oder mehrere Programme aus.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>
                Programme *{" "}
                <span className="text-xs text-gray-500">
                  ({selectedProgramIds.length}/{programs.length})
                </span>
              </Label>
              <Popover
                open={isProgramLocked ? false : programPopoverOpen}
                onOpenChange={isProgramLocked ? () => {} : setProgramPopoverOpen}
              >
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={programPopoverOpen}
                    className="w-full justify-between text-left font-normal h-9"
                    disabled={isProgramLocked}
                  >
                    <span className="truncate">{programSelectionLabel()}</span>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[300px] p-0" align="start">
                  <div className="p-2 border-b">
                    <button
                      type="button"
                      className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-gray-100 transition-colors"
                      onClick={toggleAllPrograms}
                    >
                      <Checkbox
                        checked={isAllProgramsSelected}
                        className="pointer-events-none"
                      />
                      <span className="font-medium">
                        Alle Programme auswählen
                      </span>
                      {isAllProgramsSelected && (
                        <Check className="ml-auto h-4 w-4 text-primary" />
                      )}
                    </button>
                  </div>
                  <div className="max-h-[300px] overflow-y-auto p-1">
                    {programs.map((program) => {
                      const isSelected = selectedProgramIds.includes(
                        program.id!
                      );
                      return (
                        <button
                          type="button"
                          key={program.id}
                          className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-gray-100 transition-colors"
                          onClick={() => toggleProgram(program.id!)}
                        >
                          <Checkbox
                            checked={isSelected}
                            className="pointer-events-none"
                          />
                          <span className="truncate">{program.name}</span>
                          <Badge
                            variant="outline"
                            className="ml-auto text-xs shrink-0"
                          >
                            {program.program_shortcut}
                          </Badge>
                        </button>
                      );
                    })}
                  </div>
                  {selectedProgramIds.length > 0 && (
                    <div className="p-2 border-t text-xs text-gray-500 text-center">
                      {selectedProgramIds.length} von {programs.length}{" "}
                      ausgewählt
                    </div>
                  )}
                </PopoverContent>
              </Popover>
            </div>
          </div>

          <div className="flex gap-4 pt-2">
            <Button
              onClick={loadData}
              disabled={selectedProgramIds.length === 0 || loading}
            >
              {loading ? (
                <RefreshCw className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Database className="w-4 h-4 mr-2" />
              )}
              Daten laden
            </Button>
            <Button
              variant="outline"
              onClick={downloadXlsx}
              disabled={selectedProgramIds.length === 0 || exportLoading}
            >
              {exportLoading ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-4 h-4 mr-2" />
              )}
              Als XLSX exportieren
            </Button>
          </div>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
              {error}
            </div>
          )}

          {data && (
            <div className="p-3 bg-green-50 border border-green-200 rounded-lg">
              <div className="flex items-center justify-between">
                <div className="text-sm text-green-700">
                  <strong>{totalDataRows.toLocaleString("de-CH")}</strong>{" "}
                  Datensätze geladen
                  <span> • Programm: {data.programName}</span>
                  <span className="ml-2 text-xs">
                    ({data.programme.length} Programme •{" "}
                    {data.projekte.length} Projekte •{" "}
                    {data.kostentraeger.length} Kostenträger •{" "}
                    {data.epics.length} Epics)
                  </span>
                </div>
                <div className="text-xs text-green-600">
                  Generiert:{" "}
                  {format(new Date(data.generatedAt), "dd.MM.yyyy HH:mm", {
                    locale: de,
                  })}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Data Preview */}
      {data && (
        <Card className="glass-effect">
          <CardHeader>
            <CardTitle className="text-lg">Datenvorschau</CardTitle>
            <CardDescription>
              Vorschau der vier Register, die im XLSX-Export enthalten sind.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <InnerTabs
              value={activePreviewTab}
              onValueChange={(v) =>
                setActivePreviewTab(
                  v as "programme" | "projekte" | "kostentraeger" | "epics"
                )
              }
            >
              <InnerTabsList>
                <InnerTabsTrigger value="programme">
                  Programme ({data.programme.length})
                </InnerTabsTrigger>
                <InnerTabsTrigger value="projekte">
                  Projekte ({data.projekte.length})
                </InnerTabsTrigger>
                <InnerTabsTrigger value="kostentraeger">
                  Kostenträger ({data.kostentraeger.length})
                </InnerTabsTrigger>
                <InnerTabsTrigger value="epics">
                  Epics ({data.epics.length})
                </InnerTabsTrigger>
              </InnerTabsList>

              <InnerTabsContent value="programme">
                <BudgetSheetTable
                  rows={data.programme.map((r) => ({
                    key: r.programm,
                    keyName: r.programmName,
                    elFl: r.elFl,
                    budgetTotal: r.budgetTotal,
                    budgetByYear: r.budgetByYear,
                    approvedTotal: r.approvedTotal,
                    approvedByYear: r.approvedByYear,
                  }))}
                  keyHeader="Programm"
                  years={data.years}
                  formatCell={formatCell}
                />
              </InnerTabsContent>

              <InnerTabsContent value="projekte">
                <BudgetSheetTable
                  rows={data.projekte.map((r) => ({
                    programm: r.programm,
                    programmName: r.programmName,
                    key: r.projekt,
                    keyName: r.projektName,
                    elFl: r.elFl,
                    budgetTotal: r.budgetTotal,
                    budgetByYear: r.budgetByYear,
                    approvedTotal: r.approvedTotal,
                    approvedByYear: r.approvedByYear,
                    rowYears: r.years,
                  }))}
                  keyHeader="Projekt"
                  showProgram
                  years={Array.from(
                    new Set<number>(data.projekte.flatMap((r) => r.years))
                  ).sort((a, b) => a - b)}
                  formatCell={formatCell}
                />
              </InnerTabsContent>

              <InnerTabsContent value="kostentraeger">
                <KostentraegerTable
                  rows={data.kostentraeger}
                  formatCell={formatCell}
                  formatDateCell={formatDateCell}
                />
              </InnerTabsContent>

              <InnerTabsContent value="epics">
                <EpicsTable
                  rows={data.epics}
                  formatCell={formatCell}
                  formatDateCell={formatDateCell}
                />
              </InnerTabsContent>
            </InnerTabs>
          </CardContent>
        </Card>
      )}

      {/* Documentation */}
      <Card className="glass-effect">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Info className="w-5 h-5" />
            Dokumentation
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-gray-700">
          <p>
            Der Budget-Daten-Dump enthält alle Budgetdaten aus dem System,
            aufgeteilt in vier Register:
          </p>
          <ul className="list-disc list-inside space-y-2">
            <li>
              <strong>Programme:</strong> Programmkürzel und Programmname,
              Programmbudget pro Eigenleistung / Fremdleistung mit Total und
              Jahresscheiben. Die Jahresspalten richten sich nach der
              Programmlaufzeit. Zusätzlich für jeden Block das freigegebene
              Budget.
            </li>
            <li>
              <strong>Projekte:</strong> Programmkürzel, Programmname,
              Projektkürzel und Projektname, Projektbudget pro Eigenleistung /
              Fremdleistung mit Total und Jahresscheiben. Die Jahresspalten
              richten sich pro Projekt nach der Laufzeit des zugehörigen
              Programms – Zellen für Jahre ausserhalb dieser Laufzeit bleiben
              leer. Zusätzlich für jeden Block das freigegebene Budget.
            </li>
            <li>
              <strong>Kostenträger:</strong> Programmkürzel, Programmname,
              Projektkürzel, Projektname, Name, Typ, Budget, Status, Start,
              Ende (im Format TT.MM.JJJJ), Owner (ohne Personalnummer), Link
              auf Ablage, Dienstleistungsvereinbarung und Beschreibung.
            </li>
            <li>
              <strong>Epics:</strong> Programmkürzel, Programmname,
              Projektkürzel, Projektname, Kostenträger, Jira-ID, Epic Name,
              Typ, Budget, Points, Status, Start, Ende (im Format
              TT.MM.JJJJ), Owner (ohne Personalnummer), Jira-Link, PSP-Element,
              Kostenrechnungskreis und Beschreibung.
            </li>
          </ul>
          <p className="text-xs text-gray-500">
            Die Werte werden direkt aus den Stammdaten der Konfiguration
            gelesen (Budgets, Kostenträger, Epics). Der Filter bezieht sich
            ausschliesslich auf das Programm.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Sub-components: Preview tables
// ─────────────────────────────────────────────────────────────────────────────

interface BudgetSheetTableRow {
  /** Optional leading program columns (shown when `showProgram` is set). */
  programm?: string;
  programmName?: string;
  key: string;
  keyName: string;
  elFl: "Eigenleistungen" | "Fremdleistungen" | "Total";
  budgetTotal: number | null;
  budgetByYear: Record<number, number | null>;
  approvedTotal: number | null;
  approvedByYear: Record<number, number | null>;
  /** Optional per-row years. Cells for years outside this list stay empty. */
  rowYears?: number[];
}

function BudgetSheetTable({
  rows,
  keyHeader,
  years,
  formatCell,
  showProgram = false,
}: {
  rows: BudgetSheetTableRow[];
  keyHeader: string;
  years: number[];
  formatCell: (v: string | number | null | undefined) => string;
  /** When true, render leading Programm Kürzel / Programm Name columns. */
  showProgram?: boolean;
}) {
  if (rows.length === 0) {
    return (
      <div className="p-6 text-center text-sm text-gray-500">
        Keine Daten vorhanden
      </div>
    );
  }
  return (
    <div
      className="overflow-auto border border-gray-200 rounded-md mt-4"
      style={{ maxHeight: "550px" }}
    >
      <table className="w-full caption-bottom text-xs">
        <thead className="sticky top-0 z-10 bg-muted">
          <tr>
            {showProgram && (
              <>
                <th
                  rowSpan={2}
                  className="h-10 px-3 text-left align-middle font-medium text-muted-foreground border-b border-r bg-muted whitespace-nowrap"
                >
                  Programm Kürzel
                </th>
                <th
                  rowSpan={2}
                  className="h-10 px-3 text-left align-middle font-medium text-muted-foreground border-b border-r bg-muted whitespace-nowrap"
                >
                  Programm Name
                </th>
              </>
            )}
            <th
              rowSpan={2}
              className="h-10 px-3 text-left align-middle font-medium text-muted-foreground border-b border-r bg-muted whitespace-nowrap"
            >
              {keyHeader}
            </th>
            <th
              rowSpan={2}
              className="h-10 px-3 text-left align-middle font-medium text-muted-foreground border-b border-r bg-muted whitespace-nowrap"
            >
              EL / FL
            </th>
            <th
              colSpan={years.length + 1}
              className="h-8 px-3 text-center font-medium text-muted-foreground border-b border-r bg-muted whitespace-nowrap"
            >
              Budget
            </th>
            <th
              colSpan={years.length + 1}
              className="h-8 px-3 text-center font-medium text-muted-foreground border-b bg-muted whitespace-nowrap"
            >
              Freigegebenes Budget
            </th>
          </tr>
          <tr>
            <th className="h-8 px-3 text-right font-medium text-muted-foreground border-b bg-muted whitespace-nowrap">
              Total
            </th>
            {years.map((y) => (
              <th
                key={`b-${y}`}
                className="h-8 px-3 text-right font-medium text-muted-foreground border-b bg-muted whitespace-nowrap"
              >
                {y}
              </th>
            ))}
            <th className="h-8 px-3 text-right font-medium text-muted-foreground border-b border-l bg-muted whitespace-nowrap">
              Total
            </th>
            {years.map((y) => (
              <th
                key={`a-${y}`}
                className="h-8 px-3 text-right font-medium text-muted-foreground border-b bg-muted whitespace-nowrap"
              >
                {y}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => {
            const isTotal = row.elFl === "Total";
            const rowYearSet = row.rowYears
              ? new Set<number>(row.rowYears)
              : null;
            const includes = (y: number): boolean =>
              rowYearSet === null || rowYearSet.has(y);
            return (
              <tr
                key={`${row.key}-${row.elFl}-${idx}`}
                className={
                  isTotal
                    ? "bg-slate-100 font-medium border-b"
                    : idx % 2 === 0
                      ? "bg-white border-b"
                      : "bg-slate-50/50 border-b"
                }
              >
                {showProgram && (
                  <>
                    <td className="px-3 py-1.5 border-r whitespace-nowrap">
                      {formatCell(row.programm)}
                    </td>
                    <td className="px-3 py-1.5 border-r whitespace-nowrap">
                      {formatCell(row.programmName)}
                    </td>
                  </>
                )}
                <td className="px-3 py-1.5 border-r whitespace-nowrap">
                  <div className="font-medium">{row.key}</div>
                  <div className="text-[10px] text-gray-500">
                    {row.keyName}
                  </div>
                </td>
                <td className="px-3 py-1.5 border-r whitespace-nowrap">
                  {row.elFl}
                </td>
                <td className="px-3 py-1.5 text-right whitespace-nowrap">
                  {formatCell(row.budgetTotal)}
                </td>
                {years.map((y) => (
                  <td
                    key={`b-${y}`}
                    className="px-3 py-1.5 text-right whitespace-nowrap"
                  >
                    {includes(y) ? formatCell(row.budgetByYear[y]) : ""}
                  </td>
                ))}
                <td className="px-3 py-1.5 text-right border-l whitespace-nowrap">
                  {formatCell(row.approvedTotal)}
                </td>
                {years.map((y) => (
                  <td
                    key={`a-${y}`}
                    className="px-3 py-1.5 text-right whitespace-nowrap"
                  >
                    {includes(y) ? formatCell(row.approvedByYear[y]) : ""}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function KostentraegerTable({
  rows,
  formatCell,
  formatDateCell,
}: {
  rows: import("@/lib/budget-dump-types").BudgetKostentraegerRow[];
  formatCell: (v: string | number | null | undefined) => string;
  formatDateCell: (v: string | null | undefined) => string;
}) {
  if (rows.length === 0) {
    return (
      <div className="p-6 text-center text-sm text-gray-500">
        Keine Daten vorhanden
      </div>
    );
  }
  const headers = [
    "Programm Kürzel",
    "Programm Name",
    "Projekt Kürzel",
    "Projekt Name",
    "Kostenträger-Name",
    "Kostenträgertyp",
    "Budget",
    "Status",
    "Start",
    "Ende",
    "Owner",
    "Link auf Ablage",
    "Dienstleistungsvereinbarung",
    "Beschreibung",
  ];
  return (
    <div
      className="overflow-auto border border-gray-200 rounded-md mt-4"
      style={{ maxHeight: "550px" }}
    >
      <table className="w-full caption-bottom text-xs">
        <thead className="sticky top-0 z-10 bg-muted">
          <tr>
            {headers.map((h) => (
              <th
                key={h}
                className="h-9 px-3 text-left align-middle font-medium text-muted-foreground border-b bg-muted whitespace-nowrap"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => (
            <tr
              key={`${row.name}-${idx}`}
              className={
                idx % 2 === 0
                  ? "bg-white border-b"
                  : "bg-slate-50/50 border-b"
              }
            >
              <td className="px-3 py-1.5 whitespace-nowrap">
                {formatCell(row.programm)}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap">
                {formatCell(row.programmName)}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap">
                {formatCell(row.projektKuerzel)}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap">
                {formatCell(row.projektName)}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap font-medium">
                {row.name}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap">{row.typ}</td>
              <td className="px-3 py-1.5 whitespace-nowrap text-right">
                {formatCell(row.budget)}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap">{row.status}</td>
              <td className="px-3 py-1.5 whitespace-nowrap">
                {formatDateCell(row.start)}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap">
                {formatDateCell(row.ende)}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap">
                {formatCell(row.owner)}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap max-w-[200px] truncate">
                {row.link ? (
                  <a
                    href={row.link}
                    target="_blank"
                    rel="noreferrer"
                    className="text-blue-600 hover:underline"
                  >
                    {row.link}
                  </a>
                ) : (
                  "-"
                )}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap">
                {formatCell(row.dienstleistungsvereinbarung)}
              </td>
              <td className="px-3 py-1.5 max-w-[300px] truncate">
                {formatCell(row.beschreibung)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EpicsTable({
  rows,
  formatCell,
  formatDateCell,
}: {
  rows: import("@/lib/budget-dump-types").BudgetEpicRow[];
  formatCell: (v: string | number | null | undefined) => string;
  formatDateCell: (v: string | null | undefined) => string;
}) {
  if (rows.length === 0) {
    return (
      <div className="p-6 text-center text-sm text-gray-500">
        Keine Daten vorhanden
      </div>
    );
  }
  const headers = [
    "Programm Kürzel",
    "Programm Name",
    "Projekt Kürzel",
    "Projekt Name",
    "Kostenträger",
    "Jira-ID",
    "Epic Name",
    "Typ",
    "Budget",
    "Points",
    "Status",
    "Start",
    "Ende",
    "Owner",
    "Jira-Link",
    "PSP-Element",
    "Kostenrechnungskreis",
    "Beschreibung",
  ];
  return (
    <div
      className="overflow-auto border border-gray-200 rounded-md mt-4"
      style={{ maxHeight: "550px" }}
    >
      <table className="w-full caption-bottom text-xs">
        <thead className="sticky top-0 z-10 bg-muted">
          <tr>
            {headers.map((h) => (
              <th
                key={h}
                className="h-9 px-3 text-left align-middle font-medium text-muted-foreground border-b bg-muted whitespace-nowrap"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => (
            <tr
              key={`${row.name}-${idx}`}
              className={
                idx % 2 === 0
                  ? "bg-white border-b"
                  : "bg-slate-50/50 border-b"
              }
            >
              <td className="px-3 py-1.5 whitespace-nowrap">
                {formatCell(row.programm)}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap">
                {formatCell(row.programmName)}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap">
                {formatCell(row.projektKuerzel)}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap">
                {formatCell(row.projektName)}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap">
                {formatCell(row.kostentraeger)}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap">
                {formatCell(row.jiraId)}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap font-medium max-w-[260px] truncate">
                {row.name}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap">{row.typ}</td>
              <td className="px-3 py-1.5 whitespace-nowrap text-right">
                {formatCell(row.budget)}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap text-right">
                {formatCell(row.points)}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap">{row.status}</td>
              <td className="px-3 py-1.5 whitespace-nowrap">
                {formatDateCell(row.start)}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap">
                {formatDateCell(row.ende)}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap">
                {formatCell(row.owner)}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap max-w-[200px] truncate">
                {row.jiraLink ? (
                  <a
                    href={row.jiraLink}
                    target="_blank"
                    rel="noreferrer"
                    className="text-blue-600 hover:underline"
                  >
                    {row.jiraLink}
                  </a>
                ) : (
                  "-"
                )}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap">
                {formatCell(row.pspElement)}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap">
                {formatCell(row.kostenrechnungskreis)}
              </td>
              <td className="px-3 py-1.5 max-w-[300px] truncate">
                {formatCell(row.beschreibung)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
