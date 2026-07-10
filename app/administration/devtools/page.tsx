"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Wrench,
  RefreshCw,
  Play,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Clock,
  CalendarClock,
  Layers,
  ListChecks,
} from "lucide-react";
import { toast } from "sonner";
import {
  type ScheduleModel,
  type Weekday,
  type ScheduleFrequency,
  WEEKDAY_LABELS,
  WEEKDAY_ORDER,
  cronToModel,
  modelToCron,
  describeModel,
} from "@/lib/schedule-model";
import { APP_TIMEZONE, APP_LOCALE } from "@/lib/timezone";

type JobType = "projects" | "cost-centers" | "epics";
type CronMode = "combined" | "individual";
type RunStatus = "success" | "error" | "running" | null;

interface CronJobView {
  jobType: JobType;
  label: string;
  description: string;
  enabled: boolean;
  schedule: string;
  scheduleValid: boolean;
  scheduleError?: string;
  lastRunAt: string | null;
  lastRunStatus: RunStatus;
  lastRunMessage: string | null;
  lastRunDurationMs: number | null;
  nextRunAt: string | null;
}

interface CombinedView {
  enabled: boolean;
  schedule: string;
  scheduleValid: boolean;
  scheduleError?: string;
  lastRunAt: string | null;
  lastRunStatus: RunStatus;
  lastRunMessage: string | null;
  lastRunDurationMs: number | null;
  nextRunAt: string | null;
}

interface JobsResponse {
  mode: CronMode;
  jobs: CronJobView[];
  combined: CombinedView;
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  // Render every timestamp in Swiss time (CET/CEST). The underlying value
  // stays UTC; only the presentation is localized to Europe/Zurich.
  return d.toLocaleString(APP_LOCALE, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: APP_TIMEZONE,
    timeZoneName: "short",
  });
}

function formatDuration(ms: number | null): string {
  if (ms === null || ms === undefined) return "—";
  if (ms < 1000) return `${ms} ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)} s`;
  const m = Math.floor(s / 60);
  const rest = Math.round(s - m * 60);
  return `${m} min ${rest} s`;
}

function pad(n: number): string {
  return n.toString().padStart(2, "0");
}

function StatusBadge({ status }: { status: RunStatus }) {
  if (status === "running") {
    return (
      <Badge className="bg-blue-100 text-blue-800 border-blue-200 gap-1">
        <Loader2 className="w-3 h-3 animate-spin" /> Läuft
      </Badge>
    );
  }
  if (status === "success") {
    return (
      <Badge className="bg-green-100 text-green-800 border-green-200 gap-1">
        <CheckCircle2 className="w-3 h-3" /> Erfolgreich
      </Badge>
    );
  }
  if (status === "error") {
    return (
      <Badge className="bg-red-100 text-red-800 border-red-200 gap-1">
        <AlertCircle className="w-3 h-3" /> Fehler
      </Badge>
    );
  }
  return (
    <Badge className="bg-gray-100 text-gray-700 border-gray-200">
      Noch nie ausgeführt
    </Badge>
  );
}

// ---------------------------------------------------------------------------
// Schedule editor (shared between combined and individual cards)
// ---------------------------------------------------------------------------

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, i) => i);
const MINUTE_OPTIONS = Array.from({ length: 12 }, (_, i) => i * 5); // 0,5,...,55
const DOM_OPTIONS = Array.from({ length: 28 }, (_, i) => i + 1); // 1..28 (safe)
const INTERVAL_OPTIONS = [5, 10, 15, 20, 30];

const FREQUENCY_LABELS: Record<ScheduleFrequency, string> = {
  interval_minutes: "Alle N Minuten",
  hourly: "Stündlich",
  daily: "Täglich",
  weekly: "Wöchentlich",
  monthly: "Monatlich",
  custom: "Benutzerdefiniert",
};

interface ScheduleEditorProps {
  id: string;
  model: ScheduleModel;
  rawCron: string;
  onChange: (next: ScheduleModel) => void;
}

