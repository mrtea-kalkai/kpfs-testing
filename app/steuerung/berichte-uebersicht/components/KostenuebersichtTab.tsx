"use client";

import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ChevronsUpDown, RefreshCw, FileSpreadsheet, Loader2 } from "lucide-react";
import { fetchAPI } from "@/lib/api";
import {
  ProgramDTO,
  ProgramDTOArraySchema,
  ProjectDTO,
  ProjectDTOArraySchema,
  BaselineDTO,
  BaselineDTOArraySchema,
} from "@/lib/types";
import { usePermissions } from "@/hooks/use-permissions";
import { format } from "date-fns";
import { de } from "date-fns/locale";
import {
  KostenuebersichtData,
  KostenRowKey,
  KostenBlock,
  DeltaReference,
  KostenInterval,
  KostenPeriodMode,
  KOSTEN_ROW_LABELS,
  INTERN_LABEL,
  EXTERN_LABEL,
} from "@/lib/kostenuebersicht-types";
import {
  getKostenuebersichtFilters,
  setKostenuebersichtFilters,
} from "@/lib/session-filters";
import {
  readKostenCache,
  writeKostenCache,
} from "@/lib/kostenuebersicht-cache";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";

// The user-toggleable elements (in table order). Forecast is always shown.
const TOGGLE_ELEMENTS: { key: KostenRowKey; label: string }[] = [
  { key: "budget", label: "Budget" },
  { key: "freigegebenes_budget", label: "Freig. Budget" },
  { key: "basisplanung", label: "Basisplanung" },
  { key: "istkosten", label: "Istkosten" },
  { key: "plankosten", label: "Plankosten" },
  { key: "delta", label: "Delta" },
];

// Full table order including Forecast (always rendered).
const ROW_ORDER: KostenRowKey[] = [
  "budget",
  "freigegebenes_budget",
  "basisplanung",
  "istkosten",
  "plankosten",
  "forecast",
  "delta",
];

// Chart line colours (mirrors the reference screenshot).
// Ist/Plan are handled specially (Ist up to Stichtag, Plan continues after),
// so they are NOT part of this generic list.
const CHART_LINES: {
  key: KostenRowKey;
  label: string;
  color: string;
}[] = [
  { key: "budget", label: "Budget", color: "#6b7280" },
  { key: "freigegebenes_budget", label: "Freigegebenes Budget", color: "#c0c4cc" },
  { key: "basisplanung", label: "Basisplanung", color: "#3b82f6" },
];

const IST_COLOR = "#22c55e";
const PLAN_COLOR = "#eab308";

