"use client";

import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  useLayoutEffect,
} from "react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ChevronRight, Loader2 } from "lucide-react";
import { fetchAPI } from "@/lib/api";
import {
  ProgramDTO,
  ProgramDTOArraySchema,
  ProjectDTO,
  ProjectDTOArraySchema,
} from "@/lib/types";
import { usePermissions } from "@/hooks/use-permissions";
import {
  PhasenKostentraegerResponse,
  PhasenKostentraegerResponseSchema,
  PhasenCostCenter,
  COST_CENTER_TYPE_LABELS,
  EPIC_TYPE_LABELS,
} from "@/lib/phasen-kostentraeger-types";
import {
  getPhasenKostentraegerFilters,
  setPhasenKostentraegerFilters,
} from "@/lib/session-filters";

// ── Formatting helpers ────────────────────────────────────────────────────
function fmtNumber(value: number): string {
  return new Intl.NumberFormat("de-CH", {
    style: "decimal",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

/** Betrag mit CHF-Präfix (z. B. "CHF 100'000"). */
function fmtChf(value: number): string {
  return `CHF ${fmtNumber(value)}`;
}

/** Delta-Betrag mit Vorzeichen und Tausendertrennung (z. B. "-10'000"). */
function fmtDelta(value: number): string {
  const rounded = Math.round(value);
  const sign = rounded < 0 ? "-" : "";
  return `${sign}${fmtNumber(Math.abs(rounded))}`;
}

/**
 * Farbe des Verbrauchsbalkens analog zu KPFS
 * (kostentraeger-table.tsx → getBudgetColor):
 *   < 80 %  grün, 81–100 % gelb, > 100 % rot.
 */
function getBudgetColor(usage: number): string {
  if (usage < 80) return "bg-green-500";
  if (usage <= 100) return "bg-yellow-500";
  return "bg-red-500";
}

/** Delta-Textfarbe: negativ = rot, positiv = grün (analog Bild). */
function getDeltaColor(value: number): string {
  const rounded = Math.round(value);
  if (rounded < 0) return "text-red-600";
  if (rounded > 0) return "text-green-600";
  return "text-gray-700";
}

// ── Verbrauchsbalken (analog KPFS) ────────────────────────────────────────
function ConsumptionBar({ usage }: { usage: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="relative h-2 w-full min-w-[80px] overflow-hidden rounded-full bg-gray-200">
        <div
          className={`h-full transition-all ${getBudgetColor(usage)}`}
          style={{ width: `${Math.min(Math.max(usage, 0), 100)}%` }}
        />
      </div>
      <span className="w-12 shrink-0 text-right text-sm text-gray-600">
        {Math.round(usage)}%
      </span>
    </div>
  );
}

// Anzahl Tabellenspalten (für colSpan der Section-Header etc.).
const COL_COUNT = 6;

/**
 * Gemeinsame Spaltendefinition für beide Tabellen (Kostenträger/Epics und
 * Total). Damit die Spalten in beiden – strukturell getrennten – Tabellen
 * exakt dieselbe Breite und Position haben, wird dasselbe <colgroup>
 * verwendet. Die Verbrauch-Spalte ist auf 220px fixiert (wie die
 * ConsumptionBar), die übrigen Spalten teilen sich den Restplatz.
 */
function TableColgroup() {
  return (
    <colgroup>
      <col className="w-[30%]" />
      <col className="w-[14%]" />
      <col className="w-[13%]" />
      <col className="w-[13%]" />
      <col className="w-[13%]" />
      <col className="w-[220px]" />
    </colgroup>
  );
}

export default function PhasenKostentraegerTab() {
  const { isProgramLocked, assignedProgramId } = usePermissions();

  // ── Filter-Stammdaten ───────────────────────────────────────────────────
  const [programs, setPrograms] = useState<ProgramDTO[]>([]);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [selectedProgramId, setSelectedProgramId] = useState<string>("");
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");

  const hydratedRef = useRef(false);

  // ── Daten ───────────────────────────────────────────────────────────────
  const [data, setData] = useState<PhasenKostentraegerResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Aufgeklappte Kostenträger (Standard: alles zugeklappt).
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const abortRef = useRef<AbortController | null>(null);

  // ── Stammdaten laden + Filter aus Session hydratisieren ─────────────────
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
        const activeProjects = projData.filter((p) => p.is_active !== false);
        setPrograms(filteredProgs);
        setProjects(activeProjects);

        // Programm: gespeicherte Session, sonst erstes Programm.
        const saved = getPhasenKostentraegerFilters();
        const validProgramIds = new Set(
          filteredProgs
            .map((p) => p.id)
            .filter((id): id is string => Boolean(id)),
        );
        const initialProgram =
          saved.programId && validProgramIds.has(saved.programId)
            ? saved.programId
            : filteredProgs[0]?.id ?? "";
        setSelectedProgramId(initialProgram);

        // Projekt: gespeicherte Session (falls zum Programm passend),
        // sonst alphabetisch erstes Projekt des Programms.
        const projectsOfProgram = activeProjects
          .filter((p) => p.program_id === initialProgram)
          .sort((a, b) => a.name.localeCompare(b.name, "de"));
        const savedProjectValid =
          saved.projectId &&
          projectsOfProgram.some((p) => p.id === saved.projectId);
        const initialProject = savedProjectValid
          ? (saved.projectId as string)
          : projectsOfProgram[0]?.id ?? "";
        setSelectedProjectId(initialProject);

        hydratedRef.current = true;
      } catch (e) {
        console.error("Fehler beim Laden der Stammdaten:", e);
        hydratedRef.current = true;
      }
    };
    load();
  }, [isProgramLocked, assignedProgramId]);

  // Projekte des aktuell gewählten Programms (alphabetisch sortiert).
  const availableProjects = useMemo(
    () =>
      projects
        .filter((p) => p.program_id === selectedProgramId)
        .sort((a, b) => a.name.localeCompare(b.name, "de")),
    [projects, selectedProgramId],
  );

  // ── Filter in Session persistieren ──────────────────────────────────────
  useEffect(() => {
    if (!hydratedRef.current) return;
    setPhasenKostentraegerFilters({
      programId: selectedProgramId || undefined,
      projectId: selectedProjectId || undefined,
    });
  }, [selectedProgramId, selectedProjectId]);

  // ── Tabellendaten laden (nur wenn Programm + Projekt gewählt) ───────────
  useEffect(() => {
    if (!selectedProgramId || !selectedProjectId) {
      setData(null);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          program_id: selectedProgramId,
          project_id: selectedProjectId,
        });
        const res = await fetchAPI<PhasenKostentraegerResponse>(
          `/api/steuerung/kostentraeger-epics?${params.toString()}`,
          PhasenKostentraegerResponseSchema,
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        setData(res);
        // Standardmässig alles zugeklappt, wenn Daten erstmals erscheinen.
        setExpanded(new Set());
      } catch (e) {
        if (controller.signal.aborted) return;
        console.error("Fehler beim Laden der Kostenträger/Epics:", e);
        setError(
          e instanceof Error ? e.message : "Daten konnten nicht geladen werden.",
        );
        setData(null);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    load();

    return () => controller.abort();
  }, [selectedProgramId, selectedProjectId]);

  const toggleExpanded = useCallback((costCenterId: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(costCenterId)) next.delete(costCenterId);
      else next.add(costCenterId);
      return next;
    });
  }, []);

  const handleProgramChange = useCallback(
    (programId: string) => {
      setSelectedProgramId(programId);
      // Projekt auf erstes Projekt des neuen Programms setzen.
      const first = projects
        .filter((p) => p.program_id === programId)
        .sort((a, b) => a.name.localeCompare(b.name, "de"))[0];
      setSelectedProjectId(first?.id ?? "");
    },
    [projects],
  );

  const hasSelection = Boolean(selectedProgramId && selectedProjectId);

  return (
    <div className="space-y-6">
      {/* ═══ Filterleiste ═══ */}
      <div className="rounded-lg border bg-white/70 p-4 shadow-sm">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:max-w-2xl">
          {/* Programm (Einzelauswahl) */}
          <div className="space-y-1">
            <Label className="text-sm font-semibold">Programm</Label>
            <Select value={selectedProgramId} onValueChange={handleProgramChange}>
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

          {/* Projekt (Einzelauswahl, zwingend) */}
          <div className="space-y-1">
            <Label className="text-sm font-semibold">Projekt</Label>
            <Select
              value={selectedProjectId}
              onValueChange={setSelectedProjectId}
              disabled={availableProjects.length === 0}
            >
              <SelectTrigger>
                <SelectValue placeholder="Projekt wählen" />
              </SelectTrigger>
              <SelectContent>
                {availableProjects.map((p) => (
                  <SelectItem key={p.id} value={p.id ?? ""}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {/* ═══ Inhalt ═══ */}
      {!hasSelection ? (
        <div className="rounded-lg border bg-white/70 p-10 text-center text-sm text-gray-500 shadow-sm">
          Bitte Programm und Projekt auswählen, um die Kostenträger anzuzeigen.
        </div>
      ) : loading ? (
        <div className="flex items-center justify-center rounded-lg border bg-white/70 p-16 shadow-sm">
          <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700 shadow-sm">
          {error}
        </div>
      ) : data ? (
        <KostentraegerTable
          data={data}
          expanded={expanded}
          onToggle={toggleExpanded}
        />
      ) : null}
    </div>
  );
}

// ── Tabelle ────────────────────────────────────────────────────────────────
function KostentraegerTable({
  data,
  expanded,
  onToggle,
}: {
  data: PhasenKostentraegerResponse;
  expanded: Set<string>;
  onToggle: (id: string) => void;
}) {
  const { cost_centers, total } = data;

  // Sticky-Offsets dynamisch messen, damit zwischen Header, Kostenträger-
  // und Delta-Zeile keine Lücke entsteht (feste Pixelwerte weichen je nach
  // Schriftgrösse/Zoom vom tatsächlichen Rendering ab).
  const headRef = useRef<HTMLTableSectionElement>(null);
  const ccRowRef = useRef<HTMLTableRowElement>(null);
  const [headHeight, setHeadHeight] = useState(0);
  const [ccRowHeight, setCcRowHeight] = useState(0);

  useLayoutEffect(() => {
    const measure = () => {
      if (headRef.current) setHeadHeight(headRef.current.offsetHeight);
      if (ccRowRef.current) setCcRowHeight(ccRowRef.current.offsetHeight);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [cost_centers.length]);

  return (
    <div className="space-y-6">
      {/* Scrollbarer Container: Kostenträger- und Delta-Zeilen bleiben sticky. */}
      <div className="max-h-[70vh] overflow-auto rounded-lg border bg-white shadow-sm">
        <table className="w-full table-fixed border-separate border-spacing-0 text-sm">
          <TableColgroup />
          <thead ref={headRef} className="sticky top-0 z-30 bg-gray-50">
            <tr className="text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
              <th className="border-b px-4 py-3">Kostenträger / Epics</th>
              <th className="border-b px-4 py-3">Typ</th>
              <th className="border-b px-4 py-3 text-right">Budget</th>
              <th className="border-b px-4 py-3 text-right">Ist</th>
              <th className="border-b px-4 py-3 text-right">Restbudget</th>
              <th className="border-b px-4 py-3">Verbrauch</th>
            </tr>
          </thead>
          <tbody>
            {cost_centers.length === 0 ? (
              <tr>
                <td
                  colSpan={COL_COUNT}
                  className="px-4 py-10 text-center text-sm text-gray-500"
                >
                  Keine Kostenträger für dieses Projekt vorhanden.
                </td>
              </tr>
            ) : (
              cost_centers.map((cc, idx) => (
                <CostCenterRows
                  key={cc.id}
                  costCenter={cc}
                  isOpen={expanded.has(cc.id)}
                  onToggle={() => onToggle(cc.id)}
                  ccTop={headHeight}
                  deltaTop={headHeight + ccRowHeight}
                  ccRowRef={idx === 0 ? ccRowRef : undefined}
                />
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* ═══ Total-Zeilen ═══ */}
      <div className="overflow-hidden rounded-lg border bg-white shadow-sm">
        <table className="w-full table-fixed border-collapse text-sm">
          <TableColgroup />
          <tbody>
            <tr className="border-b font-semibold text-gray-900">
              <td className="px-4 py-3">Total Kostenträger</td>
              <td className="px-4 py-3" />
              <td className="px-4 py-3 text-right">
                {fmtChf(total.cost_center_budget)}
              </td>
              <td className="px-4 py-3 text-right">
                {fmtChf(total.actual_costs)}
              </td>
              <td className="px-4 py-3 text-right">
                {fmtChf(total.rest_budget)}
              </td>
              <td className="px-4 py-3">
                <ConsumptionBar usage={total.budget_usage} />
              </td>
            </tr>
            <tr className="border-b text-gray-700">
              <td className="px-4 py-3">Programm/Projekt-Budget</td>
              <td className="px-4 py-3" />
              <td className="px-4 py-3 text-right">
                {fmtChf(total.program_project_budget)}
              </td>
              <td className="px-4 py-3" />
              <td className="px-4 py-3" />
              <td className="px-4 py-3" />
            </tr>
            <tr className="text-gray-700">
              <td className="px-4 py-3 font-semibold">Delta</td>
              <td className="px-4 py-3" />
              <td
                className={`px-4 py-3 text-right font-semibold ${getDeltaColor(
                  total.delta,
                )}`}
              >
                {fmtDelta(total.delta)}
              </td>
              <td className="px-4 py-3" />
              <td className="px-4 py-3" />
              <td className="px-4 py-3" />
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Kostenträger-Block (sticky Kostenträger + Delta, aufklappbare Epics) ────
function CostCenterRows({
  costCenter,
  isOpen,
  onToggle,
  ccTop,
  deltaTop,
  ccRowRef,
}: {
  costCenter: PhasenCostCenter;
  isOpen: boolean;
  onToggle: () => void;
  ccTop: number;
  deltaTop: number;
  ccRowRef?: React.Ref<HTMLTableRowElement>;
}) {
  const typeLabel = COST_CENTER_TYPE_LABELS[costCenter.type] ?? costCenter.type;

  return (
    <>
      {/* Kostenträger-Zeile (sticky) — klickbar zum Auf-/Zuklappen. */}
      <tr
        ref={ccRowRef}
        onClick={onToggle}
        style={{ top: ccTop }}
        className="sticky z-20 cursor-pointer bg-gray-100 font-semibold text-gray-900 [&>td]:border-b [&>td]:border-gray-200 hover:[&>td]:bg-gray-200"
      >
        <td className="px-4 py-2">
          <div className="flex items-center gap-2">
            <ChevronRight
              className={`h-4 w-4 shrink-0 text-gray-500 transition-transform ${
                isOpen ? "rotate-90" : ""
              }`}
            />
            <span>{costCenter.name} (Kostenträger)</span>
          </div>
        </td>
        <td className="px-4 py-2">{typeLabel}</td>
        <td className="px-4 py-2 text-right">{fmtChf(costCenter.budget)}</td>
        <td className="px-4 py-2 text-right">
          {fmtChf(costCenter.actual_costs)}
        </td>
        <td className="px-4 py-2 text-right">
          {fmtChf(costCenter.rest_budget)}
        </td>
        <td className="px-4 py-2">
          <ConsumptionBar usage={costCenter.budget_usage} />
        </td>
      </tr>

      {/* Delta-Zeile (sticky, direkt unter dem Kostenträger) — klickbar. */}
      <tr
        onClick={onToggle}
        style={{ top: deltaTop }}
        className="sticky z-10 cursor-pointer bg-gray-50 [&>td]:border-b [&>td]:border-gray-200 hover:[&>td]:bg-gray-100"
      >
        <td className="px-4 py-2 pl-10 text-gray-700">Delta</td>
        <td className="px-4 py-2" />
        <td
          className={`px-4 py-2 text-right font-medium ${getDeltaColor(
            costCenter.delta,
          )}`}
        >
          {fmtDelta(costCenter.delta)}
        </td>
        <td className="px-4 py-2" />
        <td className="px-4 py-2" />
        <td className="px-4 py-2" />
      </tr>

      {/* Epic-Zeilen (aufklappbar). */}
      {isOpen &&
        (costCenter.epics.length === 0 ? (
          <tr className="[&>td]:border-b [&>td]:border-gray-200">
            <td
              colSpan={COL_COUNT}
              className="px-4 py-2 pl-10 text-sm italic text-gray-400"
            >
              Keine Epics zu diesem Kostenträger.
            </td>
          </tr>
        ) : (
          costCenter.epics.map((epic) => {
            const epicTypeLabel = EPIC_TYPE_LABELS[epic.type] ?? epic.type;
            return (
              <tr
                key={epic.id}
                className="bg-white [&>td]:border-b [&>td]:border-gray-200 hover:[&>td]:bg-gray-50"
              >
                <td className="px-4 py-2 pl-10 text-gray-700">
                  {epic.name} (Epic)
                </td>
                <td className="px-4 py-2 text-gray-600">{epicTypeLabel}</td>
                <td className="px-4 py-2 text-right text-gray-700">
                  {fmtChf(epic.budget)}
                </td>
                <td className="px-4 py-2 text-right text-gray-700">
                  {fmtChf(epic.actual_costs)}
                </td>
                <td className="px-4 py-2 text-right text-gray-700">
                  {fmtChf(epic.rest_budget)}
                </td>
                <td className="px-4 py-2">
                  <ConsumptionBar usage={epic.budget_usage} />
                </td>
              </tr>
            );
          })
        ))}
    </>
  );
}