function ScheduleEditor({ id, model, rawCron, onChange }: ScheduleEditorProps) {
  const setFrequency = (f: ScheduleFrequency) => {
    if (f === "custom") return; // custom is read-only here
    onChange({ ...model, frequency: f });
  };

  const toggleWeekday = (day: Weekday) => {
    const has = model.weekdays.includes(day);
    const next = has
      ? model.weekdays.filter((d) => d !== day)
      : [...model.weekdays, day];
    onChange({ ...model, weekdays: next });
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-3 items-end">
        <div>
          <Label className="text-sm" htmlFor={`freq-${id}`}>
            Häufigkeit
          </Label>
          <Select
            value={model.frequency}
            onValueChange={(v) => setFrequency(v as ScheduleFrequency)}
          >
            <SelectTrigger id={`freq-${id}`} className="mt-1">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="interval_minutes">
                {FREQUENCY_LABELS.interval_minutes}
              </SelectItem>
              <SelectItem value="hourly">{FREQUENCY_LABELS.hourly}</SelectItem>
              <SelectItem value="daily">{FREQUENCY_LABELS.daily}</SelectItem>
              <SelectItem value="weekly">{FREQUENCY_LABELS.weekly}</SelectItem>
              <SelectItem value="monthly">{FREQUENCY_LABELS.monthly}</SelectItem>
              {model.frequency === "custom" && (
                <SelectItem value="custom" disabled>
                  {FREQUENCY_LABELS.custom}
                </SelectItem>
              )}
            </SelectContent>
          </Select>
        </div>

        {model.frequency === "interval_minutes" && (
          <div>
            <Label className="text-sm">Intervall</Label>
            <Select
              value={String(model.intervalMinutes)}
              onValueChange={(v) =>
                onChange({ ...model, intervalMinutes: parseInt(v, 10) })
              }
            >
              <SelectTrigger className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {INTERVAL_OPTIONS.map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    Alle {n} Minuten
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {model.frequency === "hourly" && (
          <div>
            <Label className="text-sm">Minute der Stunde</Label>
            <Select
              value={String(model.hourlyMinute)}
              onValueChange={(v) =>
                onChange({ ...model, hourlyMinute: parseInt(v, 10) })
              }
            >
              <SelectTrigger className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MINUTE_OPTIONS.map((m) => (
                  <SelectItem key={m} value={String(m)}>
                    :{pad(m)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {(model.frequency === "daily" ||
          model.frequency === "weekly" ||
          model.frequency === "monthly") && (
          <div className="flex gap-2 items-end">
            <div className="flex-1">
              <Label className="text-sm">Uhrzeit (Stunde)</Label>
              <Select
                value={String(model.hour)}
                onValueChange={(v) =>
                  onChange({ ...model, hour: parseInt(v, 10) })
                }
              >
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {HOUR_OPTIONS.map((h) => (
                    <SelectItem key={h} value={String(h)}>
                      {pad(h)} Uhr
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex-1">
              <Label className="text-sm">Minute</Label>
              <Select
                value={String(model.minute)}
                onValueChange={(v) =>
                  onChange({ ...model, minute: parseInt(v, 10) })
                }
              >
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MINUTE_OPTIONS.map((m) => (
                    <SelectItem key={m} value={String(m)}>
                      :{pad(m)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}
      </div>

      {model.frequency === "weekly" && (
        <div>
          <Label className="text-sm">Wochentage</Label>
          <div className="flex flex-wrap gap-2 mt-1">
            {WEEKDAY_ORDER.map((day) => {
              const active = model.weekdays.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleWeekday(day)}
                  className={`px-3 py-1 rounded-md text-sm border transition ${
                    active
                      ? "bg-blue-600 text-white border-blue-600"
                      : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                  }`}
                >
                  {WEEKDAY_LABELS[day]}
                </button>
              );
            })}
          </div>
          {model.weekdays.length === 0 && (
            <p className="text-xs text-red-600 mt-1">
              Bitte mindestens einen Wochentag wählen.
            </p>
          )}
        </div>
      )}

      {model.frequency === "monthly" && (
        <div className="max-w-[240px]">
          <Label className="text-sm">Tag im Monat</Label>
          <Select
            value={String(model.dayOfMonth)}
            onValueChange={(v) =>
              onChange({ ...model, dayOfMonth: parseInt(v, 10) })
            }
          >
            <SelectTrigger className="mt-1">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DOM_OPTIONS.map((d) => (
                <SelectItem key={d} value={String(d)}>
                  Tag {d}.
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-gray-500 mt-1">
            Hinweis: In kürzeren Monaten wird der Job einfach übersprungen.
          </p>
        </div>
      )}

      {model.frequency === "custom" && (
        <div className="text-xs text-gray-600 bg-gray-50 border border-gray-200 rounded-md p-2 font-mono">
          {rawCron}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Run-info block (shared)
// ---------------------------------------------------------------------------

function RunInfoBlock({
  enabled,
  nextRunAt,
  lastRunAt,
  lastRunDurationMs,
  lastRunMessage,
  lastRunStatus,
}: {
  enabled: boolean;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastRunDurationMs: number | null;
  lastRunMessage: string | null;
  lastRunStatus: RunStatus;
}) {
  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
        <div className="flex items-start gap-2">
          <CalendarClock className="w-4 h-4 text-gray-500 mt-0.5" />
          <div>
            <p className="text-gray-500">Nächste geplante Ausführung</p>
            <p className="font-medium">
              {enabled ? formatDateTime(nextRunAt) : "—"}
            </p>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <Clock className="w-4 h-4 text-gray-500 mt-0.5" />
          <div>
            <p className="text-gray-500">Letzte Ausführung</p>
            <p className="font-medium">{formatDateTime(lastRunAt)}</p>
            {lastRunDurationMs !== null && (
              <p className="text-xs text-gray-500">
                Dauer: {formatDuration(lastRunDurationMs)}
              </p>
            )}
          </div>
        </div>
      </div>
      {lastRunMessage && (
        <div
          className={`text-sm rounded-md p-3 border ${
            lastRunStatus === "error"
              ? "bg-red-50 border-red-200 text-red-800"
              : "bg-gray-50 border-gray-200 text-gray-700"
          }`}
        >
          {lastRunMessage}
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Individual job card
// ---------------------------------------------------------------------------

interface JobCardProps {
  job: CronJobView;
  onUpdated: () => Promise<void>;
}

function JobCard({ job, onUpdated }: JobCardProps) {
  const initialModel = useMemo(() => cronToModel(job.schedule), [job.schedule]);
  const [model, setModel] = useState<ScheduleModel>(initialModel);
  const [isSaving, setIsSaving] = useState(false);
  const [isTogglingEnabled, setIsTogglingEnabled] = useState(false);
  const [isRunning, setIsRunning] = useState(false);

  useEffect(() => {
    setModel(cronToModel(job.schedule));
  }, [job.schedule]);

  const editedCron =
    model.frequency === "custom" ? job.schedule : modelToCron(model);
  const dirty = editedCron !== job.schedule;
  const invalid =
    model.frequency === "weekly" && model.weekdays.length === 0;

  const saveSchedule = async () => {
    if (invalid) return;
    setIsSaving(true);
    try {
      const resp = await fetch(`/api/cron/jobs/${job.jobType}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ schedule: editedCron }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.details || data.error || "Speichern fehlgeschlagen");
      }
      toast.success("Zeitplan gespeichert");
      await onUpdated();
    } catch (err) {
      toast.error("Zeitplan ungültig", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const toggleEnabled = async (next: boolean) => {
    setIsTogglingEnabled(true);
    try {
      const resp = await fetch(`/api/cron/jobs/${job.jobType}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: next }),
      });
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        throw new Error(data.error || "Aktualisierung fehlgeschlagen");
      }
      toast.success(next ? "Cronjob aktiviert" : "Cronjob deaktiviert");
      await onUpdated();
    } catch (err) {
      toast.error("Fehler", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsTogglingEnabled(false);
    }
  };

  const runNow = async () => {
    setIsRunning(true);
    try {
      const resp = await fetch(`/api/cron/jobs/${job.jobType}/run`, {
        method: "POST",
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || "Ausführung fehlgeschlagen");
      }
      if (data.success) {
        toast.success(data.message || "Ausführung erfolgreich");
      } else {
        toast.warning(data.message || "Ausführung mit Fehlern beendet");
      }
      await onUpdated();
    } catch (err) {
      toast.error("Fehler beim Ausführen", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsRunning(false);
    }
  };

  const liveRunning = isRunning || job.lastRunStatus === "running";
  const humanSummary = describeModel(model, job.schedule);

  return (
    <Card className="glass-effect">
      <CardHeader>
        <div className="flex items-start justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <RefreshCw className="w-5 h-5 text-blue-600" />
              {job.label}
            </CardTitle>
            <p className="text-sm text-gray-600 mt-2">{job.description}</p>
          </div>
          <div className="flex flex-col items-end gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <Label
                htmlFor={`enabled-${job.jobType}`}
                className="text-sm text-gray-700"
              >
                {job.enabled ? "Aktiv" : "Inaktiv"}
              </Label>
              <Switch
                id={`enabled-${job.jobType}`}
                checked={job.enabled}
                disabled={isTogglingEnabled || !job.scheduleValid}
                onCheckedChange={toggleEnabled}
              />
            </div>
            <StatusBadge status={job.lastRunStatus} />
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Label className="text-sm font-medium">Zeitplan</Label>
          <div className="mt-2">
            <ScheduleEditor
              id={job.jobType}
              model={model}
              rawCron={job.schedule}
              onChange={setModel}
            />
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mt-3">
            <p className="text-sm text-gray-600">
              <span className="font-medium">Zusammenfassung:</span> {humanSummary}
            </p>
            <Button
              onClick={saveSchedule}
              disabled={!dirty || isSaving || invalid}
              variant="outline"
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                "Zeitplan speichern"
              )}
            </Button>
          </div>
        </div>

        <RunInfoBlock
          enabled={job.enabled}
          nextRunAt={job.nextRunAt}
          lastRunAt={job.lastRunAt}
          lastRunDurationMs={job.lastRunDurationMs}
          lastRunMessage={job.lastRunMessage}
          lastRunStatus={job.lastRunStatus}
        />

        <div className="flex justify-end">
          <Button
            onClick={runNow}
            disabled={liveRunning}
            className="bg-blue-600 hover:bg-blue-700"
          >
            {liveRunning ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Play className="w-4 h-4 mr-2" />
            )}
            Jetzt ausführen
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Combined card
// ---------------------------------------------------------------------------

interface CombinedCardProps {
  combined: CombinedView;
  onUpdated: () => Promise<void>;
}

function CombinedCard({ combined, onUpdated }: CombinedCardProps) {
  const initialModel = useMemo(
    () => cronToModel(combined.schedule),
    [combined.schedule]
  );
  const [model, setModel] = useState<ScheduleModel>(initialModel);
  const [isSaving, setIsSaving] = useState(false);
  const [isTogglingEnabled, setIsTogglingEnabled] = useState(false);
  const [isRunning, setIsRunning] = useState(false);

  useEffect(() => {
    setModel(cronToModel(combined.schedule));
  }, [combined.schedule]);

  const editedCron =
    model.frequency === "custom" ? combined.schedule : modelToCron(model);
  const dirty = editedCron !== combined.schedule;
  const invalid =
    model.frequency === "weekly" && model.weekdays.length === 0;

  const saveSchedule = async () => {
    if (invalid) return;
    setIsSaving(true);
    try {
      const resp = await fetch(`/api/cron/settings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ combinedSchedule: editedCron }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.details || data.error || "Speichern fehlgeschlagen");
      }
      toast.success("Zeitplan gespeichert");
      await onUpdated();
    } catch (err) {
      toast.error("Zeitplan ungültig", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const toggleEnabled = async (next: boolean) => {
    setIsTogglingEnabled(true);
    try {
      const resp = await fetch(`/api/cron/settings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ combinedEnabled: next }),
      });
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        throw new Error(data.error || "Aktualisierung fehlgeschlagen");
      }
      toast.success(next ? "Sammeljob aktiviert" : "Sammeljob deaktiviert");
      await onUpdated();
    } catch (err) {
      toast.error("Fehler", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsTogglingEnabled(false);
    }
  };

  const runNow = async () => {
    setIsRunning(true);
    try {
      const resp = await fetch(`/api/cron/settings/run`, { method: "POST" });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || "Ausführung fehlgeschlagen");
      }
      if (data.success) {
        toast.success(data.message || "Ausführung erfolgreich");
      } else {
        toast.warning(data.message || "Ausführung mit Fehlern beendet");
      }
      await onUpdated();
    } catch (err) {
      toast.error("Fehler beim Ausführen", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsRunning(false);
    }
  };

  const liveRunning = isRunning || combined.lastRunStatus === "running";
  const humanSummary = describeModel(model, combined.schedule);

  return (
    <Card className="glass-effect">
      <CardHeader>
        <div className="flex items-start justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-blue-600" />
              Gemeinsamer Zeitplan – Alle Daten aktualisieren
            </CardTitle>
            <p className="text-sm text-gray-600 mt-2">
              Führt nacheinander alle drei Aktualisierungen aus: Projekte
              (Forecast &amp; Ist-Kosten), Kostenträger und Epics. Status und
              Fehler werden pro Einzeljob in den Toast-Meldungen ausgegeben;
              die Zusammenfassung erscheint hier.
            </p>
          </div>
          <div className="flex flex-col items-end gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <Label
                htmlFor="combined-enabled"
                className="text-sm text-gray-700"
              >
                {combined.enabled ? "Aktiv" : "Inaktiv"}
              </Label>
              <Switch
                id="combined-enabled"
                checked={combined.enabled}
                disabled={isTogglingEnabled || !combined.scheduleValid}
                onCheckedChange={toggleEnabled}
              />
            </div>
            <StatusBadge status={combined.lastRunStatus} />
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Label className="text-sm font-medium">Zeitplan</Label>
          <div className="mt-2">
            <ScheduleEditor
              id="combined"
              model={model}
              rawCron={combined.schedule}
              onChange={setModel}
            />
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mt-3">
            <p className="text-sm text-gray-600">
              <span className="font-medium">Zusammenfassung:</span> {humanSummary}
            </p>
            <Button
              onClick={saveSchedule}
              disabled={!dirty || isSaving || invalid}
              variant="outline"
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                "Zeitplan speichern"
              )}
            </Button>
          </div>
        </div>

        <RunInfoBlock
          enabled={combined.enabled}
          nextRunAt={combined.nextRunAt}
          lastRunAt={combined.lastRunAt}
          lastRunDurationMs={combined.lastRunDurationMs}
          lastRunMessage={combined.lastRunMessage}
          lastRunStatus={combined.lastRunStatus}
        />

        <div className="flex justify-end">
          <Button
            onClick={runNow}
            disabled={liveRunning}
            className="bg-blue-600 hover:bg-blue-700"
          >
            {liveRunning ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Play className="w-4 h-4 mr-2" />
            )}
            Jetzt alle ausführen
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Mode selector
// ---------------------------------------------------------------------------

interface ModeSelectorProps {
  mode: CronMode;
  onChange: (mode: CronMode) => Promise<void>;
  disabled: boolean;
}

function ModeSelector({ mode, onChange, disabled }: ModeSelectorProps) {
  return (
    <Card className="glass-effect mb-6">
      <CardContent className="p-5">
        <RadioGroup
          value={mode}
          onValueChange={(v) => onChange(v as CronMode)}
          className="grid grid-cols-1 md:grid-cols-2 gap-3"
        >
          <Label
            htmlFor="mode-combined"
            className={`flex items-start gap-3 rounded-lg border p-4 cursor-pointer transition ${
              mode === "combined"
                ? "border-blue-500 bg-blue-50/50"
                : "border-gray-200 hover:border-gray-300"
            } ${disabled ? "opacity-60 pointer-events-none" : ""}`}
          >
            <RadioGroupItem
              id="mode-combined"
              value="combined"
              className="mt-1"
              disabled={disabled}
            />
            <div className="flex-1">
              <div className="flex items-center gap-2 font-medium text-gray-900">
                <Layers className="w-4 h-4 text-blue-600" />
                Gemeinsamer Zeitplan
              </div>
              <p className="text-sm text-gray-600 mt-1">
                Ein einzelner Cronjob löst alle drei Aktualisierungen
                nacheinander aus.
              </p>
            </div>
          </Label>
          <Label
            htmlFor="mode-individual"
            className={`flex items-start gap-3 rounded-lg border p-4 cursor-pointer transition ${
              mode === "individual"
                ? "border-blue-500 bg-blue-50/50"
                : "border-gray-200 hover:border-gray-300"
            } ${disabled ? "opacity-60 pointer-events-none" : ""}`}
          >
            <RadioGroupItem
              id="mode-individual"
              value="individual"
              className="mt-1"
              disabled={disabled}
            />
            <div className="flex-1">
              <div className="flex items-center gap-2 font-medium text-gray-900">
                <ListChecks className="w-4 h-4 text-blue-600" />
                Separate Zeitpläne
              </div>
              <p className="text-sm text-gray-600 mt-1">
                Jede der drei Aktualisierungen läuft auf einem eigenen,
                unabhängig konfigurierbaren Zeitplan.
              </p>
            </div>
          </Label>
        </RadioGroup>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Manual-run panel — always visible, independent of the selected mode.
// Lets an admin trigger any single job or the combined "run all" on demand,
// exactly as the hint text promises. Each button hits the same endpoint the
// mode-specific cards use, so the behaviour is identical.
// ---------------------------------------------------------------------------

interface ManualRunButtonProps {
  label: string;
  /** Endpoint to POST to. */
  endpoint: string;
  /** Whether the corresponding job currently reports status "running". */
  serverRunning: boolean;
  variant?: "default" | "outline";
  onUpdated: () => Promise<void>;
}

function ManualRunButton({
  label,
  endpoint,
  serverRunning,
  variant = "outline",
  onUpdated,
}: ManualRunButtonProps) {
  const [isRunning, setIsRunning] = useState(false);
  const liveRunning = isRunning || serverRunning;

  const run = async () => {
    setIsRunning(true);
    try {
      const resp = await fetch(endpoint, { method: "POST" });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || "Ausführung fehlgeschlagen");
      }
      if (data.success) {
        toast.success(data.message || "Ausführung erfolgreich");
      } else {
        toast.warning(data.message || "Ausführung mit Fehlern beendet");
      }
      await onUpdated();
    } catch (err) {
      toast.error("Fehler beim Ausführen", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <Button
      onClick={run}
      disabled={liveRunning}
      variant={variant}
      className={
        variant === "default" ? "bg-blue-600 hover:bg-blue-700" : undefined
      }
    >
      {liveRunning ? (
        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
      ) : (
        <Play className="w-4 h-4 mr-2" />
      )}
      {label}
    </Button>
  );
}

interface ManualRunPanelProps {
  jobs: CronJobView[];
  combined: CombinedView;
  onUpdated: () => Promise<void>;
}

function ManualRunPanel({ jobs, combined, onUpdated }: ManualRunPanelProps) {
  return (
    <Card className="glass-effect mb-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Play className="w-5 h-5 text-blue-600" />
          Manuell ausführen
        </CardTitle>
        <p className="text-sm text-gray-600 mt-1">
          Diese Aktionen funktionieren jederzeit – unabhängig vom Aktiv-Status
          und vom gewählten Modus.
        </p>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap gap-3">
          {jobs.map((job) => (
            <ManualRunButton
              key={job.jobType}
              label={job.label}
              endpoint={`/api/cron/jobs/${job.jobType}/run`}
              serverRunning={job.lastRunStatus === "running"}
              onUpdated={onUpdated}
            />
          ))}
          <ManualRunButton
            label="Alle nacheinander"
            endpoint="/api/cron/settings/run"
            serverRunning={combined.lastRunStatus === "running"}
            variant="default"
            onUpdated={onUpdated}
          />
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function DevToolsPage() {
  const [data, setData] = useState<JobsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSwitchingMode, setIsSwitchingMode] = useState(false);

  const loadJobs = useCallback(async () => {
    try {
      const resp = await fetch("/api/cron/jobs", { cache: "no-store" });
      if (!resp.ok) {
        if (resp.status === 401 || resp.status === 403) {
          setError(
            "Sie haben keine Berechtigung für die Entwickler-Tools. Bitte wenden Sie sich an einen Administrator."
          );
          setData(null);
          return;
        }
        throw new Error(`HTTP ${resp.status}`);
      }
      const payload = (await resp.json()) as JobsResponse;
      setData(payload);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  // Auto-poll while ANY job (or the combined job) reports status=running
  // so the UI follows long runs.
  useEffect(() => {
    if (!data) return;
    const anyRunning =
      data.combined.lastRunStatus === "running" ||
      data.jobs.some((j) => j.lastRunStatus === "running");
    if (!anyRunning) return;
    const interval = setInterval(loadJobs, 3000);
    return () => clearInterval(interval);
  }, [data, loadJobs]);

  const changeMode = useCallback(
    async (nextMode: CronMode) => {
      if (!data || data.mode === nextMode) return;
      setIsSwitchingMode(true);
      try {
        const resp = await fetch("/api/cron/settings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: nextMode }),
        });
        if (!resp.ok) {
          const body = await resp.json().catch(() => ({}));
          throw new Error(body.error || "Modus konnte nicht geändert werden");
        }
        toast.success(
          nextMode === "combined"
            ? "Modus auf „Gemeinsamer Zeitplan“ umgestellt"
            : "Modus auf „Separate Zeitpläne“ umgestellt"
        );
        await loadJobs();
      } catch (err) {
        toast.error("Fehler", {
          description: err instanceof Error ? err.message : String(err),
        });
      } finally {
        setIsSwitchingMode(false);
      }
    },
    [data, loadJobs]
  );

  return (
    <div className="min-h-screen gradient-bg p-6">
      <div className="max-w-5xl mx-auto">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-gray-900 mb-2 flex items-center gap-2">
            <Wrench className="w-8 h-8" />
            Entwickler-Tools
          </h1>
        </div>

        {data && (
          <ModeSelector
            mode={data.mode}
            onChange={changeMode}
            disabled={isSwitchingMode}
          />
        )}

        {data && (
          <ManualRunPanel
            jobs={data.jobs}
            combined={data.combined}
            onUpdated={loadJobs}
          />
        )}

        {error && (
          <Card className="glass-effect border-red-200 mb-6">
            <CardContent className="p-6 text-red-700 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 mt-0.5" />
              <div>{error}</div>
            </CardContent>
          </Card>
        )}

        {!data && !error && (
          <Card className="glass-effect">
            <CardContent className="p-6 text-gray-600 flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              Lade Cronjobs…
            </CardContent>
          </Card>
        )}

        {data && data.mode === "combined" && (
          <CombinedCard combined={data.combined} onUpdated={loadJobs} />
        )}

        {data && data.mode === "individual" && (
          <div className="space-y-6">
            {data.jobs.map((job) => (
              <JobCard key={job.jobType} job={job} onUpdated={loadJobs} />
            ))}
          </div>
        )}

        {data && (
          <Card className="glass-effect mt-6 bg-blue-50 border-blue-200">
            <CardContent className="p-6">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-blue-600 mt-0.5" />
                <div className="text-sm text-blue-800">
                  <p className="font-medium mb-1">Hinweise</p>
                  <ul className="list-disc ml-5 space-y-1">
                    <li>
                      Es kann immer nur eine der beiden Optionen aktiv sein:
                      entweder ein gemeinsamer Cronjob für alle drei
                      Aktualisierungen, oder drei separate Zeitpläne.
                    </li>
                    <li>
                      Beim Umschalten der Option bleiben die Einstellungen der
                      jeweils anderen erhalten — der Scheduler ignoriert sie
                      jedoch, solange sie nicht aktiv ist.
                    </li>
                    <li>
                      Im Modus <span className="font-medium">Gemeinsamer Zeitplan</span>{" "}
                      werden die drei Aktualisierungen strikt nacheinander
                      ausgeführt (Projekte → Kostenträger → Epics).
                    </li>
                    <li>
                      Alle Zeitangaben beziehen sich auf die{" "}
                      <span className="font-medium">
                        Schweizer Zeit (CET/CEST, Europe/Bern)
                      </span>{" "}
                      – die Umstellung zwischen Winter- und Sommerzeit wird
                      automatisch berücksichtigt. Geänderte Zeitpläne wirken
                      sofort nach dem Speichern.
                    </li>
                    <li>
                      „Jetzt ausführen“ funktioniert unabhängig vom
                      Aktiv-Status und unabhängig vom gewählten Modus.
                    </li>
                  </ul>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
