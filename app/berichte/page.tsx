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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  BarChart3,
  Database,
  FileSpreadsheet,
  RefreshCw,
  Info,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Check,
  ChevronsUpDown,
  Loader2,
} from "lucide-react";
import { fetchAPI } from "@/lib/api";
import {
  ProgramDTO,
  ProjectDTO,
  ProgramDTOArraySchema,
  ProjectDTOArraySchema,
} from "@/lib/types";
import { format } from "date-fns";
import { de } from "date-fns/locale";
import {
  DataDumpRow,
  PaginatedDataDumpResponse,
  DUMP_COLUMN_ORDER,
  DUMP_COLUMN_HEADERS,
  FIELD_DESCRIPTIONS,
  DATA_SOURCES,
} from "@/lib/data-dump-types";

export default function BerichtePage() {
  const [programs, setPrograms] = useState<ProgramDTO[]>([]);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);

  // Data Dump State
  const [dumpData, setDumpData] = useState<DataDumpRow[]>([]);
  const [dumpLoading, setDumpLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [dumpError, setDumpError] = useState<string | null>(null);
  const [dumpMeta, setDumpMeta] = useState<PaginatedDataDumpResponse["meta"] | null>(null);

  // Multi-Program Selection State
  const [selectedProgramIds, setSelectedProgramIds] = useState<string[]>([]);
  const [programPopoverOpen, setProgramPopoverOpen] = useState(false);

  // Other Filter State
  const [selectedProject, setSelectedProject] = useState<string>("");
  const [dumpPlanungsversion, setDumpPlanungsversion] = useState<string>("all");
  const [dumpKostentyp, setDumpKostentyp] = useState<string>("all");
  const [dumpYearFrom, setDumpYearFrom] = useState<string>("");
  const [dumpYearTo, setDumpYearTo] = useState<string>("");

  // Server-side Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize] = useState(50);
  const [totalRows, setTotalRows] = useState(0);
  const [totalPages, setTotalPages] = useState(0);

  // Abort controller for cancelling in-flight requests
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [programsData, projectsData] = await Promise.all([
        fetchAPI<ProgramDTO[]>("/api/programs", ProgramDTOArraySchema),
        fetchAPI<ProjectDTO[]>("/api/projects", ProjectDTOArraySchema),
      ]);

      const activePrograms = programsData.filter(
        (p) =>
          p.is_active !== false &&
          (p.status === "planning" || p.status === "active")
      );
      const activeProjects = projectsData.filter((p) => p.is_active !== false);

      setPrograms(activePrograms);
      setProjects(activeProjects);

      // Select all programs by default
      if (activePrograms.length > 0) {
        setSelectedProgramIds(
          activePrograms
            .map((p) => p.id)
            .filter((id): id is string => id !== undefined)
        );
      }
    } catch (error) {
      console.error("Fehler beim Laden der Daten:", error);
    }
  };

  // Toggle a single program in the selection
  const toggleProgram = (programId: string) => {
    setSelectedProgramIds((prev) => {
      if (prev.includes(programId)) {
        return prev.filter((id) => id !== programId);
      }
      return [...prev, programId];
    });
  };

  // Select/deselect all programs
  const toggleAllPrograms = () => {
    if (selectedProgramIds.length === programs.length) {
      setSelectedProgramIds([]);
    } else {
      setSelectedProgramIds(
        programs
          .map((p) => p.id)
          .filter((id): id is string => id !== undefined)
      );
    }
  };

  const isAllProgramsSelected =
    programs.length > 0 && selectedProgramIds.length === programs.length;

  // Display label for selected programs
  const programSelectionLabel = (): string => {
    if (selectedProgramIds.length === 0) return "Keine Auswahl";
    if (selectedProgramIds.length === programs.length) return "Alle Programme";
    if (selectedProgramIds.length === 1) {
      const prog = programs.find((p) => p.id === selectedProgramIds[0]);
      return prog?.name ?? "1 Programm";
    }
    return `${selectedProgramIds.length} Programme`;
  };

  // Filter projects based on selected programs
  const filteredProjects = projects.filter((p) =>
    selectedProgramIds.length > 0
      ? selectedProgramIds.includes(p.program_id)
      : true
  );

  // Build programId parameter for the API
  const buildProgramIdParam = useCallback((): string => {
    if (selectedProgramIds.length === programs.length && programs.length > 0) {
      return "__all__";
    }
    return selectedProgramIds.join(",");
  }, [selectedProgramIds, programs.length]);

  const loadDataDump = useCallback(
    async (requestedPage = 1) => {
      if (selectedProgramIds.length === 0) return;

      // Cancel any in-flight request
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setDumpLoading(true);
      setDumpError(null);

      try {
        const params = new URLSearchParams({
          programId: buildProgramIdParam(),
          page: requestedPage.toString(),
          pageSize: pageSize.toString(),
        });

        if (selectedProject && selectedProject !== "__all__") {
          params.append("projectId", selectedProject);
        }
        if (dumpPlanungsversion !== "all") {
          params.append("planungsversion", dumpPlanungsversion);
        }
        if (dumpKostentyp !== "all") {
          params.append("kostentyp", dumpKostentyp);
        }
        if (dumpYearFrom) {
          params.append("yearFrom", dumpYearFrom);
        }
        if (dumpYearTo) {
          params.append("yearTo", dumpYearTo);
        }

        const response = await fetch(
          `/api/reports/data-dump?${params.toString()}`,
          { signal: controller.signal }
        );
        const data: PaginatedDataDumpResponse = await response.json();

        if (data.success) {
          setDumpData(data.data);
          setDumpMeta(data.meta);
          setCurrentPage(data.meta.page);
          setTotalRows(data.meta.totalRows);
          setTotalPages(data.meta.totalPages);
        } else {
          setDumpError(data.error || "Unbekannter Fehler");
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setDumpError(
          error instanceof Error ? error.message : "Fehler beim Laden"
        );
      }

      setDumpLoading(false);
    },
    [
      selectedProgramIds,
      buildProgramIdParam,
      selectedProject,
      dumpPlanungsversion,
      dumpKostentyp,
      dumpYearFrom,
      dumpYearTo,
      pageSize,
    ]
  );

  // Navigate to a specific page (server-side)
  const goToPage = useCallback(
    (page: number) => {
      const clampedPage = Math.max(1, Math.min(page, totalPages));
      loadDataDump(clampedPage);
    },
    [loadDataDump, totalPages]
  );

  const downloadDataDump = async (formatType: "xlsx") => {
    if (selectedProgramIds.length === 0) return;

    setExportLoading(true);

    try {
      const params = new URLSearchParams({
        programId: buildProgramIdParam(),
        format: formatType,
      });

      if (selectedProject && selectedProject !== "__all__") {
        params.append("projectId", selectedProject);
      }
      if (dumpPlanungsversion !== "all") {
        params.append("planungsversion", dumpPlanungsversion);
      }
      if (dumpKostentyp !== "all") {
        params.append("kostentyp", dumpKostentyp);
      }
      if (dumpYearFrom) params.append("yearFrom", dumpYearFrom);
      if (dumpYearTo) params.append("yearTo", dumpYearTo);

      window.open(
        `/api/reports/data-dump?${params.toString()}`,
        "_blank"
      );
    } finally {
      setTimeout(() => setExportLoading(false), 2000);
    }
  };

  const formatCellValue = (
    value: string | number | null | undefined
  ): string => {
    if (value === null || value === undefined) return "-";
    if (typeof value === "number") {
      if (Number.isInteger(value)) return value.toString();
      return value.toLocaleString("de-CH", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    }
    return value;
  };

  const formatNumber = (n: number): string => {
    return n.toLocaleString("de-CH");
  };

  return (
    <div className="min-h-screen gradient-bg p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 mb-2 flex items-center gap-2">
              <BarChart3 className="w-8 h-8" />
              Berichte
            </h1>
            <p className="text-gray-600">
              Rohdatenexport für Pivot-Auswertungen und BI-Tools
            </p>
          </div>
        </div>

        {/* Export Settings */}
        <Card className="glass-effect">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5" />
              Export-Einstellungen
            </CardTitle>
            <CardDescription>
              Die Struktur entspricht dem Standard-KPFS-Datenformat mit 32
              Spalten. Wählen Sie einzelne oder alle Programme aus.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid md:grid-cols-3 lg:grid-cols-6 gap-4">
              {/* Multi-Program Selector */}
              <div className="space-y-2">
                <Label>
                  Programme *{" "}
                  <span className="text-xs text-gray-500">
                    ({selectedProgramIds.length}/{programs.length})
                  </span>
                </Label>
                <Popover
                  open={programPopoverOpen}
                  onOpenChange={setProgramPopoverOpen}
                >
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      aria-expanded={programPopoverOpen}
                      className="w-full justify-between text-left font-normal h-9"
                    >
                      <span className="truncate">
                        {programSelectionLabel()}
                      </span>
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

              <div className="space-y-2">
                <Label>Projekt</Label>
                <Select
                  value={selectedProject}
                  onValueChange={setSelectedProject}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Alle" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">Alle Projekte</SelectItem>
                    {filteredProjects.map((project) => (
                      <SelectItem key={project.id} value={project.id!}>
                        {project.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Planungsversion</Label>
                <Select
                  value={dumpPlanungsversion}
                  onValueChange={setDumpPlanungsversion}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Alle</SelectItem>
                    <SelectItem value="Basisplanung">Basisplanung</SelectItem>
                    <SelectItem value="Forecast">Forecast</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Kostentyp</Label>
                <Select
                  value={dumpKostentyp}
                  onValueChange={setDumpKostentyp}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Alle</SelectItem>
                    <SelectItem value="Personal">Personal</SelectItem>
                    <SelectItem value="Sachmittel">Sachmittel</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Jahr von</Label>
                <Input
                  type="number"
                  placeholder="z.B. 2024"
                  value={dumpYearFrom}
                  onChange={(e) => setDumpYearFrom(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label>Jahr bis</Label>
                <Input
                  type="number"
                  placeholder="z.B. 2026"
                  value={dumpYearTo}
                  onChange={(e) => setDumpYearTo(e.target.value)}
                />
              </div>
            </div>

            <div className="flex gap-4 pt-2">
              <Button
                onClick={() => loadDataDump(1)}
                disabled={selectedProgramIds.length === 0 || dumpLoading}
              >
                {dumpLoading ? (
                  <RefreshCw className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Database className="w-4 h-4 mr-2" />
                )}
                Daten laden
              </Button>
              <Button
                variant="outline"
                onClick={() => downloadDataDump("xlsx")}
                disabled={
                  selectedProgramIds.length === 0 ||
                  totalRows === 0 ||
                  exportLoading
                }
              >
                {exportLoading ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-4 h-4 mr-2" />
                )}
                Als XLSX exportieren
                {totalRows > 0 && (
                  <span className="ml-1 text-xs text-gray-500">
                    ({formatNumber(totalRows)} Zeilen)
                  </span>
                )}
              </Button>
            </div>

            {dumpError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
                {dumpError}
              </div>
            )}

            {dumpMeta && (
              <div className="p-3 bg-green-50 border border-green-200 rounded-lg">
                <div className="flex items-center justify-between">
                  <div className="text-sm text-green-700">
                    <strong>{formatNumber(dumpMeta.totalRows)}</strong>{" "}
                    Datensätze geladen
                    {dumpMeta.programName && (
                      <span> • Programm: {dumpMeta.programName}</span>
                    )}
                    {dumpMeta.projectName && (
                      <span> • Projekt: {dumpMeta.projectName}</span>
                    )}
                  </div>
                  <div className="text-xs text-green-600">
                    Generiert:{" "}
                    {format(
                      new Date(dumpMeta.generatedAt),
                      "dd.MM.yyyy HH:mm",
                      { locale: de }
                    )}
                  </div>
                </div>
                {dumpMeta.totalRows > 1000 && (
                  <div className="mt-1 text-xs text-green-600">
                    Vorschau zeigt Seite {dumpMeta.page} von{" "}
                    {formatNumber(dumpMeta.totalPages)} (je {dumpMeta.pageSize}{" "}
                    Zeilen). Der XLSX-Export enthält alle{" "}
                    {formatNumber(dumpMeta.totalRows)} Zeilen.
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Data Table with Server-side Pagination */}
        {dumpData.length > 0 && (
          <Card className="glass-effect">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-lg">
                  Datenvorschau
                  <span className="ml-2 text-sm font-normal text-gray-500">
                    (Zeilen{" "}
                    {formatNumber((currentPage - 1) * pageSize + 1)}–
                    {formatNumber(
                      Math.min(currentPage * pageSize, totalRows)
                    )}{" "}
                    von {formatNumber(totalRows)})
                  </span>
                </CardTitle>
                <div className="flex items-center gap-1">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => goToPage(1)}
                    disabled={currentPage === 1 || dumpLoading}
                    title="Erste Seite"
                  >
                    <ChevronsLeft className="w-4 h-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => goToPage(currentPage - 1)}
                    disabled={currentPage === 1 || dumpLoading}
                    title="Vorherige Seite"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </Button>
                  <span className="text-sm px-2 min-w-[100px] text-center">
                    {dumpLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin inline" />
                    ) : (
                      <>
                        Seite {currentPage} von {formatNumber(totalPages)}
                      </>
                    )}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => goToPage(currentPage + 1)}
                    disabled={currentPage === totalPages || dumpLoading}
                    title="Nächste Seite"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => goToPage(totalPages)}
                    disabled={currentPage === totalPages || dumpLoading}
                    title="Letzte Seite"
                  >
                    <ChevronsRight className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      {DUMP_COLUMN_ORDER.slice(0, 15).map((col) => (
                        <TableHead
                          key={col}
                          className="whitespace-nowrap text-xs"
                        >
                          {DUMP_COLUMN_HEADERS[col]}
                        </TableHead>
                      ))}
                      <TableHead className="text-xs">...</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {dumpData.map((row, index) => (
                      <TableRow key={index}>
                        {DUMP_COLUMN_ORDER.slice(0, 15).map((col) => (
                          <TableCell
                            key={col}
                            className="whitespace-nowrap text-xs"
                          >
                            {col === "kostentyp" ? (
                              <Badge
                                variant={
                                  row[col] === "Personal"
                                    ? "default"
                                    : "secondary"
                                }
                                className="text-xs"
                              >
                                {row[col]}
                              </Badge>
                            ) : col === "planungsversion" ? (
                              <Badge
                                variant={
                                  row[col] === "Forecast"
                                    ? "outline"
                                    : "secondary"
                                }
                                className="text-xs"
                              >
                                {row[col]}
                              </Badge>
                            ) : (
                              formatCellValue(row[col])
                            )}
                          </TableCell>
                        ))}
                        <TableCell className="text-xs text-gray-400">
                          +{DUMP_COLUMN_ORDER.length - 15} Spalten
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Documentation Section */}
        <Card className="glass-effect">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Info className="w-5 h-5" />
              Dokumentation
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div>
              <h4 className="font-medium mb-3">Spaltenstruktur (32 Spalten)</h4>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Feld</TableHead>
                      <TableHead>Spalte</TableHead>
                      <TableHead>Datentyp</TableHead>
                      <TableHead>Beschreibung</TableHead>
                      <TableHead>Datenquelle</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {FIELD_DESCRIPTIONS.map((field) => (
                      <TableRow key={field.field}>
                        <TableCell className="font-mono text-xs">
                          {field.field}
                        </TableCell>
                        <TableCell className="text-sm">
                          {field.columnName}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-xs">
                            {field.dataType}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm">
                          {field.description}
                        </TableCell>
                        <TableCell className="text-xs text-gray-500">
                          {field.source}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              <div className="p-4 bg-green-50 rounded-lg border border-green-200">
                <h5 className="font-medium text-green-900 mb-2">
                  Personal-Kosten (grüne Felder)
                </h5>
                <p className="text-sm text-green-700 mb-3">
                  {DATA_SOURCES.personal.description}
                </p>
                <ul className="text-xs text-green-600 space-y-1">
                  {DATA_SOURCES.personal.tables.map((table, i) => (
                    <li key={i}>• {table}</li>
                  ))}
                </ul>
                <div className="mt-3 pt-3 border-t border-green-200">
                  <p className="text-xs text-green-700">
                    <strong>Felder:</strong> Name, Personalnummer, Anstellung,
                    EL/FL, Rolle, Einsatzprofil, Kostenstelle, Stunden,
                    Kostensatz
                  </p>
                </div>
              </div>
              <div className="p-4 bg-blue-50 rounded-lg border border-blue-200">
                <h5 className="font-medium text-blue-900 mb-2">
                  Sachmittel-Kosten (blaue Felder)
                </h5>
                <p className="text-sm text-blue-700 mb-3">
                  {DATA_SOURCES.sachmittel.description}
                </p>
                <ul className="text-xs text-blue-600 space-y-1">
                  {DATA_SOURCES.sachmittel.tables.map((table, i) => (
                    <li key={i}>• {table}</li>
                  ))}
                </ul>
                <div className="mt-3 pt-3 border-t border-blue-200">
                  <p className="text-xs text-blue-700">
                    <strong>Felder:</strong> Name/Thema, Kostentyp, Kostenart,
                    Lieferant, Kostenträger, Epic, PSP, Sachmittelstatus
                  </p>
                </div>
              </div>
            </div>

            <div className="p-4 bg-gray-50 rounded-lg border border-gray-200">
              <h5 className="font-medium mb-3">Berechnungslogik</h5>
              <div className="grid md:grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="font-medium text-gray-700">Personal-Kosten:</p>
                  <ul className="text-gray-600 space-y-1">
                    <li>
                      • Stunden (Ist) = Summe der gebuchten ActualHours
                    </li>
                    <li>
                      • Kostensatz = Tarif aus KostenstellenTarif für das Jahr
                    </li>
                    <li>• Kosten = Stunden × Kostensatz</li>
                    <li>
                      • EL/FL = Eigenleistung (intern) / Fremdleistung (extern)
                    </li>
                  </ul>
                </div>
                <div>
                  <p className="font-medium text-gray-700">
                    Sachmittel-Kosten:
                  </p>
                  <ul className="text-gray-600 space-y-1">
                    <li>
                      • Kosten (Plan) = CostPlan.amount bei Status
                      &quot;planned&quot;
                    </li>
                    <li>
                      • Kosten (Ist) = CostPlan.amount bei Status
                      &quot;accrued&quot; oder &quot;invoiced&quot;
                    </li>
                    <li>• Status: Plan → Abgrenzung → Rechnung</li>
                    <li>• Keine Stunden bei Sachmitteln</li>
                  </ul>
                </div>
              </div>
              <div className="mt-4 pt-4 border-t border-gray-200">
                <p className="font-medium text-gray-700 mb-2">
                  Planungsversionen:
                </p>
                <div className="grid md:grid-cols-2 gap-4 text-sm text-gray-600">
                  <div>
                    <strong>Basisplanung:</strong> Ursprünglicher Plan
                    (Baseline), zeigt Planwerte
                  </div>
                  <div>
                    <strong>Forecast:</strong> Aktueller Stand mit Ist-Werten
                    und angepassten Planwerten
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