function fmtNumber(n: number): string {
  return (Math.round(n * 10) / 10).toLocaleString("de-CH", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

function sumRecord(rec: Record<string, number>, keys: string[]): number {
  return keys.reduce((acc, k) => acc + (rec[k] ?? 0), 0);
}

export default function KostenuebersichtTab() {
  const { isProgramLocked, assignedProgramId } = usePermissions();

  // ── Filter state ────────────────────────────────────────────────────────
  const [programs, setPrograms] = useState<ProgramDTO[]>([]);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [selectedProgramId, setSelectedProgramId] = useState<string>("");
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
  const [projectPopoverOpen, setProjectPopoverOpen] = useState(false);

  const [periodMode, setPeriodMode] = useState<KostenPeriodMode>("total");
  const [interval, setInterval] = useState<KostenInterval>("year");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");

  const [deltaReference, setDeltaReference] = useState<DeltaReference>("budget");

  const [baselines, setBaselines] = useState<BaselineDTO[]>([]);
  const [selectedBaselineId, setSelectedBaselineId] = useState<string>("active");

  const [selectedElements, setSelectedElements] = useState<Set<KostenRowKey>>(
    new Set(TOGGLE_ELEMENTS.map((e) => e.key)),
  );

  // Whether the initial hydration from sessionStorage has completed.
  const hydratedRef = useRef(false);

  // ── Data state ──────────────────────────────────────────────────────────
  const [data, setData] = useState<KostenuebersichtData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);
  const [exportLoading, setExportLoading] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  // ── Load programs + projects (+ hydrate filters from session) ────────────
  useEffect(() => {
    const load = async () => {
      try {
        const [progData, projData] = await Promise.all([
          fetchAPI<ProgramDTO[]>("/api/programs", ProgramDTOArraySchema),
          fetchAPI<ProjectDTO[]>("/api/projects", ProjectDTOArraySchema),
        ]);
        const filteredProgs = progData
          .filter((p) => p.is_active !== false)
          .filter((p) =>
            isProgramLocked && assignedProgramId
              ? p.id === assignedProgramId
              : true,
          );
        setPrograms(filteredProgs);
        setProjects(projData.filter((p) => p.is_active !== false));

        // Hydrate from session (once). Falls back to the first program.
        const saved = getKostenuebersichtFilters();
        const validProgramIds = new Set(
          filteredProgs.map((p) => p.id).filter((id): id is string => Boolean(id)),
        );
        const initialProgram =
          saved.programId && validProgramIds.has(saved.programId)
            ? saved.programId
            : filteredProgs[0]?.id ?? "";
        setSelectedProgramId(initialProgram);
        if (saved.projectIds) setSelectedProjectIds(saved.projectIds);
        if (saved.periodMode) setPeriodMode(saved.periodMode);
        if (saved.interval) setInterval(saved.interval);
        if (saved.dateFrom) setDateFrom(saved.dateFrom);
        if (saved.dateTo) setDateTo(saved.dateTo);
        if (saved.deltaReference) setDeltaReference(saved.deltaReference);
        if (saved.baselineId) setSelectedBaselineId(saved.baselineId);
        if (saved.selectedElements) {
          setSelectedElements(new Set(saved.selectedElements as KostenRowKey[]));
        }
        hydratedRef.current = true;
      } catch (e) {
        console.error("Fehler beim Laden der Stammdaten:", e);
        hydratedRef.current = true;
      }
    };
    load();
  }, [isProgramLocked, assignedProgramId]);

  // Persist filters to session whenever they change (after hydration).
  useEffect(() => {
    if (!hydratedRef.current) return;
    setKostenuebersichtFilters({
      programId: selectedProgramId,
      projectIds: selectedProjectIds,
      periodMode,
      interval,
      dateFrom,
      dateTo,
      deltaReference,
      baselineId: selectedBaselineId,
      selectedElements: [...selectedElements],
    });
  }, [
    selectedProgramId,
    selectedProjectIds,
    periodMode,
    interval,
    dateFrom,
    dateTo,
    deltaReference,
    selectedBaselineId,
    selectedElements,
  ]);

  // Projects belonging to the currently selected program.
  const availableProjects = useMemo(
    () =>
      projects.filter(
        (p) => p.program_id && p.program_id === selectedProgramId,
      ),
    [projects, selectedProgramId],
  );

  // Prune project selection when programs change.
  useEffect(() => {
    setSelectedProjectIds((prev) =>
      prev.filter((id) => availableProjects.some((p) => p.id === id)),
    );
  }, [availableProjects]);

  // ── Load baselines when exactly one project is selected ──────────────────
  useEffect(() => {
    const loadBaselines = async () => {
      if (selectedProjectIds.length !== 1 || !selectedProgramId) {
        setBaselines([]);
        return;
      }
      try {
        const list = await fetchAPI<BaselineDTO[]>(
          `/api/basisplanungen?program_id=${selectedProgramId}`,
          BaselineDTOArraySchema,
        ).catch(() => [] as BaselineDTO[]);
        const scoped = list.filter(
          (b) => b.is_active && b.project_id === selectedProjectIds[0],
        );
        scoped.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
        setBaselines(scoped);
      } catch (e) {
        console.error("Fehler beim Laden der Basisplanungen:", e);
        setBaselines([]);
      }
    };
    void loadBaselines();
  }, [selectedProjectIds, selectedProgramId]);

  // ── Period presets ───────────────────────────────────────────────────────
  const selectedProgram = useMemo(
    () => programs.find((p) => p.id === selectedProgramId),
    [programs, selectedProgramId],
  );

  // Compute the overall program window (for "Gesamt Dauer").
  const programWindow = useMemo(() => {
    const now = new Date();
    const start = selectedProgram?.start_date
      ? new Date(selectedProgram.start_date)
      : now;
    const end = selectedProgram?.end_date
      ? new Date(selectedProgram.end_date)
      : now;
    return { start, end };
  }, [selectedProgram]);

  // Apply period mode → dateFrom/dateTo + interval constraints.
  useEffect(() => {
    if (periodMode === "total") {
      setDateFrom(format(programWindow.start, "yyyy-MM-dd"));
      setDateTo(format(programWindow.end, "yyyy-MM-dd"));
    } else if (periodMode === "current_year") {
      const y = new Date().getFullYear();
      setDateFrom(`${y}-01-01`);
      setDateTo(`${y}-12-31`);
      // "Jahr" interval only makes sense with Gesamt Dauer.
      if (interval === "year") setInterval("month");
    } else if (periodMode === "custom") {
      // Seed custom dates with the program window if still empty.
      setDateFrom((prev) => prev || format(programWindow.start, "yyyy-MM-dd"));
      setDateTo((prev) => prev || format(programWindow.end, "yyyy-MM-dd"));
      if (interval === "year") setInterval("month");
    }
  }, [periodMode, programWindow]); // eslint-disable-line react-hooks/exhaustive-deps

  // "Jahr" interval is only allowed with "Gesamt Dauer".
  useEffect(() => {
    if (interval === "year" && periodMode !== "total") {
      setInterval("month");
    }
  }, [interval, periodMode]);

  const isDateEditable = periodMode === "custom";

  // ── Load the Kostenübersicht data ────────────────────────────────────────
  // `force` = bypass the localStorage cache (used by "Daten aktualisieren").
  const loadData = useCallback(
    async (force = false) => {
      if (!selectedProgramId) {
        setData(null);
        return;
      }
      const params = new URLSearchParams({
        programId: selectedProgramId,
        interval,
        deltaReference,
      });
      if (selectedProjectIds.length > 0) {
        params.set("projectId", selectedProjectIds.join(","));
      }
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      if (selectedProjectIds.length === 1 && selectedBaselineId !== "active") {
        params.set("baselineIds", selectedBaselineId);
      }
      const cacheKey = params.toString();

      // Try the cache first (unless forced).
      if (!force) {
        const cached = readKostenCache(cacheKey);
        if (cached) {
          setData(cached.data);
          setLastRefresh(new Date(cached.refreshedAt));
          setError(null);
          setLoading(false);
          return;
        }
      }

      if (abortRef.current) abortRef.current.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/reports/kostenuebersicht?${cacheKey}`,
          { signal: controller.signal },
        );
        const json = await res.json();
        if (!json.success) throw new Error(json.error || "Fehler beim Laden");
        const payload = json.data as KostenuebersichtData;
        const refreshedAt = new Date().toISOString();
        setData(payload);
        setLastRefresh(new Date(refreshedAt));
        writeKostenCache(cacheKey, payload, refreshedAt);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setError(e instanceof Error ? e.message : "Fehler beim Laden");
        setData(null);
      } finally {
        setLoading(false);
      }
    },
    [
      selectedProgramId,
      selectedProjectIds,
      interval,
      deltaReference,
      dateFrom,
      dateTo,
      selectedBaselineId,
    ],
  );

  // Auto-load on filter change (uses cache when available).
  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  // ── Export ───────────────────────────────────────────────────────────────
  const handleExport = async () => {
    if (!data) return;
    setExportLoading(true);
    try {
      const res = await fetch("/api/reports/kostenuebersicht/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          data,
          selectedElements: [...selectedElements, "forecast"],
        }),
      });
      if (!res.ok) throw new Error(`Export fehlgeschlagen (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `KPFS_Kostenuebersicht_${format(new Date(), "yyyyMMdd")}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export fehlgeschlagen");
    } finally {
      setExportLoading(false);
    }
  };

  // ── Toggle helpers ────────────────────────────────────────────────────────
  const toggleProject = (id: string) =>
    setSelectedProjectIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  const toggleElement = (key: KostenRowKey) =>
    setSelectedElements((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const projectLabel = () => {
    if (selectedProjectIds.length === 0) return "Alle Projekte";
    if (selectedProjectIds.length === 1)
      return availableProjects.find((p) => p.id === selectedProjectIds[0])?.name ?? "1 Projekt";
    return `${selectedProjectIds.length} Projekte`;
  };
  // ── Derived: column keys + chart data ─────────────────────────────────────
  const columnKeys = data?.columns.map((c) => c.key) ?? [];

  // Which column index the Stichtag falls into (last column whose period is
  // <= Stichtag). Returns -1 if there is no Stichtag or it's before the range.
  const stichtagIndex = useMemo(() => {
    if (!data || !data.meta.stichtag) return data ? data.columns.length - 1 : -1;
    const st = new Date(data.meta.stichtag);
    const stY = st.getUTCFullYear();
    const stM = st.getUTCMonth() + 1;
    let idx = -1;
    data.columns.forEach((col, i) => {
      const colY = col.year;
      const colM = col.month ?? 12; // year interval → treat as December
      if (colY < stY || (colY === stY && colM <= stM)) {
        idx = i;
      }
    });
    return idx;
  }, [data]);

  // Build cumulative chart series.
  //   - budget / freig. budget / basisplanung: simple cumulative lines.
  //   - istkosten: cumulative up to the Stichtag column, null afterwards.
  //   - plankosten: continues AFTER the Stichtag, starting from the Ist
  //     cumulative value at the Stichtag (aggregated). Before/at the Stichtag
  //     it is null so the two lines join seamlessly.
  //   When Ist is hidden, Plan is drawn as its own cumulative line over the
  //   full range; when Plan is hidden, Ist stops at the Stichtag.
  const cumulativeChartData = useMemo(() => {
    if (!data) return [];
    const runningGeneric: Record<string, number> = {};
    for (const l of CHART_LINES) runningGeneric[l.key] = 0;

    const istBlock = data.blocks.istkosten;
    const planBlock = data.blocks.plankosten;

    const showIst = selectedElements.has("istkosten");
    const showPlan = selectedElements.has("plankosten");

    // Cumulative Ist up to (and incl.) the Stichtag column.
    let runningIst = 0;
    // Ist cumulative value AT the Stichtag (used as the Plan continuation base).
    let istAtStichtag = 0;
    data.columns.forEach((col, i) => {
      if (i <= stichtagIndex) {
        runningIst += istBlock.total[col.key] ?? 0;
        if (i === stichtagIndex) istAtStichtag = runningIst;
      }
    });

    let runningPlanAfter = 0;
    let runningPlanFull = 0;

    return data.columns.map((col, i) => {
      const point: Record<string, number | string | null> = { label: col.label };

      // Generic lines.
      for (const l of CHART_LINES) {
        runningGeneric[l.key] += (data.blocks[l.key] as KostenBlock).total[col.key] ?? 0;
        point[l.key] = selectedElements.has(l.key)
          ? Math.round(runningGeneric[l.key])
          : null;
      }

      // Ist line: cumulative up to Stichtag, null afterwards.
      if (showIst) {
        let cIst = 0;
        for (let j = 0; j <= i && j <= stichtagIndex; j++) {
          cIst += istBlock.total[data.columns[j].key] ?? 0;
        }
        point.istkosten = i <= stichtagIndex ? Math.round(cIst) : null;
      } else {
        point.istkosten = null;
      }

      // Plan line.
      if (showPlan && showIst) {
        // Continue after the Stichtag, anchored to the Ist cumulative value.
        if (i < stichtagIndex) {
          point.plankosten = null;
        } else if (i === stichtagIndex) {
          // Anchor point so the lines connect visually.
          point.plankosten = Math.round(istAtStichtag);
        } else {
          runningPlanAfter += planBlock.total[col.key] ?? 0;
          point.plankosten = Math.round(istAtStichtag + runningPlanAfter);
        }
      } else if (showPlan && !showIst) {
        // Plan alone: its own cumulative line over the full range.
        runningPlanFull += planBlock.total[col.key] ?? 0;
        point.plankosten = Math.round(runningPlanFull);
      } else {
        point.plankosten = null;
      }

      return point;
    });
  }, [data, selectedElements, stichtagIndex]);
  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-4">
      {/* ═══ Filter bar ═══ */}
      <div className="rounded-lg border bg-white/70 p-4 shadow-sm">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
          {/* Programm (single select) */}
          <div className="space-y-1">
            <Label className="text-sm font-semibold">Programm</Label>
            <Select
              value={selectedProgramId}
              onValueChange={(v) => {
                setSelectedProgramId(v);
                setSelectedProjectIds([]);
                setSelectedBaselineId("active");
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Programm wählen" />
              </SelectTrigger>
              <SelectContent>
                {programs.map((p) => (
                  <SelectItem key={p.id} value={p.id ?? ""}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Projekt */}
          <div className="space-y-1">
            <Label className="text-sm font-semibold">Projekt</Label>
            <Popover open={projectPopoverOpen} onOpenChange={setProjectPopoverOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  className="w-full justify-between font-normal"
                >
                  <span className="truncate">{projectLabel()}</span>
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-64 p-2" align="start">
                <div className="mb-2 flex items-center gap-2 border-b pb-2">
                  <Checkbox
                    checked={selectedProjectIds.length === 0}
                    onCheckedChange={() => setSelectedProjectIds([])}
                    id="all-projects"
                  />
                  <label htmlFor="all-projects" className="text-sm font-medium">
                    Alle Projekte
                  </label>
                </div>
                <div className="max-h-56 space-y-1 overflow-y-auto">
                  {availableProjects.map((p) => (
                    <div key={p.id} className="flex items-center gap-2">
                      <Checkbox
                        checked={p.id ? selectedProjectIds.includes(p.id) : false}
                        onCheckedChange={() => p.id && toggleProject(p.id)}
                        id={`proj-${p.id}`}
                      />
                      <label htmlFor={`proj-${p.id}`} className="truncate text-sm">
                        {p.name}
                      </label>
                    </div>
                  ))}
                  {availableProjects.length === 0 && (
                    <p className="px-1 text-xs text-gray-500">
                      Keine Projekte verfügbar
                    </p>
                  )}
                </div>
              </PopoverContent>
            </Popover>
          </div>

          {/* Periode */}
          <div className="space-y-1">
            <Label className="text-sm font-semibold">Periode</Label>
            <Select
              value={periodMode}
              onValueChange={(v) => setPeriodMode(v as KostenPeriodMode)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="total">Gesamt Dauer</SelectItem>
                <SelectItem value="current_year">Aktuelles Jahr</SelectItem>
                <SelectItem value="custom">Benutzerdefiniert</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Start */}
          <div className="space-y-1">
            <Label className="text-sm font-semibold">Start</Label>
            <Input
              type="date"
              value={dateFrom}
              disabled={!isDateEditable}
              onChange={(e) => setDateFrom(e.target.value)}
            />
          </div>

          {/* Ende */}
          <div className="space-y-1">
            <Label className="text-sm font-semibold">Ende</Label>
            <Input
              type="date"
              value={dateTo}
              disabled={!isDateEditable}
              onChange={(e) => setDateTo(e.target.value)}
            />
          </div>

          {/* Intervall */}
          <div className="space-y-1">
            <Label className="text-sm font-semibold">Intervall</Label>
            <Select
              value={interval}
              onValueChange={(v) => setInterval(v as KostenInterval)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="year" disabled={periodMode !== "total"}>
                  Jahre
                </SelectItem>
                <SelectItem value="month">Monate</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Second row */}
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {/* Referenz für Delta */}
          <div className="space-y-1">
            <Label className="text-sm font-semibold">Referenz für Delta</Label>
            <Select
              value={deltaReference}
              onValueChange={(v) => setDeltaReference(v as DeltaReference)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="budget">Budget</SelectItem>
                <SelectItem value="freigegebenes_budget">
                  Freigegebenes Budget
                </SelectItem>
                <SelectItem value="basisplanung">Basisplanung</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Basisplanung */}
          <div className="space-y-1">
            <Label className="text-sm font-semibold">Basisplanung</Label>
            {selectedProjectIds.length === 1 ? (
              <Select
                value={selectedBaselineId}
                onValueChange={setSelectedBaselineId}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Aktive Basis" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Aktive Basis</SelectItem>
                  {baselines.map((b) => (
                    <SelectItem key={b.id} value={b.id ?? ""}>
                      {b.number} – {b.baseline_type === "pi" ? "PI" : "Projekt"} –{" "}
                      {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input value="Aktive Basis" disabled readOnly />
            )}
          </div>

          {/* Auswahl der Berichtselemente */}
          <div className="space-y-1">
            <Label className="text-sm font-semibold">
              Auswahl der Berichtselemente
            </Label>
            <div className="flex flex-wrap gap-1">
              {TOGGLE_ELEMENTS.map((el) => {
                const active = selectedElements.has(el.key);
                return (
                  <button
                    key={el.key}
                    type="button"
                    onClick={() => toggleElement(el.key)}
                    className={`rounded border px-2 py-1 text-xs transition-colors ${
                      active
                        ? "border-blue-300 bg-blue-100 text-blue-900"
                        : "border-gray-200 bg-gray-50 text-gray-400"
                    }`}
                  >
                    {el.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* ═══ Kostenübersicht header + actions ═══ */}
      <div className="flex items-start justify-between">
        <h2 className="text-2xl font-bold text-gray-900">Kostenübersicht</h2>
        <div className="flex flex-col items-end gap-2">
          <span className="text-sm text-gray-600">
            Stand:{" "}
            {lastRefresh
              ? format(lastRefresh, "dd.MM.yyyy / HH:mm", { locale: de })
              : "—"}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadData(true)}
              disabled={loading}
            >
              {loading ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="mr-2 h-4 w-4" />
              )}
              Daten aktualisieren
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleExport()}
              disabled={exportLoading || !data}
            >
              {exportLoading ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="mr-2 h-4 w-4" />
              )}
              Daten exportieren
            </Button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* ═══ Chart ═══ */}
      {data && data.columns.length > 0 && (
        <div className="relative rounded-lg border bg-white p-4">
          {loading && (
            <div className="absolute inset-0 z-10 flex items-center justify-center rounded-lg bg-white/60">
              <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
            </div>
          )}
          <ResponsiveContainer width="100%" height={340}>
            <LineChart data={cumulativeChartData} margin={{ top: 10, right: 20, bottom: 10, left: 10 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} />
              <YAxis
                tick={{ fontSize: 11 }}
                tickFormatter={(v: number) => v.toLocaleString("de-CH")}
                width={80}
              />
              <Tooltip
                formatter={(v: number, name: string) => {
                  const label =
                    name === "istkosten"
                      ? "Istkosten"
                      : name === "plankosten"
                        ? "Plankosten"
                        : CHART_LINES.find((l) => l.key === name)?.label ?? name;
                  return [v.toLocaleString("de-CH"), label];
                }}
              />
              <Legend
                formatter={(value) => {
                  if (value === "istkosten") return "Istkosten";
                  if (value === "plankosten") return "Plankosten";
                  return CHART_LINES.find((l) => l.key === value)?.label ?? value;
                }}
              />
              {/* Generic cumulative lines (Budget / Freig. Budget / Basisplanung) */}
              {CHART_LINES.map((l) =>
                selectedElements.has(l.key) ? (
                  <Line
                    key={l.key}
                    type="monotone"
                    dataKey={l.key}
                    stroke={l.color}
                    strokeWidth={2}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                ) : null,
              )}
              {/* Istkosten — up to the Stichtag */}
              {selectedElements.has("istkosten") && (
                <Line
                  type="monotone"
                  dataKey="istkosten"
                  stroke={IST_COLOR}
                  strokeWidth={2.5}
                  dot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              )}
              {/* Plankosten — continues after the Stichtag (or standalone) */}
              {selectedElements.has("plankosten") && (
                <Line
                  type="monotone"
                  dataKey="plankosten"
                  stroke={PLAN_COLOR}
                  strokeWidth={2.5}
                  dot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* ═══ Table ═══ */}
      {data && (
        <div className="relative overflow-x-auto rounded-lg border bg-white">
          {loading && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/60">
              <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
            </div>
          )}
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-[#2f3b52] text-white">
                <th className="px-3 py-2 text-left font-semibold">&nbsp;</th>
                {data.columns.map((c) => (
                  <th key={c.key} className="px-3 py-2 text-right font-semibold whitespace-nowrap">
                    {c.label}
                  </th>
                ))}
                <th className="px-3 py-2 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody>
              {ROW_ORDER.map((rowKey) => {
                // Forecast is always shown; other rows respect the toggle.
                if (rowKey !== "forecast" && !selectedElements.has(rowKey)) {
                  return null;
                }
                const block = data.blocks[rowKey];
                const highlight = rowKey === "forecast";
                return (
                  <BlockRows
                    key={rowKey}
                    label={KOSTEN_ROW_LABELS[rowKey]}
                    block={block}
                    columnKeys={columnKeys}
                    highlight={highlight}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {!data && loading && (
        <div className="flex items-center justify-center gap-2 rounded-lg border bg-white py-16 text-gray-500">
          <Loader2 className="h-6 w-6 animate-spin text-blue-500" />
          <span>Daten werden geladen…</span>
        </div>
      )}

      {!data && !loading && !error && (
        <p className="text-sm text-gray-500">
          Bitte ein Programm auswählen.
        </p>
      )}
    </div>
  );
}

// ─── Row group for one block (Total, intern, extern, kumuliert) ──────────────
function BlockRows({
  label,
  block,
  columnKeys,
  highlight,
}: {
  label: string;
  block: KostenBlock;
  columnKeys: string[];
  highlight: boolean;
}) {
  const totalSum = sumRecord(block.total, columnKeys);
  const internSum = sumRecord(block.intern, columnKeys);
  const externSum = sumRecord(block.extern, columnKeys);

  let running = 0;
  const kumulated = columnKeys.map((k) => {
    running += block.total[k] ?? 0;
    return running;
  });

  const rowBg = highlight ? "bg-blue-50" : "";

  return (
    <>
      <tr className={`border-t ${rowBg}`}>
        <td className="px-3 py-1 font-bold">{label}</td>
        {columnKeys.map((k) => (
          <td key={k} className="px-3 py-1 text-right font-bold whitespace-nowrap">
            {fmtNumber(block.total[k] ?? 0)}
          </td>
        ))}
        <td className="px-3 py-1 text-right font-bold whitespace-nowrap">
          {fmtNumber(totalSum)}
        </td>
      </tr>
      <tr className={rowBg}>
        <td className="px-3 py-1 pl-6 text-gray-700">{INTERN_LABEL}</td>
        {columnKeys.map((k) => (
          <td key={k} className="px-3 py-1 text-right text-gray-700 whitespace-nowrap">
            {fmtNumber(block.intern[k] ?? 0)}
          </td>
        ))}
        <td className="px-3 py-1 text-right text-gray-700 whitespace-nowrap">
          {fmtNumber(internSum)}
        </td>
      </tr>
      <tr className={rowBg}>
        <td className="px-3 py-1 pl-6 text-gray-700">{EXTERN_LABEL}</td>
        {columnKeys.map((k) => (
          <td key={k} className="px-3 py-1 text-right text-gray-700 whitespace-nowrap">
            {fmtNumber(block.extern[k] ?? 0)}
          </td>
        ))}
        <td className="px-3 py-1 text-right text-gray-700 whitespace-nowrap">
          {fmtNumber(externSum)}
        </td>
      </tr>
      <tr className={`${rowBg} border-b`}>
        <td className="px-3 py-1 pl-6 text-xs italic text-gray-400">kumuliert</td>
        {kumulated.map((v, i) => (
          <td
            key={columnKeys[i]}
            className="px-3 py-1 text-right text-xs italic text-gray-400 whitespace-nowrap"
          >
            {fmtNumber(v)}
          </td>
        ))}
        <td className="px-3 py-1" />
      </tr>
    </>
  );
}
